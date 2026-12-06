"""
Unified Local LLM Runtime for Steve Brain 2 (Qwen2.5-Coder-7B-Instruct-abliterated via E:\Ollama).

Auto-detects and runs real local inference backends in priority order:
  1. Ollama / OpenAI-compatible local server (http://127.0.0.1:11434)
  2. llama-cpp-python quantized GGUF weights (*.gguf under repo root or engine/models/)
  3. HuggingFace Transformers (4-bit NF4 on CUDA or bfloat16 on >=24GB RAM)
  4. Honest "template_fallback" mode only when neither server nor local weights exist.

Blocking inference executes off the asyncio event loop via asyncio.to_thread + Queue
so FastAPI /health checks remain sub-10ms under load.
"""

from __future__ import annotations

import asyncio
import glob
import json
import logging
import os
import threading
import time
import urllib.error
import urllib.request
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple

logger = logging.getLogger("steve-llm-runtime")

DEFAULT_BRAIN2_MODEL = "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M"
DEFAULT_GEMMA_REPO = os.getenv(
    "LOCAL_TRANSFORMERS_MODEL",
    "gemma-4-transformers-gemma-4-12b-it-v2",
)
PREFERRED_OLLAMA_MODELS = (
    DEFAULT_BRAIN2_MODEL,
    "Qwen2.5-Coder-7B-Instruct-abliterated",
    "qwen2.5-coder:7b",
    "qwen2.5-coder",
    "abliterated",
    "qwen",
    "gemma4:12b",
    "gemma3:12b",
)


def load_engine_dotenv(env_path: Optional[str] = None, override: bool = False) -> Dict[str, str]:
    """Loads KEY=VALUE pairs from engine/.env into os.environ without external dependencies."""
    engine_dir = os.path.dirname(os.path.abspath(__file__))
    target = env_path or os.path.join(engine_dir, ".env")
    loaded: Dict[str, str] = {}
    if not os.path.isfile(target):
        return loaded

    try:
        with open(target, "r", encoding="utf-8-sig", errors="ignore") as f:
            for raw_line in f:
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                if line.startswith("export "):
                    line = line[7:].strip()
                key, value = line.split("=", 1)
                key = key.strip()
                value = value.strip()
                if len(value) >= 2 and (
                    (value.startswith('"') and value.endswith('"'))
                    or (value.startswith("'") and value.endswith("'"))
                ):
                    value = value[1:-1]
                if not key:
                    continue
                loaded[key] = value
                if override or not os.environ.get(key):
                    os.environ[key] = value
    except Exception as exc:
        logger.warning(f"[LLM-RUNTIME] Failed reading {target}: {exc}")

    return loaded


def _get_total_ram_gb() -> float:
    """Returns physical host RAM in GiB using stdlib (zero extra deps)."""
    try:
        if os.name == "nt":
            import ctypes

            class _MEMORYSTATUSEX(ctypes.Structure):
                _fields_ = [
                    ("dwLength", ctypes.c_ulong),
                    ("dwMemoryLoad", ctypes.c_ulong),
                    ("ullTotalPhys", ctypes.c_ulonglong),
                    ("ullAvailPhys", ctypes.c_ulonglong),
                    ("ullTotalPageFile", ctypes.c_ulonglong),
                    ("ullAvailPageFile", ctypes.c_ulonglong),
                    ("ullTotalVirtual", ctypes.c_ulonglong),
                    ("ullAvailVirtual", ctypes.c_ulonglong),
                    ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
                ]

            stat = _MEMORYSTATUSEX()
            stat.dwLength = ctypes.sizeof(_MEMORYSTATUSEX)
            if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
                return stat.ullTotalPhys / (1024 ** 3)
        elif hasattr(os, "sysconf"):
            pages = os.sysconf("SC_PHYS_PAGES")
            page_size = os.sysconf("SC_PAGE_SIZE")
            return (pages * page_size) / (1024 ** 3)
    except Exception:
        pass
    return 0.0


def _normalize_model_tag(name: str) -> str:
    """Normalizes hf.co/ prefixes and whitespace for resilient model tag matching."""
    cleaned = (name or "").strip().lower()
    if cleaned.startswith("hf.co/"):
        cleaned = cleaned[6:]
    return cleaned


def _resolve_best_ollama_model(configured_model: str, installed_models: List[str]) -> Tuple[str, str]:
    """Matches configured model against installed /api/tags entries without dropping to template_fallback."""
    if not installed_models:
        return "", ""

    cfg_lower = configured_model.lower()
    cfg_norm = _normalize_model_tag(configured_model)

    for mid in installed_models:
        if mid == configured_model or mid.lower() == cfg_lower:
            return mid, "Matched exact installed Ollama model"

    for mid in installed_models:
        mid_norm = _normalize_model_tag(mid)
        if cfg_norm and (mid_norm == cfg_norm or cfg_norm in mid_norm or mid_norm in cfg_norm):
            return mid, "Matched installed Ollama model variant"

    for pref in PREFERRED_OLLAMA_MODELS:
        pref_norm = _normalize_model_tag(pref)
        for mid in installed_models:
            if pref_norm in _normalize_model_tag(mid):
                return mid, f"Auto-selected installed Ollama model ({mid})"

    return installed_models[0], f"Auto-selected installed Ollama model ({installed_models[0]})"


def probe_ollama_backend(
    base_url: Optional[str] = None,
    preferred_model: Optional[str] = None,
    timeout: float = 1.5,
) -> Tuple[bool, str, str, str]:
    """
    Probes Ollama `/api/tags` (with `/v1/models` fallback) within `timeout` seconds.
    Returns (online, resolved_model, clean_v1_base_url, reason).
    """
    raw_input = (base_url or os.getenv("OLLAMA_BASE_URL") or "http://127.0.0.1:11434").strip().rstrip("/")
    if not raw_input:
        return False, "", "", "OLLAMA_BASE_URL is empty"

    ollama_root = raw_input[:-3] if raw_input.endswith("/v1") else raw_input
    oai_base = raw_input if raw_input.endswith("/v1") else f"{ollama_root}/v1"
    configured_model = (
        preferred_model
        or os.getenv("LOCAL_BRAIN2_MODEL")
        or os.getenv("LOCAL_GEMMA_MODEL")
        or DEFAULT_BRAIN2_MODEL
    ).strip()

    last_err = ""
    # Priority 1: Native Ollama /api/tags probe
    try:
        req = urllib.request.Request(
            f"{ollama_root}/api/tags",
            headers={"User-Agent": "Steve-Brain2-Probe/2.0"},
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8", errors="ignore") or "{}")
                models = data.get("models") if isinstance(data, dict) else []
                installed = [
                    str(item.get("name") or item.get("model") or "").strip()
                    for item in (models or [])
                    if isinstance(item, dict) and (item.get("name") or item.get("model"))
                ]
                if not installed:
                    return False, "", oai_base, "Ollama server online on 11434 but no models are installed yet"
                chosen, reason = _resolve_best_ollama_model(configured_model, installed)
                return True, chosen, oai_base, reason
    except Exception as exc:
        last_err = str(exc)

    # Priority 2: Generic OpenAI-compatible /v1/models probe
    try:
        req2 = urllib.request.Request(
            f"{oai_base}/models",
            headers={"User-Agent": "Steve-Brain2-Probe/2.0"},
            method="GET",
        )
        with urllib.request.urlopen(req2, timeout=timeout) as resp:
            if resp.status != 200:
                return False, "", oai_base, f"HTTP {resp.status} from {oai_base}/models"
            data = json.loads(resp.read().decode("utf-8", errors="ignore") or "{}")
            items = data.get("data") if isinstance(data, dict) else []
            installed = [
                str(item.get("id", "")).strip()
                for item in (items or [])
                if isinstance(item, dict) and item.get("id")
            ]
            if not installed:
                return False, "", oai_base, "Local OpenAI server online but no models are loaded yet"
            chosen, reason = _resolve_best_ollama_model(configured_model, installed)
            return True, chosen, oai_base, reason
    except Exception as exc:
        return False, "", oai_base, str(exc) or last_err


def find_gguf_model(engine_dir: str, repo_root: str) -> Optional[str]:
    """Finds *.gguf weights under configured env path, repo root, or engine/models/."""
    explicit = os.getenv("GEMMA_GGUF_PATH", "").strip()
    if explicit and os.path.isfile(explicit):
        return os.path.abspath(explicit)

    search_patterns = [
        os.path.join(repo_root, "*.gguf"),
        os.path.join(engine_dir, "models", "*.gguf"),
        os.path.join(engine_dir, "models", "**", "*.gguf"),
        os.path.join(repo_root, "models", "*.gguf"),
    ]
    candidates: List[str] = []
    for pattern in search_patterns:
        candidates.extend(glob.glob(pattern, recursive="**" in pattern))

    if not candidates:
        return None

    # Prefer Gemma GGUF files if multiple exist
    candidates.sort(key=lambda p: (0 if "gemma" in os.path.basename(p).lower() else 1, -os.path.getsize(p)))
    return os.path.abspath(candidates[0])


def find_unextracted_model_archive(engine_dir: str, repo_root: str) -> Optional[str]:
    """Detects unextracted gemma*.tar.gz archives in repo root, engine/, or engine/models/."""
    patterns = [
        os.path.join(repo_root, "gemma*.tar.gz"),
        os.path.join(engine_dir, "gemma*.tar.gz"),
        os.path.join(engine_dir, "models", "gemma*.tar.gz"),
    ]
    matches: List[str] = []
    for pattern in patterns:
        matches.extend(glob.glob(pattern))
    if not matches:
        return None
    matches.sort()
    return os.path.abspath(matches[0])


def find_transformers_model_dir(engine_dir: str, repo_root: str) -> Optional[str]:
    """Finds an extracted HuggingFace Transformers directory with config.json + weights."""
    candidates = [
        os.getenv("GEMMA_MODEL_DIR", "").strip(),
        os.getenv("MODEL_DIR", "").strip(),
        os.path.join(repo_root, DEFAULT_GEMMA_REPO),
        os.path.join(engine_dir, "models", DEFAULT_GEMMA_REPO),
        os.path.join(repo_root, "gemma-4-transformers"),
        os.path.join(engine_dir, "models", "gemma-4-12b-it"),
    ]
    for path in candidates:
        if not path or not os.path.isdir(path):
            continue
        has_config = os.path.isfile(os.path.join(path, "config.json"))
        has_weights = bool(
            glob.glob(os.path.join(path, "*.safetensors"))
            or glob.glob(os.path.join(path, "*.bin"))
        )
        if has_config and has_weights:
            return os.path.abspath(path)
    return None


def _build_oai_messages(
    messages: List[Dict[str, Any]],
    images: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    """Normalizes internal messages into OpenAI-compatible payload messages with optional images."""
    formatted: List[Dict[str, Any]] = []
    for m in messages:
        role = str(m.get("role", "user") or "user")
        content = m.get("content", "")
        if isinstance(content, list):
            formatted.append({"role": role, "content": content})
        else:
            formatted.append({"role": role, "content": str(content or "")})

    clean_imgs = [img.strip() for img in (images or []) if isinstance(img, str) and img.strip()]
    if clean_imgs and formatted:
        for idx in range(len(formatted) - 1, -1, -1):
            if formatted[idx]["role"] == "user":
                existing = formatted[idx]["content"]
                if isinstance(existing, str):
                    parts: List[Dict[str, Any]] = [{"type": "text", "text": existing}]
                    for img in clean_imgs[:4]:
                        url = img if img.startswith("data:") or img.startswith("http") else f"data:image/jpeg;base64,{img}"
                        parts.append({"type": "image_url", "image_url": {"url": url}})
                    formatted[idx]["content"] = parts
                break
    return formatted


class LocalGemmaRuntime:
    """Thread-safe local LLM inference manager supporting Ollama, llama.cpp GGUF, and Transformers."""

    def __init__(self) -> None:
        self.engine_dir = os.path.dirname(os.path.abspath(__file__))
        self.repo_root = os.path.abspath(os.path.join(self.engine_dir, ".."))
        self._lock = threading.Lock()
        self._driver: str = "template_fallback"
        self._model_name: str = DEFAULT_BRAIN2_MODEL
        self._model_path: str = ""
        self._ollama_base_url: str = ""
        self._detail: str = "Not initialized yet"
        self._last_probe_ts: float = 0.0
        self._llama_model: Any = None
        self._hf_model: Any = None
        self._hf_tokenizer: Any = None

    def initialize(self, allow_network_probe: bool = True) -> Dict[str, Any]:
        """Auto-detects and initializes the highest-priority local LLM backend."""
        with self._lock:
            load_engine_dotenv()
            self._last_probe_ts = time.time()

            # Priority 1: Ollama / local OpenAI-compatible server
            if allow_network_probe:
                ok, model_id, base_url, reason = probe_ollama_backend(timeout=1.5)
                if ok:
                    self._driver = "ollama"
                    self._model_name = model_id or DEFAULT_BRAIN2_MODEL
                    self._ollama_base_url = base_url
                    self._model_path = base_url
                    self._detail = reason
                    logger.info(f"[LLM-RUNTIME] Active backend=real_llm driver=ollama model={self._model_name} url={base_url}")
                    return self.get_status()

            # Priority 2: llama-cpp-python quantized GGUF
            gguf_path = find_gguf_model(self.engine_dir, self.repo_root)
            if gguf_path:
                try:
                    from llama_cpp import Llama  # type: ignore

                    has_cuda = False
                    try:
                        import torch  # type: ignore

                        has_cuda = bool(torch.cuda.is_available())
                    except Exception:
                        has_cuda = False

                    gpu_layers_env = os.getenv("LLAMA_GPU_LAYERS", "").strip()
                    n_gpu_layers = int(gpu_layers_env) if gpu_layers_env else (-1 if has_cuda else 0)
                    n_threads = max(2, (os.cpu_count() or 4) // 2)

                    self._llama_model = Llama(
                        model_path=gguf_path,
                        n_ctx=int(os.getenv("GEMMA_N_CTX", "8192")),
                        n_gpu_layers=n_gpu_layers,
                        n_threads=n_threads,
                        use_mmap=True,
                        verbose=False,
                    )
                    self._driver = "llama-cpp-gguf"
                    self._model_path = gguf_path
                    self._model_name = os.path.basename(gguf_path)
                    self._detail = f"Loaded GGUF via llama-cpp-python (n_gpu_layers={n_gpu_layers}, n_threads={n_threads})"
                    logger.info(f"[LLM-RUNTIME] Active backend=real_llm driver=llama-cpp-gguf path={gguf_path}")
                    return self.get_status()
                except Exception as exc:
                    logger.warning(f"[LLM-RUNTIME] Found GGUF at {gguf_path} but failed to load llama_cpp: {exc}")

            # Priority 3: HuggingFace Transformers (4-bit NF4 on CUDA or bfloat16 on >=24GB RAM)
            hf_dir = find_transformers_model_dir(self.engine_dir, self.repo_root)
            if hf_dir:
                try:
                    import torch  # type: ignore
                    from transformers import AutoModelForCausalLM, AutoTokenizer  # type: ignore

                    has_cuda = bool(torch.cuda.is_available())
                    ram_gb = _get_total_ram_gb()
                    load_kwargs: Dict[str, Any] = {
                        "device_map": "auto" if has_cuda else None,
                        "low_cpu_mem_usage": True,
                    }

                    if has_cuda:
                        try:
                            from transformers import BitsAndBytesConfig  # type: ignore

                            load_kwargs["quantization_config"] = BitsAndBytesConfig(
                                load_in_4bit=True,
                                bnb_4bit_quant_type="nf4",
                                bnb_4bit_compute_dtype=torch.bfloat16,
                                bnb_4bit_use_double_quant=True,
                            )
                            self._detail = "Loaded Transformers 4-bit NF4 on CUDA"
                        except Exception:
                            load_kwargs["torch_dtype"] = torch.bfloat16
                            self._detail = "Loaded Transformers bfloat16 on CUDA"
                    elif ram_gb >= 24.0:
                        load_kwargs["torch_dtype"] = torch.bfloat16
                        self._detail = f"Loaded Transformers bfloat16 on CPU ({ram_gb:.1f}GB RAM)"
                    else:
                        raise RuntimeError(
                            f"Host lacks CUDA and only has {ram_gb:.1f}GB RAM (<24GB required for unquantized 12B bfloat16); use Ollama or GGUF instead."
                        )

                    self._hf_tokenizer = AutoTokenizer.from_pretrained(hf_dir)
                    self._hf_model = AutoModelForCausalLM.from_pretrained(hf_dir, **load_kwargs)
                    self._driver = "transformers-4bit" if "quantization_config" in load_kwargs else "transformers-bf16"
                    self._model_path = hf_dir
                    self._model_name = os.path.basename(hf_dir)
                    logger.info(f"[LLM-RUNTIME] Active backend=real_llm driver={self._driver} path={hf_dir}")
                    return self.get_status()
                except Exception as exc:
                    logger.warning(f"[LLM-RUNTIME] Transformers backend skipped for {hf_dir}: {exc}")

            archive_path = find_unextracted_model_archive(self.engine_dir, self.repo_root)
            self._driver = "template_fallback"
            self._model_name = f"{DEFAULT_BRAIN2_MODEL} (fallback)"
            self._model_path = hf_dir or archive_path or ""
            if archive_path:
                self._detail = (
                    f"Detected unextracted archive ({os.path.basename(archive_path)}). "
                    "Start E:\\Ollama\\ollama.exe (Qwen2.5-Coder-7B-Instruct-abliterated) or run "
                    "'ollama pull hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M' "
                    "or add a Q4_K_M .gguf file in engine/models/ to enable real local inference."
                )
            else:
                self._detail = (
                    "No local Ollama server, GGUF file, or loadable Transformers weights active; "
                    "start E:\\Ollama\\ollama.exe with Qwen2.5-Coder-7B-Instruct-abliterated or add a GGUF file in engine/models/."
                )
            logger.info(f"[LLM-RUNTIME] Active backend=template_fallback ({self._detail})")
            return self.get_status()

    def get_status(self) -> Dict[str, Any]:
        """Returns cached status synchronously in <1ms (safe for FastAPI /health)."""
        is_real = self._driver in ("ollama", "llama-cpp-gguf", "transformers-4bit", "transformers-bf16")
        return {
            "backend_mode": "real_llm" if is_real else "template_fallback",
            "driver": self._driver,
            "model": self._model_name,
            "model_path": self._model_path,
            "detail": self._detail,
            "last_probed_at": self._last_probe_ts,
        }

    async def ensure_ready(self, refresh_ollama: bool = True) -> bool:
        """
        Ensures best available runtime is active; if currently on template_fallback,
        re-probes Ollama off the event loop (cooldown >=5s).
        """
        status = self.get_status()
        if status["backend_mode"] == "real_llm":
            return True
        if refresh_ollama and (time.time() - self._last_probe_ts) >= 5.0:
            await asyncio.to_thread(self.initialize, True)
            return self.get_status()["backend_mode"] == "real_llm"
        return False

    def _run_ollama_stream_sync(
        self,
        messages: List[Dict[str, Any]],
        max_tokens: int,
        temperature: float,
        images: Optional[List[str]],
        emit_chunk: Any,
    ) -> None:
        base = self._ollama_base_url.rstrip("/")
        ollama_root = base[:-3] if base.endswith("/v1") else base
        native_url = f"{ollama_root}/api/chat"

        native_msgs: List[Dict[str, Any]] = [
            {"role": str(m.get("role", "user") or "user"), "content": str(m.get("content", "") or "")}
            for m in messages
        ]
        clean_b64_imgs: List[str] = []
        for raw_img in (images or [])[:4]:
            if isinstance(raw_img, str) and raw_img.strip():
                val = raw_img.strip()
                if val.startswith("data:") and "," in val:
                    val = val.split(",", 1)[1]
                clean_b64_imgs.append(val)
        if clean_b64_imgs and native_msgs:
            for idx in range(len(native_msgs) - 1, -1, -1):
                if native_msgs[idx]["role"] == "user":
                    native_msgs[idx]["images"] = clean_b64_imgs
                    break

        native_payload = json.dumps(
            {
                "model": self._model_name,
                "messages": native_msgs,
                "stream": True,
                "keep_alive": "15m",
                "options": {
                    "num_ctx": int(os.getenv("OLLAMA_CONTEXT_LENGTH", "4096")),
                    "num_predict": max_tokens,
                    "temperature": temperature,
                    "use_mmap": True,
                },
            }
        ).encode("utf-8")

        try:
            req = urllib.request.Request(
                native_url,
                data=native_payload,
                headers={
                    "Content-Type": "application/json",
                    "User-Agent": "Steve-Brain2-Runtime/2.0",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=240) as resp:
                while True:
                    raw_line = resp.readline()
                    if not raw_line:
                        break
                    line = raw_line.decode("utf-8", errors="ignore").strip()
                    if not line:
                        continue
                    try:
                        parsed = json.loads(line)
                    except Exception:
                        continue
                    delta = parsed.get("message", {}).get("content") or ""
                    if delta:
                        emit_chunk(delta)
                    if parsed.get("done"):
                        break
            return
        except urllib.error.HTTPError as http_err:
            if http_err.code not in (404, 405):
                raise

        # Fallback for generic OpenAI-compatible servers (non-Ollama /v1/chat/completions)
        payload = json.dumps(
            {
                "model": self._model_name,
                "messages": _build_oai_messages(messages, images=images),
                "max_tokens": max_tokens,
                "temperature": temperature,
                "stream": True,
                "keep_alive": "15m",
                "options": {"num_ctx": 4096, "use_mmap": True},
            }
        ).encode("utf-8")

        req = urllib.request.Request(
            f"{base}/chat/completions",
            data=payload,
            headers={
                "Content-Type": "application/json",
                "User-Agent": "Steve-Brain2-Runtime/2.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=240) as resp:
            while True:
                raw_line = resp.readline()
                if not raw_line:
                    break
                line = raw_line.decode("utf-8", errors="ignore").strip()
                if not line or not line.startswith("data:"):
                    continue
                body = line[5:].strip()
                if body == "[DONE]":
                    break
                try:
                    parsed = json.loads(body)
                except Exception:
                    continue
                delta = (
                    parsed.get("choices", [{}])[0].get("delta", {}).get("content")
                    or parsed.get("choices", [{}])[0].get("text")
                    or parsed.get("message", {}).get("content")
                    or ""
                )
                if delta:
                    emit_chunk(delta)

    def _run_llama_stream_sync(
        self,
        messages: List[Dict[str, Any]],
        max_tokens: int,
        temperature: float,
        emit_chunk: Any,
    ) -> None:
        stream_iter = self._llama_model.create_chat_completion(
            messages=[{"role": str(m.get("role", "user")), "content": str(m.get("content", ""))} for m in messages],
            max_tokens=max_tokens,
            temperature=temperature,
            stream=True,
        )
        for chunk in stream_iter:
            delta = chunk.get("choices", [{}])[0].get("delta", {}).get("content", "")
            if delta:
                emit_chunk(delta)

    def _run_hf_stream_sync(
        self,
        messages: List[Dict[str, Any]],
        max_tokens: int,
        temperature: float,
        emit_chunk: Any,
    ) -> None:
        import torch  # type: ignore
        from transformers import TextIteratorStreamer  # type: ignore

        tokenizer = self._hf_tokenizer
        model = self._hf_model
        clean_msgs = [{"role": str(m.get("role", "user")), "content": str(m.get("content", ""))} for m in messages]
        if hasattr(tokenizer, "apply_chat_template"):
            prompt_text = tokenizer.apply_chat_template(clean_msgs, tokenize=False, add_generation_prompt=True)
        else:
            prompt_text = "\n".join(f"{m['role'].upper()}: {m['content']}" for m in clean_msgs) + "\nASSISTANT:"

        inputs = tokenizer(prompt_text, return_tensors="pt")
        target_device = next(model.parameters()).device
        inputs = {k: v.to(target_device) for k, v in inputs.items()}

        streamer = TextIteratorStreamer(tokenizer, skip_prompt=True, skip_special_tokens=True)
        gen_kwargs = {
            **inputs,
            "streamer": streamer,
            "max_new_tokens": max_tokens,
            "do_sample": temperature > 0.05,
            "temperature": max(0.05, temperature),
        }

        gen_errors: List[Exception] = []

        def _generate() -> None:
            try:
                with torch.no_grad():
                    model.generate(**gen_kwargs)
            except Exception as exc:
                gen_errors.append(exc)
            finally:
                streamer.end()

        worker = threading.Thread(target=_generate, daemon=True)
        worker.start()
        for piece in streamer:
            if piece:
                emit_chunk(piece)
        worker.join(timeout=2.0)
        if gen_errors:
            raise gen_errors[0]

    async def stream_chat(
        self,
        messages: List[Dict[str, Any]],
        max_tokens: int = 2048,
        temperature: float = 0.6,
        images: Optional[List[str]] = None,
    ) -> AsyncGenerator[str, None]:
        """Streams real LLM tokens asynchronously without blocking the FastAPI event loop."""
        ready = await self.ensure_ready(refresh_ollama=True)
        if not ready:
            raise RuntimeError("No real LLM backend is currently available.")

        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[Tuple[str, Any]] = asyncio.Queue()

        def emit_chunk(piece: str) -> None:
            loop.call_soon_threadsafe(queue.put_nowait, ("chunk", piece))

        def _worker() -> None:
            try:
                driver = self._driver
                if driver == "ollama":
                    self._run_ollama_stream_sync(messages, max_tokens, temperature, images, emit_chunk)
                elif driver == "llama-cpp-gguf":
                    self._run_llama_stream_sync(messages, max_tokens, temperature, emit_chunk)
                elif driver.startswith("transformers"):
                    self._run_hf_stream_sync(messages, max_tokens, temperature, emit_chunk)
                else:
                    raise RuntimeError(f"Unsupported active driver: {driver}")
            except Exception as exc:
                # If Ollama connection vanished mid-run, downgrade cleanly for subsequent requests
                if self._driver == "ollama" and isinstance(exc, (urllib.error.URLError, ConnectionError, OSError)):
                    self._driver = "template_fallback"
                    self._detail = f"Ollama disconnected: {exc}"
                loop.call_soon_threadsafe(queue.put_nowait, ("error", exc))
            finally:
                loop.call_soon_threadsafe(queue.put_nowait, ("done", None))

        task = asyncio.create_task(asyncio.to_thread(_worker))
        try:
            while True:
                kind, payload = await queue.get()
                if kind == "chunk":
                    yield str(payload)
                elif kind == "error":
                    raise payload
                elif kind == "done":
                    break
        finally:
            await asyncio.gather(task, return_exceptions=True)

    async def complete_chat(
        self,
        messages: List[Dict[str, Any]],
        max_tokens: int = 2048,
        temperature: float = 0.6,
        images: Optional[List[str]] = None,
    ) -> str:
        """Collects a full completion string from the active local LLM backend."""
        parts: List[str] = []
        async for token in self.stream_chat(
            messages=messages,
            max_tokens=max_tokens,
            temperature=temperature,
            images=images,
        ):
            parts.append(token)
        return "".join(parts)


llm_runtime = LocalGemmaRuntime()
