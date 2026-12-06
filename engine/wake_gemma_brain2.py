"""
Steve Engine - Auto-Wake Daemon for Brain 2 (Local Qwen2.5-Coder-7B / Ollama)
Automatically ensures E:\Ollama\ollama.exe is running with 8GB RAM tuning, starts engine/app.py on port 8000,
establishes a self-healing Cloudflare Tunnel, and registers the live URL with Steve's Edge Brain Registry.
"""

import os
import sys
import time
import re
import json
import logging
import urllib.request
import urllib.error
import subprocess
import shutil
from pathlib import Path

ENGINE_PATH = Path(__file__).resolve().parent
ENGINE_DIR = str(ENGINE_PATH)
REPO_DIR = str(ENGINE_PATH.parent)


def _load_dotenv_files() -> None:
    """Loads engine/.env and repo/.env cleanly regardless of launch CWD (e.g. Windows Task Scheduler)."""
    for env_path in (ENGINE_PATH / ".env", ENGINE_PATH.parent / ".env"):
        if not env_path.is_file():
            continue
        try:
            for raw_line in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                k = key.strip()
                v = val.strip().strip('"').strip("'")
                if k and not os.environ.get(k):
                    os.environ[k] = v
        except Exception:
            pass


_load_dotenv_files()

LOG_FILE = os.path.join(ENGINE_DIR, "wake_gemma.log")
ENGINE_APP_LOG = os.path.join(ENGINE_DIR, "engine_app.log")
STATUS_FILE = os.path.join(ENGINE_DIR, "brain2_status.log")
INFO_FILE = os.path.join(ENGINE_DIR, "tunnel_info.json")
PID_FILE = os.path.join(ENGINE_DIR, "wake_gemma.pid")

log_handlers = [logging.FileHandler(LOG_FILE, encoding="utf-8")]
if sys.stdout is not None:
    log_handlers.append(logging.StreamHandler(sys.stdout))

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [%(levelname)s] [WAKE-GEMMA-BRAIN2] %(message)s",
    handlers=log_handlers,
)
logger = logging.getLogger("wake_gemma")

VENV_PYTHON = str(ENGINE_PATH / ".venv" / "Scripts" / "python.exe")
if not os.path.exists(VENV_PYTHON):
    VENV_PYTHON = sys.executable

BIN_CLOUDFLARED_EXE = str(ENGINE_PATH / "bin" / "cloudflared.exe")
CLOUDFLARED_EXE = str(ENGINE_PATH / "cloudflared.exe")
CLOUDFLARED_DOWNLOAD_URL = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
TUNNEL_URL_REGEX = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")

WORKER_BASE = os.getenv("STEVE_WORKER_URL", "https://steve-ai-assistant.ahad35738.workers.dev").rstrip("/")
REGISTER_ENDPOINTS = [
    os.getenv("STEVE_REGISTER_URL", f"{WORKER_BASE}/api/system/register-brain"),
    "https://steve-ai-assistant.pages.dev/api/system/register-brain",
    f"{WORKER_BASE}/api/brain/register",
    "https://steve-ai-assistant.pages.dev/api/brain/register",
]
AUTH_LOGIN_URL = os.getenv("STEVE_AUTH_URL", f"{WORKER_BASE}/api/auth/login")
SYNC_KEY = (os.getenv("STEVE_BRAIN_SYNC_KEY") or os.getenv("BRAIN_SYNC_KEY") or "").strip()
ENGINE_SHARED_SECRET = os.getenv("ENGINE_SHARED_SECRET", "").strip()
ADMIN_USERNAME = os.getenv("STEVE_ADMIN_USERNAME", "steve_admin")
ADMIN_PASSWORD = os.getenv("STEVE_ADMIN_PASSWORD", "")
LOCAL_HEALTH_URL = "http://127.0.0.1:8000/health"
HEARTBEAT_INTERVAL_SECONDS = 45
_cached_jwt_token: str | None = None
_cached_git_commit: str | None = None


def _is_pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if sys.platform == "win32":
        try:
            out = subprocess.check_output(
                ["tasklist", "/FI", f"PID eq {pid}", "/NH"],
                text=True,
                stderr=subprocess.DEVNULL,
                creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0x08000000,
            )
            return str(pid) in out
        except Exception:
            return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


_SINGLETON_MUTEX_HANDLE = None
_ENGINE_LOG_FILE_HANDLE = None


def _acquire_single_instance_lock() -> bool:
    """Acquires an OS kernel mutex on Windows (with PID metadata file) to guarantee single-daemon execution."""
    global _SINGLETON_MUTEX_HANDLE
    if sys.platform == "win32":
        try:
            import ctypes

            kernel32 = ctypes.windll.kernel32
            for mutex_name in ("Global\\SteveBrain2AutoWakeMutex", "Local\\SteveBrain2AutoWakeMutex"):
                kernel32.SetLastError(0)
                handle = kernel32.CreateMutexW(None, True, mutex_name)
                last_err = kernel32.GetLastError()
                if handle and last_err == 183:  # ERROR_ALREADY_EXISTS
                    kernel32.CloseHandle(handle)
                    logger.info(f"Another wake daemon already owns {mutex_name}. Exiting duplicate.")
                    return False
                if handle:
                    _SINGLETON_MUTEX_HANDLE = handle
                    break
                if last_err != 5:  # Retry Local\\ only on ERROR_ACCESS_DENIED (5)
                    break
        except Exception as exc:
            logger.warning(f"Windows mutex check fallback to PID lock: {exc}")

    if _SINGLETON_MUTEX_HANDLE is None and os.path.isfile(PID_FILE):
        try:
            with open(PID_FILE, "r", encoding="utf-8") as f:
                existing_pid = int((f.read() or "0").strip())
            if existing_pid != os.getpid() and _is_pid_alive(existing_pid):
                logger.info(f"Another wake daemon is already running (PID {existing_pid}). Exiting duplicate.")
                return False
        except Exception:
            pass
    try:
        with open(PID_FILE, "w", encoding="utf-8") as f:
            f.write(str(os.getpid()))
    except Exception:
        pass
    return True


def _release_single_instance_lock() -> None:
    """Releases OS mutex handle cleanly on daemon shutdown."""
    global _SINGLETON_MUTEX_HANDLE
    if sys.platform == "win32" and _SINGLETON_MUTEX_HANDLE:
        try:
            import ctypes

            ctypes.windll.kernel32.ReleaseMutex(_SINGLETON_MUTEX_HANDLE)
            ctypes.windll.kernel32.CloseHandle(_SINGLETON_MUTEX_HANDLE)
        except Exception:
            pass
        _SINGLETON_MUTEX_HANDLE = None


def _terminate_proc_tree(proc: subprocess.Popen | None) -> None:
    if not proc:
        return
    try:
        if proc.poll() is not None:
            return
        if sys.platform == "win32":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0x08000000,
            )
        else:
            proc.terminate()
    except Exception:
        pass


def _is_port_8000_bound() -> bool:
    import socket
    try:
        with socket.create_connection(("127.0.0.1", 8000), timeout=0.6):
            return True
    except Exception:
        return False


def is_local_engine_healthy(timeout: float = 2.0) -> bool:
    try:
        req = urllib.request.Request(LOCAL_HEALTH_URL, headers={"User-Agent": "Steve-AutoWake/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                return data.get("status") == "ok" or data.get("online") is True or "model" in data
    except Exception:
        return False
    return False


def _open_rotating_engine_log():
    """Opens a size-rotated file stream (5MB x 3 backups) for engine/app.py stdout+stderr."""
    global _ENGINE_LOG_FILE_HANDLE
    from logging.handlers import RotatingFileHandler

    if _ENGINE_LOG_FILE_HANDLE is not None:
        try:
            _ENGINE_LOG_FILE_HANDLE.close()
        except Exception:
            pass
        _ENGINE_LOG_FILE_HANDLE = None

    rotator = RotatingFileHandler(
        ENGINE_APP_LOG,
        maxBytes=5 * 1024 * 1024,
        backupCount=3,
        encoding="utf-8",
    )
    try:
        if os.path.isfile(ENGINE_APP_LOG) and os.path.getsize(ENGINE_APP_LOG) >= 5 * 1024 * 1024:
            rotator.doRollover()
    finally:
        rotator.close()

    _ENGINE_LOG_FILE_HANDLE = open(ENGINE_APP_LOG, "a", encoding="utf-8", errors="replace")
    return _ENGINE_LOG_FILE_HANDLE


def start_local_engine() -> subprocess.Popen:
    logger.info("Starting local Qwen2.5-Coder-7B inference server (engine/app.py on port 8000)...")
    cmd = [VENV_PYTHON, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"]

    # Run with creation flags for background execution on Windows
    creationflags = 0
    if sys.platform == "win32":
        creationflags = subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0x08000000

    log_stream = _open_rotating_engine_log()
    proc = subprocess.Popen(
        cmd,
        cwd=ENGINE_DIR,
        stdout=log_stream,
        stderr=subprocess.STDOUT,
        creationflags=creationflags,
    )
    return proc


def _write_status_log(state: str, tunnel_url: str = "", registered: bool = False, detail: str = "") -> None:
    try:
        health_info = _get_local_engine_health_details()
        entry = {
            "state": state,
            "pid": os.getpid(),
            "model": health_info["model"],
            "backend_mode": health_info["backend_mode"],
            "driver": health_info["driver"],
            "ollamaRunning": _is_ollama_listening(timeout=1.0),
            "localEngineHealthy": health_info["healthy"],
            "tunnelUrl": tunnel_url,
            "registered": registered,
            "detail": detail,
            "updatedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        }
        with open(STATUS_FILE, "w", encoding="utf-8") as sf:
            json.dump(entry, sf, indent=2)
    except Exception:
        pass


def ensure_cloudflared_installed() -> str:
    # 1. Check engine/bin/cloudflared.exe and engine/cloudflared.exe
    for candidate in (BIN_CLOUDFLARED_EXE, CLOUDFLARED_EXE):
        if os.path.exists(candidate):
            return candidate

    # 2. Check PATH
    system_cf = shutil.which("cloudflared")
    if system_cf:
        return system_cf

    # 3. Download official binary into engine/bin/cloudflared.exe
    os.makedirs(os.path.dirname(BIN_CLOUDFLARED_EXE), exist_ok=True)
    logger.info("cloudflared.exe not found. Downloading official Cloudflare tunnel binary into engine/bin/...")
    try:
        urllib.request.urlretrieve(CLOUDFLARED_DOWNLOAD_URL, BIN_CLOUDFLARED_EXE)
        logger.info(f"cloudflared.exe downloaded successfully to {BIN_CLOUDFLARED_EXE}")
        return BIN_CLOUDFLARED_EXE
    except Exception as e:
        logger.error(f"Failed to download cloudflared.exe: {e}")
        raise RuntimeError("cloudflared.exe is required for remote tunnel auto-registration.")


def _get_git_commit() -> str:
    global _cached_git_commit
    if _cached_git_commit is not None:
        return _cached_git_commit
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=os.path.dirname(ENGINE_DIR),
            text=True,
            timeout=3,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" and hasattr(subprocess, "CREATE_NO_WINDOW") else 0,
        ).strip()
        _cached_git_commit = out
    except Exception:
        _cached_git_commit = ""
    return _cached_git_commit


DEFAULT_BRAIN2_MODEL = (
    os.getenv("LOCAL_BRAIN2_MODEL")
    or os.getenv("LOCAL_GEMMA_MODEL")
    or "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M"
).strip()


def _get_local_engine_health_details() -> dict:
    try:
        req = urllib.request.Request(LOCAL_HEALTH_URL, headers={"User-Agent": "Steve-AutoWake/2.0"})
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                return {
                    "healthy": True,
                    "model": str(data.get("model") or DEFAULT_BRAIN2_MODEL),
                    "backend_mode": str(data.get("backend_mode") or ""),
                    "driver": str(data.get("driver") or data.get("backend") or ""),
                }
    except Exception:
        pass
    return {
        "healthy": False,
        "model": DEFAULT_BRAIN2_MODEL,
        "backend_mode": "template_fallback",
        "driver": "template_fallback",
    }


def _get_local_engine_model() -> str:
    return _get_local_engine_health_details()["model"]


def _ensure_worker_jwt() -> str | None:
    global _cached_jwt_token
    if _cached_jwt_token:
        return _cached_jwt_token
    if not ADMIN_PASSWORD:
        return None
    try:
        payload = json.dumps({"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}).encode("utf-8")
        req = urllib.request.Request(
            AUTH_LOGIN_URL,
            data=payload,
            headers={"Content-Type": "application/json", "User-Agent": "Steve-AutoWake/2.0"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=8.0) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                _cached_jwt_token = data.get("token")
                return _cached_jwt_token
    except Exception:
        pass
    return None


def _is_external_tunnel_reachable(tunnel_url: str, timeout: float = 5.0) -> bool:
    if not tunnel_url:
        return False
    try:
        req = urllib.request.Request(f"{tunnel_url.rstrip('/')}/health", headers={"User-Agent": "Steve-TunnelCheck/2.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status == 200
    except Exception:
        return False


def register_tunnel_with_edge(tunnel_url: str) -> bool:
    logger.info(f"Syncing Brain 2 ({tunnel_url}) -> Steve Edge Brain Registry...")
    health = _get_local_engine_health_details()
    model_name = health["model"]
    git_commit = _get_git_commit()
    payload = json.dumps({
        "brain": "brain2",
        "brainId": "brain2_gemma",
        "url": tunnel_url,
        "model": model_name,
        "backend_mode": health["backend_mode"],
        "driver": health["driver"],
        "status": "online",
        "git_commit": git_commit,
        "syncKey": SYNC_KEY,
    }).encode("utf-8")

    headers = {"Content-Type": "application/json", "User-Agent": "Steve-AutoWake/2.0"}
    if SYNC_KEY:
        headers["x-sync-key"] = SYNC_KEY
    jwt = _ensure_worker_jwt()
    if jwt:
        headers["Authorization"] = f"Bearer {jwt}"
    if not SYNC_KEY and not jwt:
        msg = "Cannot register Brain 2: missing STEVE_BRAIN_SYNC_KEY / BRAIN_SYNC_KEY and admin credentials in engine/.env."
        logger.error(msg)
        _write_status_log("degraded", tunnel_url, False, msg)
        return False

    success = False
    for ep in REGISTER_ENDPOINTS:
        try:
            req = urllib.request.Request(
                ep,
                data=payload,
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10.0) as resp:
                if resp.status in (200, 201):
                    res_data = json.loads(resp.read().decode("utf-8"))
                    logger.info(f"Brain 2 LIVE & SYNCED -> {ep} ({model_name}): {res_data.get('message', 'OK')}")
                    _write_status_log("online", tunnel_url, True, f"Synced to {ep}")
                    success = True
                    break
        except Exception as e:
            logger.warning(f"Registration probe to {ep} failed: {e}")

    if not success:
        _write_status_log("degraded", tunnel_url, False, "All registration endpoints unreachable")
    return success


def _launch_cloudflared_with_drain(cf_bin: str, cf_cmd: list[str], creationflags: int):
    """Starts cloudflared with background pipe drain threads and discovers live trycloudflare URL."""
    import threading

    proc = subprocess.Popen(
        cf_cmd,
        cwd=ENGINE_DIR,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        bufsize=1,
        creationflags=creationflags,
    )
    found_url = {"value": None}

    def _drain(pipe):
        if not pipe:
            return
        try:
            for line in iter(pipe.readline, ""):
                m = TUNNEL_URL_REGEX.search(line)
                if m and not found_url["value"]:
                    found_url["value"] = m.group(0).strip()
        except Exception:
            pass
        finally:
            try:
                pipe.close()
            except Exception:
                pass

    threading.Thread(target=_drain, args=(proc.stdout,), daemon=True).start()
    threading.Thread(target=_drain, args=(proc.stderr,), daemon=True).start()

    start_wait = time.time()
    while time.time() - start_wait < 35:
        if found_url["value"]:
            break
        if proc.poll() is not None:
            logger.error("cloudflared process terminated unexpectedly.")
            break
        # Also query local metrics endpoint in case line formatting varies
        try:
            req = urllib.request.Request("http://127.0.0.1:20242/quicktunnel", headers={"User-Agent": "Steve-AutoWake"})
            with urllib.request.urlopen(req, timeout=1.0) as resp:
                if resp.status == 200:
                    hostname = str(json.loads(resp.read().decode("utf-8")).get("hostname") or "").strip()
                    if hostname:
                        found_url["value"] = hostname if hostname.startswith("http") else f"https://{hostname}"
                        break
        except Exception:
            pass
        time.sleep(0.25)

    return proc, found_url["value"]


def _wait_for_tunnel_warmup(tunnel_url: str, max_wait: float = 16.0) -> None:
    """Waits briefly for cloudflared readyConnections>=1 and external DNS propagation before registration."""
    deadline = time.time() + max_wait
    while time.time() < deadline:
        ready_ok = False
        try:
            req = urllib.request.Request("http://127.0.0.1:20242/ready", headers={"User-Agent": "Steve-AutoWake"})
            with urllib.request.urlopen(req, timeout=1.5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                ready_ok = int(data.get("readyConnections", 0)) >= 1
        except Exception:
            ready_ok = False
        if ready_ok and _is_external_tunnel_reachable(tunnel_url, timeout=3.0):
            return
        time.sleep(1.2)


def _persist_tunnel_info(tunnel_url: str) -> None:
    with open(INFO_FILE, "w", encoding="utf-8") as f:
        json.dump({
            "tunnel_url": tunnel_url,
            "local_url": "http://127.0.0.1:8000",
            "registered_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        }, f, indent=2)


def _is_ollama_listening(timeout: float = 1.5) -> bool:
    """Checks whether local Ollama server responds on 127.0.0.1:11434/api/tags."""
    base = (os.getenv("OLLAMA_BASE_URL") or "http://127.0.0.1:11434").strip().rstrip("/")
    if base.endswith("/v1"):
        base = base[:-3]
    tags_url = f"{base}/api/tags" if base else "http://127.0.0.1:11434/api/tags"
    try:
        req = urllib.request.Request(tags_url, headers={"User-Agent": "Steve-OllamaProbe/1.0"}, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status == 200
    except Exception:
        return False


def _build_ollama_subprocess_env() -> dict:
    """Builds 8GB-RAM-optimized Ollama environment variables defaulting to E:\\Ollama\\models."""
    ollama_env = os.environ.copy()
    if not ollama_env.get("OLLAMA_MODELS"):
        ollama_env["OLLAMA_MODELS"] = r"E:\Ollama\models"
    ollama_env.setdefault("OLLAMA_FLASH_ATTENTION", "1")
    ollama_env.setdefault("OLLAMA_KV_CACHE_TYPE", "q8_0")
    ollama_env.setdefault("OLLAMA_CONTEXT_LENGTH", "4096")
    ollama_env.setdefault("OLLAMA_MAX_LOADED_MODELS", "1")
    ollama_env.setdefault("OLLAMA_KEEP_ALIVE", "15m")
    return ollama_env


def ensure_ollama_running(max_wait_seconds: float = 15.0) -> bool:
    """Probes local Ollama and starts `ollama serve` hidden (prioritizing E:\\Ollama\\ollama.exe) if installed."""
    if _is_ollama_listening(timeout=1.5):
        logger.info("[OLLAMA] Local Ollama server is already listening on 127.0.0.1:11434.")
        return True

    ollama_candidates = [
        r"E:\Ollama\ollama.exe",
        shutil.which("ollama"),
        os.path.expandvars(r"%LOCALAPPDATA%\Programs\Ollama\ollama.exe"),
        os.path.expandvars(r"%ProgramFiles%\Ollama\ollama.exe"),
    ]
    ollama_bin = next((cand for cand in ollama_candidates if cand and os.path.isfile(cand)), None)
    if not ollama_bin:
        logger.info("[OLLAMA] Ollama binary not found at E:\\Ollama\\ollama.exe, PATH, or standard install paths; skipping auto-start.")
        return False

    ollama_env = _build_ollama_subprocess_env()
    logger.info(f"[OLLAMA] Starting hidden local Ollama daemon: {ollama_bin} serve (models={ollama_env['OLLAMA_MODELS']})")
    creationflags = 0
    if sys.platform == "win32":
        creationflags = subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0x08000000
    try:
        subprocess.Popen(
            [ollama_bin, "serve"],
            cwd=os.path.dirname(ollama_bin) or ENGINE_DIR,
            env=ollama_env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creationflags,
        )
    except Exception as exc:
        logger.warning(f"[OLLAMA] Failed spawning ollama serve: {exc}")
        return False

    deadline = time.time() + max_wait_seconds
    while time.time() < deadline:
        if _is_ollama_listening(timeout=1.0):
            logger.info("[OLLAMA] Ollama daemon is ready on 127.0.0.1:11434.")
            return True
        time.sleep(0.5)

    logger.warning(f"[OLLAMA] Started ollama serve but port 11434 did not respond within {max_wait_seconds:.0f}s.")
    return False


def run_wake_loop():
    if not _acquire_single_instance_lock():
        return

    logger.info("=================================================================")
    logger.info("Steve Brain 2 (Local Qwen2.5-Coder-7B / Ollama) Auto-Wake Daemon Initializing")
    logger.info("=================================================================")

    missing_secrets = [
        label for label, val in (
            ("ENGINE_SHARED_SECRET", ENGINE_SHARED_SECRET),
            ("STEVE_BRAIN_SYNC_KEY/BRAIN_SYNC_KEY", SYNC_KEY),
        ) if not val
    ]
    if missing_secrets:
        secret_err = (
            f"CRITICAL: Missing required engine/.env variable(s): {', '.join(missing_secrets)}. "
            "Worker authentication and /api/system/register-brain sync will fail with HTTP 401 until configured."
        )
        logger.error(secret_err)
        _write_status_log("degraded", "", False, secret_err)

    engine_proc = None
    cf_proc = None
    last_registered_url = None
    unhealthy_streak = 0

    # Step 0: Auto-start E:\Ollama daemon if installed so engine/app.py initializes straight into real_llm
    ensure_ollama_running(max_wait_seconds=15.0)

    # Step 1: Ensure engine is running without spawning duplicate processes if already booting
    if not is_local_engine_healthy():
        if _is_port_8000_bound():
            logger.info("Port 8000 is already bound; waiting briefly for local engine readiness...")
            for _ in range(10):
                time.sleep(1)
                if is_local_engine_healthy():
                    break
        if not is_local_engine_healthy():
            engine_proc = start_local_engine()
            for _ in range(30):
                time.sleep(1)
                if is_local_engine_healthy():
                    logger.info("Local engine is online and responding at http://127.0.0.1:8000/health")
                    break
            else:
                logger.warning("Local engine did not respond within 30s. Will retry inside watchdog.")
    else:
        logger.info("Local engine is already running at http://127.0.0.1:8000/health")

    # Step 2: Ensure cloudflared binary is available
    cf_bin = ensure_cloudflared_installed()

    # Step 3: Launch Cloudflare Tunnel with metrics API enabled
    creationflags = 0
    if sys.platform == "win32":
        creationflags = subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0x08000000

    logger.info(f"Launching Cloudflare Quick Tunnel using {cf_bin} (http2, metrics: 127.0.0.1:20242)...")
    cf_cmd = [
        cf_bin,
        "tunnel",
        "--protocol",
        "http2",
        "--metrics",
        "127.0.0.1:20242",
        "--url",
        "http://127.0.0.1:8000",
        "--no-autoupdate",
    ]
    cf_proc, tunnel_url = _launch_cloudflared_with_drain(cf_bin, cf_cmd, creationflags)
    if not tunnel_url:
        _terminate_proc_tree(cf_proc)
        cf_cmd = [cf_bin, "tunnel", "--metrics", "127.0.0.1:20242", "--url", "http://127.0.0.1:8000", "--no-autoupdate"]
        cf_proc, tunnel_url = _launch_cloudflared_with_drain(cf_bin, cf_cmd, creationflags)

    if tunnel_url:
        last_registered_url = tunnel_url
        logger.info(f"Tunnel Established! Waiting briefly for edge warmup: {tunnel_url}")
        _persist_tunnel_info(tunnel_url)
        _wait_for_tunnel_warmup(tunnel_url)
        if is_local_engine_healthy():
            register_tunnel_with_edge(tunnel_url)
    else:
        logger.error("Could not extract trycloudflare.com URL from cloudflared.")

    # Step 4: Auto-Healing Keepalive & 45s Heartbeat Watchdog
    logger.info("Entering daemon watchdog loop (45s heartbeat + Quick Tunnel auto-heal)...")
    last_sync_at = time.time()
    tunnel_fail_streak = 0
    while True:
        try:
            time.sleep(15)

            if not _is_ollama_listening(timeout=1.5):
                logger.warning("[WATCHDOG] Local Ollama server (127.0.0.1:11434) unreachable; restarting E:\\Ollama\\ollama.exe...")
                ensure_ollama_running(max_wait_seconds=15.0)

            engine_healthy = is_local_engine_healthy(timeout=3.0)
            if not engine_healthy:
                unhealthy_streak += 1
                logger.warning(f"Local engine health check failed ({unhealthy_streak}/2).")
                if unhealthy_streak >= 2 and not _is_port_8000_bound():
                    _terminate_proc_tree(engine_proc)
                    engine_proc = start_local_engine()
                    unhealthy_streak = 0
                elif unhealthy_streak >= 3:
                    # Process is wedged while holding port 8000: terminate our child tree and restart
                    _terminate_proc_tree(engine_proc)
                    time.sleep(1)
                    if not is_local_engine_healthy(timeout=2.0) and not _is_port_8000_bound():
                        engine_proc = start_local_engine()
                    unhealthy_streak = 0
            else:
                unhealthy_streak = 0

            # Auto-heal tunnel if exited OR failed external reachability probe twice while engine is healthy
            need_respawn = (cf_proc is None) or (cf_proc.poll() is not None)
            if not need_respawn and tunnel_url and engine_healthy and (time.time() - last_sync_at >= HEARTBEAT_INTERVAL_SECONDS):
                if not _is_external_tunnel_reachable(tunnel_url):
                    tunnel_fail_streak += 1
                    logger.warning(f"External tunnel health check failed ({tunnel_fail_streak}/2) for {tunnel_url}")
                    if tunnel_fail_streak >= 2:
                        need_respawn = True
                        tunnel_fail_streak = 0
                else:
                    tunnel_fail_streak = 0

            if need_respawn:
                logger.warning("Respawning self-healing cloudflared Quick Tunnel...")
                _terminate_proc_tree(cf_proc)
                cf_proc, new_url = _launch_cloudflared_with_drain(cf_bin, cf_cmd, creationflags)
                if new_url:
                    tunnel_url = new_url
                    last_registered_url = new_url
                    logger.info(f"New tunnel URL established: {tunnel_url}")
                    _persist_tunnel_info(tunnel_url)
                    _wait_for_tunnel_warmup(tunnel_url)
                    if is_local_engine_healthy():
                        register_tunnel_with_edge(tunnel_url)
                        last_sync_at = time.time()

            # Periodic 45s heartbeat re-registration when local engine is healthy
            if tunnel_url and engine_healthy and (time.time() - last_sync_at >= HEARTBEAT_INTERVAL_SECONDS):
                register_tunnel_with_edge(tunnel_url)
                last_sync_at = time.time()

        except KeyboardInterrupt:
            logger.info("Shutdown requested. Cleaning up child processes...")
            _terminate_proc_tree(cf_proc)
            _terminate_proc_tree(engine_proc)
            _release_single_instance_lock()
            try:
                if os.path.isfile(PID_FILE):
                    os.remove(PID_FILE)
            except Exception:
                pass
            break
        except Exception as e:
            logger.error(f"Watchdog error: {e}")
            time.sleep(5)


if __name__ == "__main__":
    run_wake_loop()

