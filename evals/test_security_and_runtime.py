import asyncio
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
ENGINE_DIR = REPO_ROOT / "engine"
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

import app as engine_app_mod
import llm_runtime as llm_runtime_mod
import wake_gemma_brain2 as wake_mod


async def _asgi_request(asgi_app, method: str, path: str, headers=None, body: bytes = b""):
    raw_headers = []
    for k, v in (headers or {}).items():
        raw_headers.append((k.lower().encode("latin-1"), v.encode("latin-1")))

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": raw_headers,
        "client": ("127.0.0.1", 50000),
        "server": ("127.0.0.1", 8000),
    }

    sent_events = []
    body_sent = False

    async def receive():
        nonlocal body_sent
        if not body_sent:
            body_sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.disconnect"}

    async def send(event):
        sent_events.append(event)

    await asgi_app(scope, receive, send)
    status_code = 500
    resp_headers = {}
    chunks = []
    for ev in sent_events:
        if ev["type"] == "http.response.start":
            status_code = ev["status"]
            resp_headers = {
                k.decode("latin-1").lower(): v.decode("latin-1")
                for k, v in ev.get("headers", [])
            }
        elif ev["type"] == "http.response.body":
            chunks.append(ev.get("body", b""))
    return status_code, resp_headers, b"".join(chunks).decode("utf-8", errors="replace")


class EngineAuthAndRuntimeTests(unittest.TestCase):
    def test_public_health_and_v1_models_open_and_honest_backend_mode(self):
        status, _, body = asyncio.run(_asgi_request(engine_app_mod.app, "GET", "/health"))
        self.assertEqual(status, 200)
        parsed = json.loads(body)
        self.assertTrue(parsed.get("ok"))
        self.assertIn(parsed.get("backend_mode"), ("real_llm", "template_fallback"))
        self.assertIn("driver", parsed)

        status_models, _, _ = asyncio.run(_asgi_request(engine_app_mod.app, "GET", "/v1/models"))
        self.assertEqual(status_models, 200)

        status_opt, opt_headers, _ = asyncio.run(_asgi_request(engine_app_mod.app, "OPTIONS", "/api/chat"))
        self.assertEqual(status_opt, 200)
        self.assertEqual(opt_headers.get("access-control-allow-private-network"), "true")

    def test_protected_engine_routes_enforce_x_steve_engine_secret(self):
        prev_secret = os.environ.get("ENGINE_SHARED_SECRET")
        os.environ["ENGINE_SHARED_SECRET"] = "unit-test-shared-secret"
        try:
            # Missing header -> 401
            st1, _, b1 = asyncio.run(
                _asgi_request(
                    engine_app_mod.app,
                    "POST",
                    "/api/chat",
                    headers={"Content-Type": "application/json"},
                    body=b'{"messages":[{"role":"user","content":"hi"}]}',
                )
            )
            self.assertEqual(st1, 401)
            self.assertIn("Unauthorized", b1)

            # Wrong secret -> 401
            st2, _, _ = asyncio.run(
                _asgi_request(
                    engine_app_mod.app,
                    "GET",
                    "/api/engine/health",
                    headers={"X-Steve-Engine-Secret": "wrong-secret"},
                )
            )
            self.assertEqual(st2, 401)

            # Valid secret -> 200
            st3, _, b3 = asyncio.run(
                _asgi_request(
                    engine_app_mod.app,
                    "GET",
                    "/api/engine/health",
                    headers={"X-Steve-Engine-Secret": "unit-test-shared-secret"},
                )
            )
            self.assertEqual(st3, 200)
            self.assertEqual(json.loads(b3).get("status"), "online")
        finally:
            if prev_secret is None:
                os.environ.pop("ENGINE_SHARED_SECRET", None)
            else:
                os.environ["ENGINE_SHARED_SECRET"] = prev_secret

    def test_llm_runtime_detects_ollama_and_honest_fallback(self):
        rt = llm_runtime_mod.LocalGemmaRuntime()
        with mock.patch.object(
            llm_runtime_mod,
            "probe_ollama_backend",
            return_value=(True, "gemma4:12b", "http://127.0.0.1:11434/v1", "ok"),
        ):
            st = rt.initialize(allow_network_probe=True)
            self.assertEqual(st["backend_mode"], "real_llm")
            self.assertEqual(st["driver"], "ollama")
            self.assertEqual(st["model"], "gemma4:12b")

        rt_fallback = llm_runtime_mod.LocalGemmaRuntime()
        with (
            mock.patch.object(llm_runtime_mod, "probe_ollama_backend", return_value=(False, "", "", "offline")),
            mock.patch.object(llm_runtime_mod, "find_gguf_model", return_value=None),
            mock.patch.object(llm_runtime_mod, "find_transformers_model_dir", return_value=None),
        ):
            st2 = rt_fallback.initialize(allow_network_probe=True)
            self.assertEqual(st2["backend_mode"], "template_fallback")
            self.assertEqual(st2["driver"], "template_fallback")

    def test_load_engine_dotenv_and_wake_daemon_mutex_and_logging(self):
        with tempfile.NamedTemporaryFile("w", suffix=".env", delete=False, encoding="utf-8") as tmp:
            tmp.write("# Comment\nexport TEST_STEVE_FOO=\"bar_baz\"\n")
            tmp_path = tmp.name
        try:
            os.environ.pop("TEST_STEVE_FOO", None)
            parsed = llm_runtime_mod.load_engine_dotenv(tmp_path)
            self.assertEqual(parsed.get("TEST_STEVE_FOO"), "bar_baz")
            self.assertEqual(os.environ.get("TEST_STEVE_FOO"), "bar_baz")
        finally:
            os.environ.pop("TEST_STEVE_FOO", None)
            os.remove(tmp_path)

        wake_src = (ENGINE_DIR / "wake_gemma_brain2.py").read_text(encoding="utf-8")
        self.assertIn("Global\\\\SteveBrain2AutoWakeMutex", wake_src)
        self.assertIn("engine_app.log", wake_src)
        self.assertIn("ensure_ollama_running", wake_src)
        self.assertTrue(hasattr(wake_mod, "run_wake_loop"))

    def test_archive_detection_and_colab_launcher_py_compile(self):
        rt = llm_runtime_mod.LocalGemmaRuntime()
        with (
            mock.patch.object(llm_runtime_mod, "probe_ollama_backend", return_value=(False, "", "", "offline")),
            mock.patch.object(llm_runtime_mod, "find_gguf_model", return_value=None),
            mock.patch.object(llm_runtime_mod, "find_transformers_model_dir", return_value=None),
            mock.patch.object(
                llm_runtime_mod,
                "find_unextracted_model_archive",
                return_value=str(REPO_ROOT / "gemma-4-transformers-gemma-4-12b-it-v2.tar.gz"),
            ),
        ):
            st = rt.initialize(allow_network_probe=True)
            self.assertEqual(st["backend_mode"], "template_fallback")
            self.assertIn("unextracted archive", st["detail"].lower())
            self.assertIn("Qwen2.5-Coder-7B-Instruct-abliterated", st["detail"])

        colab_script = ENGINE_DIR / "colab_brain1_launcher.py"
        self.assertTrue(colab_script.is_file(), "colab_brain1_launcher.py must exist")
        src = colab_script.read_text(encoding="utf-8")
        self.assertIn("X-Steve-Engine-Secret", src)
        self.assertIn("STEVE_BRAIN_SYNC_KEY", src)
        self.assertNotIn("steve_brain_sync_2026", src)
        import py_compile

        py_compile.compile(str(colab_script), doraise=True)

    def test_ollama_autostart_invokes_serve_when_binary_exists(self):
        with (
            mock.patch.object(wake_mod, "_is_ollama_listening", side_effect=[False, True]),
            mock.patch.object(wake_mod.shutil, "which", return_value="C:\\Ollama\\ollama.exe"),
            mock.patch.object(
                wake_mod.os.path,
                "isfile",
                side_effect=lambda p: str(p).lower().endswith("ollama.exe") and str(p).startswith("E:"),
            ),
            mock.patch.object(wake_mod.subprocess, "Popen") as mock_popen,
        ):
            ok = wake_mod.ensure_ollama_running(max_wait_seconds=2.0)
            self.assertTrue(ok)
            mock_popen.assert_called_once()
            args, kwargs = mock_popen.call_args
            self.assertEqual(args[0], [r"E:\Ollama\ollama.exe", "serve"])
            self.assertEqual(kwargs["env"]["OLLAMA_KV_CACHE_TYPE"], "q8_0")
            self.assertEqual(kwargs["env"]["OLLAMA_CONTEXT_LENGTH"], "4096")
            self.assertEqual(kwargs["env"]["OLLAMA_FLASH_ATTENTION"], "1")
            self.assertEqual(kwargs["env"]["OLLAMA_MAX_LOADED_MODELS"], "1")

    def test_ollama_api_tags_auto_resolves_qwen_never_false_fallback(self):
        tags_json = json.dumps({
            "models": [
                {"name": "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M"}
            ]
        }).encode("utf-8")

        class _FakeResp:
            status = 200
            def __enter__(self): return self
            def __exit__(self, *a): pass
            def read(self): return tags_json

        prev = os.environ.get("LOCAL_GEMMA_MODEL")
        os.environ["LOCAL_GEMMA_MODEL"] = "gemma3:12b"
        try:
            with mock.patch.object(llm_runtime_mod.urllib.request, "urlopen", return_value=_FakeResp()):
                ok, resolved_model, _, _ = llm_runtime_mod.probe_ollama_backend(timeout=1.0)
                self.assertTrue(ok)
                self.assertEqual(resolved_model, "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M")
        finally:
            if prev is None:
                os.environ.pop("LOCAL_GEMMA_MODEL", None)
            else:
                os.environ["LOCAL_GEMMA_MODEL"] = prev


if __name__ == "__main__":
    unittest.main()
