"""
Steve Engine - Auto-Wake Daemon for Brain 2 (Local Gemma-4-12B)
Automatically starts engine/app.py on port 8000, establishes a Cloudflare Tunnel,
and registers the public tunnel URL with Steve's Edge Brain Registry (POST /api/brain/register).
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

ENGINE_DIR = os.path.dirname(os.path.abspath(__file__))
LOG_FILE = os.path.join(ENGINE_DIR, "wake_gemma.log")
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

VENV_PYTHON = os.path.join(ENGINE_DIR, ".venv", "Scripts", "python.exe")
if not os.path.exists(VENV_PYTHON):
    VENV_PYTHON = sys.executable

CLOUDFLARED_EXE = os.path.join(ENGINE_DIR, "cloudflared.exe")
CLOUDFLARED_DOWNLOAD_URL = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
TUNNEL_URL_REGEX = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")

REGISTER_ENDPOINTS = [
    os.getenv("STEVE_REGISTER_URL", "https://steve-ai-assistant.pages.dev/api/system/register-brain"),
    "https://steve-ai-assistant.ahad35738.workers.dev/api/system/register-brain",
    "https://steve-ai-assistant.pages.dev/api/brain/register",
    "https://steve-ai-assistant.ahad35738.workers.dev/api/brain/register",
]
SYNC_KEY = os.getenv("BRAIN_SYNC_KEY", "steve_brain_sync_2026")
LOCAL_HEALTH_URL = "http://127.0.0.1:8000/health"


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


def _acquire_single_instance_lock() -> bool:
    if os.path.isfile(PID_FILE):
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


def start_local_engine() -> subprocess.Popen:
    logger.info("Starting local Gemma-12B inference server (engine/app.py on port 8000)...")
    cmd = [VENV_PYTHON, "-m", "uvicorn", "app:app", "--host", "127.0.0.1", "--port", "8000", "--log-level", "warning"]
    
    # Run with creation flags for background execution on Windows
    creationflags = 0
    if sys.platform == "win32":
        creationflags = subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0x08000000

    proc = subprocess.Popen(
        cmd,
        cwd=ENGINE_DIR,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=creationflags,
    )
    return proc


def ensure_cloudflared_installed() -> str:
    # 1. Check local engine/cloudflared.exe
    if os.path.exists(CLOUDFLARED_EXE):
        return CLOUDFLARED_EXE

    # 2. Check PATH
    system_cf = shutil.which("cloudflared")
    if system_cf:
        return system_cf

    # 3. Download official binary
    logger.info("cloudflared.exe not found. Downloading official Cloudflare tunnel binary...")
    try:
        urllib.request.urlretrieve(CLOUDFLARED_DOWNLOAD_URL, CLOUDFLARED_EXE)
        logger.info(f"cloudflared.exe downloaded successfully to {CLOUDFLARED_EXE}")
        return CLOUDFLARED_EXE
    except Exception as e:
        logger.error(f"Failed to download cloudflared.exe: {e}")
        raise RuntimeError("cloudflared.exe is required for remote tunnel auto-registration.")


def register_tunnel_with_edge(tunnel_url: str) -> bool:
    logger.info(f"Attempting to register tunnel {tunnel_url} with Steve Edge Brain Registry...")
    payload = json.dumps({
        "brain": "brain2_gemma",
        "url": tunnel_url,
        "syncKey": SYNC_KEY,
    }).encode("utf-8")

    success = False
    for ep in REGISTER_ENDPOINTS:
        try:
            req = urllib.request.Request(
                ep,
                data=payload,
                headers={"Content-Type": "application/json", "User-Agent": "Steve-AutoWake/1.0"},
                method="POST"
            )
            with urllib.request.urlopen(req, timeout=10.0) as resp:
                if resp.status in (200, 201):
                    res_data = json.loads(resp.read().decode("utf-8"))
                    logger.info(f"Successfully registered Brain 2 with {ep}! Response: {res_data.get('message', 'OK')}")
                    success = True
                    break
        except Exception as e:
            logger.warning(f"Registration probe to {ep} failed: {e}")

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


def _persist_tunnel_info(tunnel_url: str) -> None:
    with open(INFO_FILE, "w", encoding="utf-8") as f:
        json.dump({
            "tunnel_url": tunnel_url,
            "local_url": "http://127.0.0.1:8000",
            "registered_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        }, f, indent=2)


def run_wake_loop():
    if not _acquire_single_instance_lock():
        return

    logger.info("=================================================================")
    logger.info("Steve Brain 2 (Local Gemma-12B) Auto-Wake Daemon Initializing")
    logger.info("=================================================================")

    engine_proc = None
    cf_proc = None
    last_registered_url = None
    unhealthy_streak = 0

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

    logger.info(f"Launching Cloudflare Quick Tunnel using {cf_bin} (metrics: 127.0.0.1:20242)...")
    cf_cmd = [
        cf_bin,
        "tunnel",
        "--metrics",
        "127.0.0.1:20242",
        "--url",
        "http://127.0.0.1:8000",
        "--no-autoupdate",
    ]
    cf_proc, tunnel_url = _launch_cloudflared_with_drain(cf_bin, cf_cmd, creationflags)

    if tunnel_url:
        last_registered_url = tunnel_url
        logger.info(f"Tunnel Established! Active public URL: {tunnel_url}")
        _persist_tunnel_info(tunnel_url)
        if is_local_engine_healthy():
            register_tunnel_with_edge(tunnel_url)
    else:
        logger.error("Could not extract trycloudflare.com URL from cloudflared.")

    # Step 4: Keepalive & Health Watchdog
    logger.info("Entering daemon watchdog loop. Monitoring engine and tunnel health...")
    last_sync_at = time.time()
    while True:
        try:
            time.sleep(15)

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

            # Check tunnel process
            if cf_proc and cf_proc.poll() is not None:
                logger.warning("cloudflared tunnel died. Re-launching tunnel...")
                cf_proc, new_url = _launch_cloudflared_with_drain(cf_bin, cf_cmd, creationflags)
                if new_url and new_url != last_registered_url:
                    tunnel_url = new_url
                    last_registered_url = new_url
                    logger.info(f"New tunnel URL detected: {tunnel_url}")
                    _persist_tunnel_info(tunnel_url)
                    if is_local_engine_healthy():
                        register_tunnel_with_edge(tunnel_url)
                        last_sync_at = time.time()

            # Periodic 30s heartbeat re-registration ONLY when local engine is confirmed healthy
            if tunnel_url and engine_healthy and (time.time() - last_sync_at >= 30):
                register_tunnel_with_edge(tunnel_url)
                last_sync_at = time.time()

        except KeyboardInterrupt:
            logger.info("Shutdown requested. Cleaning up child processes...")
            _terminate_proc_tree(cf_proc)
            _terminate_proc_tree(engine_proc)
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

