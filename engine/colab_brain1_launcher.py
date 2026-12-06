"""
Steve Brain 1 — Google Colab T4 GPU Launcher (empero-ai/Qwythos-9B-v2)

Production FastAPI inference server + auto-healing Cloudflare Quick Tunnel + 45s Worker heartbeat.
Security & Runtime:
  - Reads ENGINE_SHARED_SECRET and STEVE_BRAIN_SYNC_KEY from Colab Secrets (`google.colab.userdata`)
    or environment variables (NEVER hardcodes plaintext secrets).
  - Enforces `X-Steve-Engine-Secret` using `hmac.compare_digest` on all routes except
    OPTIONS, GET /, GET /health, and GET /v1/models.
  - Loads Qwythos-9B-v2 in 4-bit NF4 via BitsAndBytesConfig on CUDA, decodes multimodal base64
    images with PIL, and supports SSE streaming + non-streaming `/v1/chat/completions` + `/generate`.
"""

from __future__ import annotations

import base64
import hmac
import io
import json
import logging
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

logging.basicConfig(level=logging.INFO, format="[%(asctime)s] [BRAIN1-COLAB] %(message)s")
logger = logging.getLogger("steve-brain1-colab")


def _get_secret(name: str, fallback_names: Tuple[str, ...] = ()) -> str:
    """Reads a secret from Colab userdata (if running in Colab) or OS environment variables."""
    names = (name,) + fallback_names
    for key in names:
        env_val = os.getenv(key, "").strip()
        if env_val:
            return env_val
    try:
        from google.colab import userdata  # type: ignore

        for key in names:
            try:
                val = (userdata.get(key) or "").strip()
                if val:
                    return val
            except Exception:
                continue
    except Exception:
        pass
    return ""


MODEL_ID = os.getenv("BRAIN1_MODEL_ID", "empero-ai/Qwythos-9B-v2").strip() or "empero-ai/Qwythos-9B-v2"
WORKER_URL = os.getenv("STEVE_DIRECT_WORKER_URL", "https://steve-ai-assistant.ahad35738.workers.dev").strip().rstrip("/")
PAGES_URL = os.getenv("STEVE_WORKER_URL", "https://steve-ai-assistant.pages.dev").strip().rstrip("/")
PORT = int(os.getenv("PORT", "8000"))

ENGINE_SHARED_SECRET = _get_secret("ENGINE_SHARED_SECRET")
STEVE_BRAIN_SYNC_KEY = _get_secret("STEVE_BRAIN_SYNC_KEY", ("BRAIN_SYNC_KEY",))
HF_TOKEN = _get_secret("HF_TOKEN", ("HUGGINGFACE_HUB_TOKEN",))

PUBLIC_PATHS = {"/", "/health", "/v1/models"}
TUNNEL_URL_REGEX = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")
START_TIME = time.time()

_MODEL_LOCK = threading.Lock()
_GENERATION_LOCK = threading.Lock()
_LOADED_MODEL: Any = None
_LOADED_TOKENIZER: Any = None
_LOADED_PROCESSOR: Any = None
_BACKEND_DETAIL = "initializing"


def load_brain1_model() -> None:
    """Loads Qwythos-9B-v2 in 4-bit NF4 on Colab T4 GPU (or bfloat16 fallback)."""
    global _LOADED_MODEL, _LOADED_TOKENIZER, _LOADED_PROCESSOR, _BACKEND_DETAIL
    with _MODEL_LOCK:
        if _LOADED_MODEL is not None:
            return
        try:
            import torch  # type: ignore
            from transformers import AutoModelForCausalLM, AutoTokenizer  # type: ignore

            has_cuda = bool(torch.cuda.is_available())
            kwargs: Dict[str, Any] = {
                "device_map": "auto" if has_cuda else None,
                "low_cpu_mem_usage": True,
                "trust_remote_code": True,
            }
            if HF_TOKEN:
                kwargs["token"] = HF_TOKEN

            if has_cuda:
                try:
                    from transformers import BitsAndBytesConfig  # type: ignore

                    kwargs["quantization_config"] = BitsAndBytesConfig(
                        load_in_4bit=True,
                        bnb_4bit_quant_type="nf4",
                        bnb_4bit_compute_dtype=torch.float16,
                        bnb_4bit_use_double_quant=True,
                    )
                    _BACKEND_DETAIL = "Loaded 4-bit NF4 Qwythos-9B-v2 on CUDA"
                except Exception:
                    kwargs["torch_dtype"] = torch.float16
                    _BACKEND_DETAIL = "Loaded float16 Qwythos-9B-v2 on CUDA"
            else:
                kwargs["torch_dtype"] = torch.float32
                _BACKEND_DETAIL = "Loaded Qwythos-9B-v2 on CPU"

            tok_kwargs: Dict[str, Any] = {"trust_remote_code": True}
            if HF_TOKEN:
                tok_kwargs["token"] = HF_TOKEN

            _LOADED_TOKENIZER = AutoTokenizer.from_pretrained(MODEL_ID, **tok_kwargs)
            try:
                from transformers import AutoProcessor  # type: ignore

                _LOADED_PROCESSOR = AutoProcessor.from_pretrained(MODEL_ID, **tok_kwargs)
            except Exception:
                _LOADED_PROCESSOR = None

            _LOADED_MODEL = AutoModelForCausalLM.from_pretrained(MODEL_ID, **kwargs)
            _LOADED_MODEL.eval()
            logger.info(f"[MODEL] Ready: {MODEL_ID} ({_BACKEND_DETAIL})")
        except Exception as exc:
            _BACKEND_DETAIL = f"Model load failed: {exc}"
            logger.exception(f"[MODEL] Failed loading {MODEL_ID}: {exc}")
            raise


def _decode_pil_images(raw_images: List[str]) -> List[Any]:
    """Decodes data-URI or base64 image payloads into RGB PIL Image instances."""
    decoded: List[Any] = []
    if not raw_images:
        return decoded
    try:
        from PIL import Image  # type: ignore
    except Exception:
        return decoded

    for item in raw_images[:4]:
        if not isinstance(item, str) or not item.strip():
            continue
        raw = item.strip()
        try:
            if raw.startswith("data:") and "," in raw:
                raw = raw.split(",", 1)[1]
            img_bytes = base64.b64decode(raw, validate=False)
            im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
            decoded.append(im)
        except Exception as exc:
            logger.warning(f"[VISION] Skipped invalid image attachment: {exc}")
    return decoded


def _normalize_messages(
    messages: List[Dict[str, Any]],
    explicit_image: Optional[str] = None,
    explicit_images: Optional[List[str]] = None,
) -> Tuple[List[Dict[str, str]], List[str]]:
    """Normalizes OpenAI multimodal message lists into plain chat dicts + base64 image list."""
    images: List[str] = []
    if explicit_image:
        images.append(explicit_image)
    for img in (explicit_images or []):
        if img and img not in images:
            images.append(img)

    normalized: List[Dict[str, str]] = []
    for msg in messages:
        role = str(msg.get("role", "user") or "user")
        content = msg.get("content", "")
        if isinstance(msg.get("image"), str) and msg["image"]:
            images.append(msg["image"])
        if isinstance(content, list):
            parts: List[str] = []
            for block in content:
                if isinstance(block, dict):
                    if block.get("type") == "text" and block.get("text"):
                        parts.append(str(block["text"]))
                    elif block.get("type") == "image_url":
                        img_obj = block.get("image_url")
                        u = img_obj.get("url") if isinstance(img_obj, dict) else img_obj
                        if isinstance(u, str) and u:
                            images.append(u)
                elif isinstance(block, str):
                    parts.append(block)
            normalized.append({"role": role, "content": "\n".join(parts)})
        else:
            normalized.append({"role": role, "content": str(content or "")})

    return normalized, images


def _format_prompt(messages: List[Dict[str, str]], pil_count: int) -> str:
    if pil_count > 0 and messages:
        for i in range(len(messages) - 1, -1, -1):
            if messages[i]["role"] == "user":
                messages = list(messages)
                messages[i] = {
                    "role": "user",
                    "content": f"[Attached {pil_count} image(s) decoded for inspection]\n{messages[i]['content']}",
                }
                break

    if _LOADED_TOKENIZER is not None and hasattr(_LOADED_TOKENIZER, "apply_chat_template"):
        return _LOADED_TOKENIZER.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True,
        )
    return "\n".join(f"{m['role'].upper()}: {m['content']}" for m in messages) + "\nASSISTANT:"


def _generate_sync(
    messages: List[Dict[str, str]],
    pil_images: List[Any],
    max_tokens: int,
    temperature: float,
) -> str:
    import torch  # type: ignore

    load_brain1_model()
    prompt = _format_prompt(messages, len(pil_images))
    with _GENERATION_LOCK:
        device = next(_LOADED_MODEL.parameters()).device
        if pil_images and _LOADED_PROCESSOR is not None:
            inputs = _LOADED_PROCESSOR(text=prompt, images=pil_images, return_tensors="pt")
        else:
            inputs = _LOADED_TOKENIZER(prompt, return_tensors="pt")
        inputs = {k: v.to(device) for k, v in inputs.items()}
        input_len = inputs["input_ids"].shape[-1]

        with torch.no_grad():
            out_ids = _LOADED_MODEL.generate(
                **inputs,
                max_new_tokens=max_tokens,
                do_sample=temperature > 0.05,
                temperature=max(0.05, temperature),
                pad_token_id=_LOADED_TOKENIZER.eos_token_id,
            )
        new_tokens = out_ids[0][input_len:]
        return _LOADED_TOKENIZER.decode(new_tokens, skip_special_tokens=True).strip()


def _stream_sse_sync(
    messages: List[Dict[str, str]],
    pil_images: List[Any],
    max_tokens: int,
    temperature: float,
):
    import torch  # type: ignore
    from transformers import TextIteratorStreamer  # type: ignore

    load_brain1_model()
    prompt = _format_prompt(messages, len(pil_images))
    streamer = TextIteratorStreamer(_LOADED_TOKENIZER, skip_prompt=True, skip_special_tokens=True)

    with _GENERATION_LOCK:
        device = next(_LOADED_MODEL.parameters()).device
        if pil_images and _LOADED_PROCESSOR is not None:
            inputs = _LOADED_PROCESSOR(text=prompt, images=pil_images, return_tensors="pt")
        else:
            inputs = _LOADED_TOKENIZER(prompt, return_tensors="pt")
        inputs = {k: v.to(device) for k, v in inputs.items()}

        gen_kwargs = {
            **inputs,
            "streamer": streamer,
            "max_new_tokens": max_tokens,
            "do_sample": temperature > 0.05,
            "temperature": max(0.05, temperature),
            "pad_token_id": _LOADED_TOKENIZER.eos_token_id,
        }

        def _worker() -> None:
            try:
                with torch.no_grad():
                    _LOADED_MODEL.generate(**gen_kwargs)
            finally:
                streamer.end()

        t = threading.Thread(target=_worker, daemon=True)
        t.start()
        for piece in streamer:
            if piece:
                yield f"data: {json.dumps({'type': 'token', 'content': piece})}\n\n"
        t.join(timeout=2.0)

    yield f"data: {json.dumps({'type': 'done', 'status': 'success', 'model': MODEL_ID})}\n\n"
    yield "data: [DONE]\n\n"


app = FastAPI(title="Steve Brain 1 (Colab Qwythos-9B-v2)", version="1.0.0")


@app.middleware("http")
async def auth_and_cors_middleware(request: Request, call_next):
    cors_headers = {
        "Access-Control-Allow-Origin": request.headers.get("origin", "*") or "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Steve-Engine-Secret, x-steve-engine-secret",
    }
    if request.method == "OPTIONS":
        return JSONResponse({"status": "ok"}, status_code=200, headers=cors_headers)

    if request.url.path not in PUBLIC_PATHS:
        expected = ENGINE_SHARED_SECRET or os.getenv("ENGINE_SHARED_SECRET", "").strip()
        incoming = (request.headers.get("x-steve-engine-secret") or "").strip()
        if not expected or not incoming or not hmac.compare_digest(incoming, expected):
            return JSONResponse(
                status_code=401,
                content={"error": "Unauthorized: missing or invalid X-Steve-Engine-Secret"},
                headers=cors_headers,
            )

    response = await call_next(request)
    for k, v in cors_headers.items():
        response.headers[k] = v
    return response


class CompletionBody(BaseModel):
    model: Optional[str] = MODEL_ID
    messages: List[Dict[str, Any]]
    max_tokens: Optional[int] = 4096
    temperature: Optional[float] = 0.65
    stream: Optional[bool] = False
    image: Optional[str] = None
    images: Optional[List[str]] = None


@app.get("/")
def root():
    return {"service": "Steve Brain 1", "model": MODEL_ID, "status": "ready"}


@app.get("/health")
def health():
    return {
        "ok": True,
        "online": True,
        "status": "healthy",
        "model": MODEL_ID,
        "backend": "transformers-4bit",
        "backend_mode": "real_llm",
        "driver": "transformers-4bit",
        "detail": _BACKEND_DETAIL,
        "uptime_seconds": round(time.time() - START_TIME, 2),
    }


@app.get("/v1/models")
def models():
    return {
        "object": "list",
        "data": [{"id": MODEL_ID, "object": "model", "created": int(START_TIME), "owned_by": "steve-colab"}],
    }


@app.post("/v1/chat/completions")
def chat_completions(req: CompletionBody):
    msgs, raw_imgs = _normalize_messages(req.messages, req.image, req.images)
    pil_imgs = _decode_pil_images(raw_imgs)
    max_tokens = int(req.max_tokens or 4096)
    temp = float(req.temperature if req.temperature is not None else 0.65)

    if req.stream:
        return StreamingResponse(
            _stream_sse_sync(msgs, pil_imgs, max_tokens, temp),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    text = _generate_sync(msgs, pil_imgs, max_tokens, temp)
    return {
        "id": f"chatcmpl-b1-{int(time.time())}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": MODEL_ID,
        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": "stop"}],
    }


@app.post("/generate")
async def legacy_generate(request: Request):
    data = await request.json()
    raw_msgs = data.get("messages") or [{"role": "user", "content": str(data.get("prompt") or "")}]
    msgs, raw_imgs = _normalize_messages(raw_msgs, data.get("image"), data.get("images"))
    if data.get("system"):
        msgs = [{"role": "system", "content": str(data["system"])}] + msgs
    pil_imgs = _decode_pil_images(raw_imgs)
    text = _generate_sync(
        msgs,
        pil_imgs,
        int(data.get("max_new_tokens") or data.get("max_tokens") or 2048),
        float(data.get("temperature") or 0.65),
    )
    return {"reply": text, "model": MODEL_ID}


def _ensure_cloudflared_bin() -> str:
    existing = shutil.which("cloudflared")
    if existing:
        return existing
    target = "/usr/local/bin/cloudflared"
    if os.path.isfile(target):
        return target
    url = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
    urllib.request.urlretrieve(url, target)
    os.chmod(target, 0o755)
    return target


def _register_brain1_url(tunnel_url: str) -> None:
    if not STEVE_BRAIN_SYNC_KEY:
        logger.warning("[HEARTBEAT] STEVE_BRAIN_SYNC_KEY not configured; registration will fail HTTP 401.")
        return

    payload = json.dumps({
        "brain": "brain1_qwythos",
        "url": tunnel_url,
        "model": MODEL_ID,
        "status": "online",
        "syncKey": STEVE_BRAIN_SYNC_KEY,
    }).encode("utf-8")

    for ep in (f"{WORKER_URL}/api/system/register-brain", f"{PAGES_URL}/api/system/register-brain"):
        try:
            req = urllib.request.Request(
                ep,
                data=payload,
                headers={
                    "Content-Type": "application/json",
                    "x-sync-key": STEVE_BRAIN_SYNC_KEY,
                    "User-Agent": "Steve-Brain1-Colab/1.0",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                if resp.status == 200:
                    logger.info(f"[HEARTBEAT] Registered Brain 1 -> {ep} ({tunnel_url})")
                    return
        except Exception as exc:
            logger.warning(f"[HEARTBEAT] Registration failed at {ep}: {exc}")


def _tunnel_supervisor_loop() -> None:
    cf_bin = _ensure_cloudflared_bin()
    while True:
        proc = subprocess.Popen(
            [cf_bin, "tunnel", "--protocol", "http2", "--url", f"http://127.0.0.1:{PORT}", "--no-autoupdate"],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
        state = {"url": None, "last_sync": 0.0}

        def _drain_logs() -> None:
            if not proc.stdout:
                return
            try:
                for line in iter(proc.stdout.readline, ""):
                    m = TUNNEL_URL_REGEX.search(line)
                    if m and not state["url"]:
                        url_val = m.group(0).strip()
                        state["url"] = url_val
                        _register_brain1_url(url_val)
                        state["last_sync"] = time.time()
            except Exception:
                pass
            finally:
                try:
                    proc.stdout.close()
                except Exception:
                    pass

        threading.Thread(target=_drain_logs, daemon=True).start()
        while proc.poll() is None:
            url_val = state["url"]
            if url_val and (time.time() - state["last_sync"] >= 45.0):
                _register_brain1_url(url_val)
                state["last_sync"] = time.time()
            time.sleep(1.0)
        logger.warning("[TUNNEL] cloudflared exited; restarting in 3s...")
        time.sleep(3)


def main() -> None:
    if not ENGINE_SHARED_SECRET or not STEVE_BRAIN_SYNC_KEY:
        logger.error(
            "[SECURITY] Missing ENGINE_SHARED_SECRET or STEVE_BRAIN_SYNC_KEY in Colab Secrets / env. "
            "Protected endpoints and Worker heartbeats will return HTTP 401."
        )
    load_brain1_model()
    threading.Thread(target=_tunnel_supervisor_loop, daemon=True).start()
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
