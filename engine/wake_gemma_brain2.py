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

REGISTER_ENDPOINTS = [
    os.getenv("STEVE_REGISTER_URL", "https://steve-ai-assistant.pages.dev/api/system/register-brain"),
    "https://steve-ai-assistant.ahad35738.workers.dev/api/system/register-brain",
    "https://steve-ai-assistant.pages.dev/api/brain/register",
    "https://steve-ai-assistant.ahad35738.workers.dev/api/brain/register",
]
SYNC_KEY = os.getenv("BRAIN_SYNC_KEY", "steve_brain_sync_2026")
LOCAL_HEALTH_URL = "http://127.0.0.1:8000/health"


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


def run_wake_loop():
    logger.info("=================================================================")
    logger.info("Steve Brain 2 (Local Gemma-12B) Auto-Wake Daemon Initializing")
    logger.info("=================================================================")

    engine_proc = None
    cf_proc = None
    last_registered_url = None

    # Step 1: Ensure engine is running
    if not is_local_engine_healthy():
        engine_proc = start_local_engine()
        # Wait up to 30 seconds for engine to boot
        for i in range(30):
            time.sleep(1)
            if is_local_engine_healthy():
                logger.info("Local engine is online and responding at http://127.0.0.1:8000/health")
                break
        else:
            logger.warning("Local engine did not respond within 30s. Will continue and attempt tunnel.")
    else:
        logger.info("Local engine is already running at http://127.0.0.1:8000/health")

    # Step 2: Ensure cloudflared binary is available
    cf_bin = ensure_cloudflared_installed()

    # Step 3: Launch Cloudflare Tunnel
    creationflags = 0
    if sys.platform == "win32":
        creationflags = subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0x08000000

    logger.info(f"Launching Cloudflare Quick Tunnel using {cf_bin}...")
    cf_cmd = [cf_bin, "tunnel", "--url", "http://127.0.0.1:8000", "--no-autoupdate"]

    cf_proc = subprocess.Popen(
        cf_cmd,
        cwd=ENGINE_DIR,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
        creationflags=creationflags,
    )

    tunnel_url = None
    tunnel_regex = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")

    # Read stderr where cloudflared prints URL
    start_wait = time.time()
    while time.time() - start_wait < 35:
        line = cf_proc.stderr.readline()
        if not line:
            if cf_proc.poll() is not None:
                logger.error("cloudflared process terminated unexpectedly.")
                break
            time.sleep(0.1)
            continue

        match = tunnel_regex.search(line)
        if match:
            tunnel_url = match.group(0).strip()
            logger.info(f"✨ Tunnel Established! Active public URL: {tunnel_url}")
            break

    if tunnel_url:
        last_registered_url = tunnel_url
        with open(INFO_FILE, "w", encoding="utf-8") as f:
            json.dump({
                "tunnel_url": tunnel_url,
                "local_url": "http://127.0.0.1:8000",
                "registered_at": time.strftime("%Y-%m-%d %H:%M:%S"),
            }, f, indent=2)

        register_tunnel_with_edge(tunnel_url)
    else:
        logger.error("Could not extract trycloudflare.com URL from cloudflared logs.")

    # Step 4: Keepalive & Health Watchdog
    logger.info("Entering daemon watchdog loop. Monitoring engine and tunnel health...")
    last_sync_at = time.time()
    while True:
        try:
            time.sleep(15)

            # Check local engine health
            if not is_local_engine_healthy():
                logger.warning("Local engine health check failed. Re-launching...")
                if engine_proc and engine_proc.poll() is None:
                    engine_proc.terminate()
                engine_proc = start_local_engine()

            # Check tunnel process
            if cf_proc and cf_proc.poll() is not None:
                logger.warning("cloudflared tunnel died. Re-launching tunnel...")
                cf_proc = subprocess.Popen(
                    cf_cmd,
                    cwd=ENGINE_DIR,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    bufsize=1,
                    creationflags=creationflags,
                )
                start_wait = time.time()
                while time.time() - start_wait < 35:
                    line = cf_proc.stderr.readline()
                    if not line:
                        time.sleep(0.1)
                        continue
                    m = tunnel_regex.search(line)
                    if m:
                        new_url = m.group(0).strip()
                        if new_url != last_registered_url:
                            tunnel_url = new_url
                            last_registered_url = new_url
                            logger.info(f"New tunnel URL detected: {tunnel_url}")
                            with open(INFO_FILE, "w", encoding="utf-8") as f:
                                json.dump({
                                    "tunnel_url": tunnel_url,
                                    "local_url": "http://127.0.0.1:8000",
                                    "registered_at": time.strftime("%Y-%m-%d %H:%M:%S"),
                                }, f, indent=2)
                            register_tunnel_with_edge(tunnel_url)
                            last_sync_at = time.time()
                        break

            # Periodic 30s heartbeat re-registration so Cloudflare Edge D1/KV never loses sync
            if tunnel_url and (time.time() - last_sync_at >= 30):
                register_tunnel_with_edge(tunnel_url)
                last_sync_at = time.time()

        except KeyboardInterrupt:
            logger.info("Shutdown requested. Cleaning up child processes...")
            if cf_proc and cf_proc.poll() is None:
                cf_proc.terminate()
            if engine_proc and engine_proc.poll() is None:
                engine_proc.terminate()
            break
        except Exception as e:
            logger.error(f"Watchdog error: {e}")
            time.sleep(5)


if __name__ == "__main__":
    run_wake_loop()

