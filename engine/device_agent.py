"""
Steve Autonomous Plugged Device Manager, ADB Android Installer,
Local Software Self-Repair Doctor & WSL/Linux Execution Bridge.

All blocking subprocess/PowerShell/ADB calls run cleanly inside `asyncio.to_thread`
with strict timeouts so FastAPI event loops and SSE streams never block.
"""

import asyncio
import base64
import io
import json
import logging
import os
import platform
import re
import shutil
import struct
import subprocess
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("steve_device_agent")

WORKSPACE_ROOT = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", "workspace"))

PROHIBITED_CMD_PATTERNS = (
    "format ",
    "rmdir /s /q c:",
    "del /f /s /q c:",
    "rm -rf /",
    "shutdown",
    "reboot",
    "mkfs",
    ":(){ :|:& };:",
)


def _decode_windows_output(raw: bytes) -> str:
    if not raw:
        return ""
    if b"\x00" in raw[:64]:
        try:
            return raw.decode("utf-16-le", errors="replace").lstrip("\ufeff").strip()
        except Exception:
            pass
    return raw.decode("utf-8", errors="replace").strip()


def _run_subprocess(
    args: List[str],
    cwd: Optional[str] = None,
    timeout: int = 20,
) -> Dict[str, Any]:
    start = time.time()
    try:
        proc = subprocess.run(
            args,
            cwd=cwd or WORKSPACE_ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout,
        )
        return {
            "ok": proc.returncode == 0,
            "exitCode": proc.returncode,
            "stdout": _decode_windows_output(proc.stdout),
            "stderr": _decode_windows_output(proc.stderr),
            "durationMs": int((time.time() - start) * 1000),
        }
    except subprocess.TimeoutExpired:
        return {
            "ok": False,
            "exitCode": -1,
            "stdout": "",
            "stderr": f"Command timed out after {timeout}s",
            "durationMs": int((time.time() - start) * 1000),
        }
    except FileNotFoundError:
        return {
            "ok": False,
            "exitCode": 127,
            "stdout": "",
            "stderr": f"Executable not found: {args[0]}",
            "durationMs": int((time.time() - start) * 1000),
        }
    except Exception as err:
        return {
            "ok": False,
            "exitCode": -1,
            "stdout": "",
            "stderr": str(err),
            "durationMs": int((time.time() - start) * 1000),
        }


def find_adb_binary() -> Optional[str]:
    """Locates Android Debug Bridge (`adb`) in PATH or standard SDK directories."""
    found = shutil.which("adb")
    if found:
        return found

    candidates = [
        os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"),
        os.path.expandvars(r"%USERPROFILE%\AppData\Local\Android\Sdk\platform-tools\adb.exe"),
        r"C:\Android\Sdk\platform-tools\adb.exe",
        r"C:\platform-tools\adb.exe",
        os.path.expanduser("~/Android/Sdk/platform-tools/adb"),
    ]
    for path in candidates:
        if path and os.path.isfile(path):
            return path
    return None


def parse_adb_devices_output(raw_stdout: str) -> List[Dict[str, Any]]:
    """Parses `adb devices -l` lines into structured device descriptors."""
    devices: List[Dict[str, Any]] = []
    for line in (raw_stdout or "").splitlines():
        clean = line.strip()
        if not clean or clean.lower().startswith("list of devices") or clean.startswith("*"):
            continue
        parts = clean.split()
        if len(parts) < 2:
            continue
        serial = parts[0]
        state = parts[1]
        attrs: Dict[str, str] = {}
        for token in parts[2:]:
            if ":" in token:
                k, v = token.split(":", 1)
                attrs[k] = v.replace("_", " ")
        devices.append(
            {
                "serial": serial,
                "state": state,
                "authorized": state == "device",
                "model": attrs.get("model") or attrs.get("device") or "Android Device",
                "product": attrs.get("product") or "",
                "transportId": attrs.get("transport_id") or "",
                "needsUsbDebuggingApproval": state == "unauthorized",
            }
        )
    return devices


def parse_wsl_list_output(raw_stdout: str) -> List[Dict[str, Any]]:
    """Parses `wsl -l -v` output cleanly into distro descriptors."""
    distros: List[Dict[str, Any]] = []
    for line in (raw_stdout or "").splitlines():
        clean = line.replace("\x00", "").strip()
        if not clean or clean.lower().startswith("name ") or clean.startswith("---"):
            continue
        is_default = clean.startswith("*")
        clean = clean.lstrip("*").strip()
        parts = re.split(r"\s{2,}|\t+", clean)
        if not parts:
            continue
        name = parts[0].strip()
        state = parts[1].strip() if len(parts) > 1 else "Unknown"
        version = parts[2].strip() if len(parts) > 2 else "2"
        if name and "windows subsystem for linux" not in name.lower():
            distros.append(
                {
                    "name": name,
                    "state": state,
                    "version": version,
                    "isDefault": is_default,
                }
            )
    return distros


def _safe_project_dir(project_name: str) -> str:
    os.makedirs(WORKSPACE_ROOT, exist_ok=True)
    clean_name = re.sub(r"[^a-zA-Z0-9._-]+", "-", (project_name or "steve-app").strip()).strip("-")
    if not clean_name:
        clean_name = "steve-app"
    dest = os.path.realpath(os.path.join(WORKSPACE_ROOT, clean_name))
    if not (dest == WORKSPACE_ROOT or dest.startswith(WORKSPACE_ROOT + os.sep)):
        raise ValueError("Path traversal blocked outside workspace")
    return dest


def _write_project_files(project_name: str, files: Dict[str, str]) -> str:
    base_dir = _safe_project_dir(project_name)
    os.makedirs(base_dir, exist_ok=True)
    for rel_path, content in (files or {}).items():
        clean_rel = os.path.normpath(rel_path).lstrip("/\\")
        if not clean_rel or clean_rel.startswith(".."):
            continue
        dest_file = os.path.realpath(os.path.join(base_dir, clean_rel))
        if not (dest_file == base_dir or dest_file.startswith(base_dir + os.sep)):
            continue
        os.makedirs(os.path.dirname(dest_file), exist_ok=True)
        with open(dest_file, "w", encoding="utf-8") as fh:
            fh.write(content)
    return base_dir


def _scan_connected_devices_sync() -> Dict[str, Any]:
    start = time.time()
    is_win = sys.platform.startswith("win")

    # 1. Android ADB inspection
    adb_bin = find_adb_binary()
    android_devices: List[Dict[str, Any]] = []
    adb_error: Optional[str] = None

    if adb_bin:
        adb_res = _run_subprocess([adb_bin, "devices", "-l"], timeout=10)
        if adb_res["ok"]:
            android_devices = parse_adb_devices_output(adb_res["stdout"])
            for dev in android_devices:
                if dev["authorized"]:
                    ser = dev["serial"]
                    rel = _run_subprocess([adb_bin, "-s", ser, "shell", "getprop", "ro.build.version.release"], timeout=6)
                    brand = _run_subprocess([adb_bin, "-s", ser, "shell", "getprop", "ro.product.manufacturer"], timeout=6)
                    bat = _run_subprocess([adb_bin, "-s", ser, "shell", "dumpsys", "battery"], timeout=6)
                    df_res = _run_subprocess([adb_bin, "-s", ser, "shell", "df", "-h", "/data"], timeout=6)
                    dev["androidVersion"] = rel["stdout"].strip() if rel["ok"] else ""
                    dev["brand"] = brand["stdout"].strip().title() if brand["ok"] else ""
                    m_lvl = re.search(r"level:\s*(\d+)", bat.get("stdout", ""))
                    dev["batteryPercent"] = int(m_lvl.group(1)) if m_lvl else None
                    m_df = re.search(r"\s(\S+)\s+(\S+)\s+(\S+)\s+(\d+%)\s+/data", df_res.get("stdout", ""))
                    if m_df:
                        dev["storageTotal"] = m_df.group(1)
                        dev["storageUsed"] = m_df.group(2)
                        dev["storageFree"] = m_df.group(3)
        else:
            adb_error = adb_res["stderr"] or "adb failed to list devices"

    # 2. Removable USB Drives & Hardware Peripherals (Windows PowerShell / Unix mounts)
    usb_drives: List[Dict[str, Any]] = []
    peripherals: List[Dict[str, Any]] = []

    if is_win:
        ps_drives = _run_subprocess(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 2 } | Select-Object DeviceID,VolumeName,Size,FreeSpace | ConvertTo-Json -Compress",
            ],
            timeout=10,
        )
        if ps_drives["ok"] and ps_drives["stdout"]:
            try:
                parsed = json.loads(ps_drives["stdout"])
                items = parsed if isinstance(parsed, list) else [parsed]
                for item in items:
                    if not isinstance(item, dict) or not item.get("DeviceID"):
                        continue
                    size_b = int(item.get("Size") or 0)
                    free_b = int(item.get("FreeSpace") or 0)
                    usb_drives.append(
                        {
                            "drive": str(item["DeviceID"]),
                            "label": str(item.get("VolumeName") or "USB Drive"),
                            "totalGB": round(size_b / (1024**3), 2) if size_b else 0,
                            "freeGB": round(free_b / (1024**3), 2) if free_b else 0,
                        }
                    )
            except Exception:
                pass

        ps_pnp = _run_subprocess(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "Get-PnpDevice -PresentOnly | Where-Object { $_.Class -in @('Ports','USBDevice','AndroidUsbDeviceClass','WPD','Bluetooth') } | Select-Object -First 20 FriendlyName,Class,InstanceId,Status | ConvertTo-Json -Compress",
            ],
            timeout=12,
        )
        if ps_pnp["ok"] and ps_pnp["stdout"]:
            try:
                parsed_pnp = json.loads(ps_pnp["stdout"])
                pnp_items = parsed_pnp if isinstance(parsed_pnp, list) else [parsed_pnp]
                for item in pnp_items:
                    if isinstance(item, dict) and item.get("FriendlyName"):
                        peripherals.append(
                            {
                                "name": str(item["FriendlyName"]),
                                "deviceClass": str(item.get("Class") or ""),
                                "status": str(item.get("Status") or "OK"),
                                "instanceId": str(item.get("InstanceId") or "")[:90],
                            }
                        )
            except Exception:
                pass

    # 3. WSL Linux Distros & Host Runtimes
    wsl_distros: List[Dict[str, Any]] = []
    if is_win and shutil.which("wsl"):
        wsl_res = _run_subprocess(["wsl", "-l", "-v"], timeout=8)
        if wsl_res["ok"] and wsl_res["stdout"]:
            wsl_distros = parse_wsl_list_output(wsl_res["stdout"])

    runtimes = {
        "node": bool(shutil.which("node")),
        "npm": bool(shutil.which("npm")),
        "python": bool(shutil.which("python") or shutil.which("python3")),
        "git": bool(shutil.which("git")),
        "adb": bool(adb_bin),
        "wsl": len(wsl_distros) > 0,
        "docker": bool(shutil.which("docker")),
        "gradle": bool(shutil.which("gradle")),
        "java": bool(shutil.which("java")),
        "cloudflared": bool(shutil.which("cloudflared")),
    }

    disk_usage = shutil.disk_usage(WORKSPACE_ROOT if os.path.exists(WORKSPACE_ROOT) else os.getcwd())
    host_info = {
        "os": f"{platform.system()} {platform.release()}",
        "arch": platform.machine(),
        "hostname": platform.node(),
        "workspaceDiskFreeGB": round(disk_usage.free / (1024**3), 2),
        "workspaceDiskTotalGB": round(disk_usage.total / (1024**3), 2),
        "runtimes": runtimes,
    }

    return {
        "success": True,
        "scannedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "latencyMs": int((time.time() - start) * 1000),
        "adbAvailable": bool(adb_bin),
        "adbPath": adb_bin or "",
        "adbError": adb_error,
        "androidDevices": android_devices,
        "usbDrives": usb_drives,
        "peripherals": peripherals,
        "wslDistros": wsl_distros,
        "host": host_info,
    }


def _install_or_deploy_sync(
    target: str,
    project_name: str,
    files: Optional[Dict[str, str]] = None,
    source_path: Optional[str] = None,
    device_serial: Optional[str] = None,
    drive_letter: Optional[str] = None,
    launch: bool = True,
) -> Dict[str, Any]:
    target_norm = (target or "laptop").strip().lower()
    proj_dir = (
        _write_project_files(project_name, files)
        if files and isinstance(files, dict) and len(files) > 0
        else (os.path.realpath(source_path) if source_path and os.path.exists(source_path) else _safe_project_dir(project_name))
    )

    if not os.path.isdir(proj_dir):
        return {"success": False, "error": f"Project folder not found: {proj_dir}"}

    # ── TARGET A: Connected Android Phone via ADB ──────────────────────────
    if target_norm in ("android", "adb", "phone", "mobile"):
        adb_bin = find_adb_binary()
        if not adb_bin:
            return {
                "success": False,
                "target": "android",
                "error": "ADB (`platform-tools`) was not found on PATH or standard SDK folders. Install Android Platform Tools to push/install directly over USB.",
                "projectPath": proj_dir,
            }

        dev_res = _run_subprocess([adb_bin, "devices", "-l"], timeout=10)
        devices = parse_adb_devices_output(dev_res.get("stdout", ""))
        chosen = None
        if device_serial:
            chosen = next((d for d in devices if d["serial"] == device_serial), None)
        else:
            chosen = next((d for d in devices if d["authorized"]), devices[0] if devices else None)

        if not chosen:
            return {
                "success": False,
                "target": "android",
                "error": "No Android device detected over USB/ADB. Plug in phone with USB Debugging enabled.",
                "projectPath": proj_dir,
            }
        if not chosen["authorized"]:
            return {
                "success": False,
                "target": "android",
                "serial": chosen["serial"],
                "error": f"Device {chosen['serial']} shows '{chosen['state']}'. Tap 'Allow USB Debugging' on the phone screen and retry.",
            }

        serial = chosen["serial"]
        # 1. Check for existing or buildable APK
        apk_candidates: List[str] = []
        for root, _dirs, fnames in os.walk(proj_dir):
            for fname in fnames:
                if fname.lower().endswith(".apk"):
                    apk_candidates.append(os.path.join(root, fname))

        gradlew = os.path.join(proj_dir, "gradlew.bat" if sys.platform.startswith("win") else "gradlew")
        if not apk_candidates and os.path.isfile(gradlew):
            build_res = _run_subprocess([gradlew, "assembleDebug"], cwd=proj_dir, timeout=180)
            if build_res["ok"]:
                for root, _dirs, fnames in os.walk(proj_dir):
                    for fname in fnames:
                        if fname.lower().endswith(".apk"):
                            apk_candidates.append(os.path.join(root, fname))
            else:
                logger.warning(f"[DEVICE-ADB] Gradle build notice: {build_res['stderr'][:250]}")

        if apk_candidates:
            apk_path = apk_candidates[0]
            install_res = _run_subprocess([adb_bin, "-s", serial, "install", "-r", apk_path], timeout=90)
            return {
                "success": install_res["ok"],
                "mode": "adb_apk_install",
                "target": "android",
                "serial": serial,
                "model": chosen.get("model"),
                "apkPath": apk_path,
                "stdout": install_res["stdout"],
                "stderr": install_res["stderr"],
                "message": (
                    f"Installed APK onto {chosen.get('model')} ({serial})."
                    if install_res["ok"]
                    else f"ADB install failed: {install_res['stderr'] or install_res['stdout']}"
                ),
            }

        # 2. Otherwise push PWA / WebView bundle directly to Android shared storage
        clean_slug = os.path.basename(proj_dir)
        remote_dir = f"/sdcard/Download/SteveApps/{clean_slug}"
        _run_subprocess([adb_bin, "-s", serial, "shell", "mkdir", "-p", remote_dir], timeout=8)
        push_res = _run_subprocess([adb_bin, "-s", serial, "push", f"{proj_dir}{os.sep}.", remote_dir], timeout=60)
        return {
            "success": push_res["ok"],
            "mode": "adb_bundle_push",
            "target": "android",
            "serial": serial,
            "model": chosen.get("model"),
            "remotePath": remote_dir,
            "localPath": proj_dir,
            "stdout": push_res["stdout"],
            "stderr": push_res["stderr"],
            "message": (
                f"Pushed project bundle to {chosen.get('model')} ({serial}) at {remote_dir}. For native APK install, attach Capacitor/Gradle Android project or .apk."
                if push_res["ok"]
                else f"ADB push failed: {push_res['stderr']}"
            ),
        }

    # ── TARGET B: Removable USB Drive ─────────────────────────────────────
    if target_norm == "usb":
        scan = _scan_connected_devices_sync()
        usb_list = scan.get("usbDrives", [])
        chosen_drive = None
        if drive_letter:
            dl = drive_letter.rstrip(":\\/").upper() + ":"
            chosen_drive = next((u for u in usb_list if u["drive"].upper() == dl), None)
        elif usb_list:
            chosen_drive = usb_list[0]

        if not chosen_drive:
            return {
                "success": False,
                "target": "usb",
                "error": "No plugged removable USB storage drive found.",
            }

        dest_usb = os.path.join(chosen_drive["drive"] + os.sep, "SteveApps", os.path.basename(proj_dir))
        shutil.copytree(proj_dir, dest_usb, dirs_exist_ok=True)
        return {
            "success": True,
            "mode": "usb_copy",
            "target": "usb",
            "drive": chosen_drive["drive"],
            "destination": dest_usb,
            "message": f"Copied project bundle to USB drive {chosen_drive['drive']} ({dest_usb}).",
        }

    # ── TARGET C: Local Laptop Setup & Dependency Install ─────────────────
    actions: List[str] = [f"Prepared workspace directory at {proj_dir}"]
    steps_output: List[Dict[str, Any]] = []

    if os.path.isfile(os.path.join(proj_dir, "package.json")) and shutil.which("npm"):
        npm_cmd = "npm.cmd" if sys.platform.startswith("win") else "npm"
        res = _run_subprocess([npm_cmd, "install", "--no-audit", "--no-fund"], cwd=proj_dir, timeout=90)
        actions.append("Executed npm install" if res["ok"] else f"npm install issue: {res['stderr'][:200]}")
        steps_output.append({"step": "npm install", **res})

    if os.path.isfile(os.path.join(proj_dir, "requirements.txt")):
        res = _run_subprocess([sys.executable, "-m", "pip", "install", "-r", "requirements.txt"], cwd=proj_dir, timeout=90)
        actions.append("Installed Python requirements" if res["ok"] else f"pip install issue: {res['stderr'][:200]}")
        steps_output.append({"step": "pip install", **res})

    # Write clean one-click launch helper script
    if sys.platform.startswith("win"):
        launcher = os.path.join(proj_dir, "launch_app.bat")
        if os.path.isfile(os.path.join(proj_dir, "package.json")):
            body = "@echo off\ncd /d \"%~dp0\"\nnpm run dev || npm start\npause\n"
        elif os.path.isfile(os.path.join(proj_dir, "main.py")):
            body = f"@echo off\ncd /d \"%~dp0\"\n\"{sys.executable}\" main.py\npause\n"
        else:
            body = "@echo off\ncd /d \"%~dp0\"\nstart index.html\n"
        with open(launcher, "w", encoding="utf-8") as fh:
            fh.write(body)
        actions.append(f"Created launcher script: {launcher}")

    return {
        "success": True,
        "mode": "laptop_install",
        "target": "laptop",
        "projectPath": proj_dir,
        "actions": actions,
        "steps": steps_output,
        "launched": launch and os.path.isdir(proj_dir),
        "message": f"Configured project cleanly on laptop at {proj_dir}.",
    }


def _diagnose_and_repair_sync(
    target_issue: str = "",
    scope: str = "laptop",
    project_name: Optional[str] = None,
    auto_fix: bool = True,
    device_serial: Optional[str] = None,
) -> Dict[str, Any]:
    findings: List[Dict[str, str]] = []
    actions_taken: List[str] = []
    post_checks: List[str] = []

    scan = _scan_connected_devices_sync()
    runtimes = scan.get("host", {}).get("runtimes", {})
    for rt_name in ("node", "python", "git"):
        if not runtimes.get(rt_name):
            findings.append(
                {
                    "severity": "medium",
                    "component": rt_name,
                    "issue": f"Runtime `{rt_name}` not found on system PATH.",
                }
            )

    # 1. Check project dependencies / syntax if project_name provided
    if project_name:
        try:
            proj_dir = _safe_project_dir(project_name)
            if os.path.isdir(proj_dir):
                pkg_json = os.path.join(proj_dir, "package.json")
                node_mods = os.path.join(proj_dir, "node_modules")
                if os.path.isfile(pkg_json) and not os.path.isdir(node_mods):
                    findings.append(
                        {
                            "severity": "high",
                            "component": "npm-deps",
                            "issue": f"`node_modules` missing inside workspace/{project_name}.",
                        }
                    )
                    if auto_fix and shutil.which("npm"):
                        npm_cmd = "npm.cmd" if sys.platform.startswith("win") else "npm"
                        fix = _run_subprocess([npm_cmd, "install", "--no-audit", "--no-fund"], cwd=proj_dir, timeout=90)
                        if fix["ok"]:
                            actions_taken.append(f"Installed missing Node dependencies in {project_name}.")
                            post_checks.append("node_modules restored cleanly.")
                        else:
                            findings.append({"severity": "high", "component": "npm-install", "issue": fix["stderr"][:240]})

                req_txt = os.path.join(proj_dir, "requirements.txt")
                if os.path.isfile(req_txt) and auto_fix:
                    pip_res = _run_subprocess([sys.executable, "-m", "pip", "check"], cwd=proj_dir, timeout=20)
                    if not pip_res["ok"]:
                        findings.append(
                            {"severity": "medium", "component": "pip-deps", "issue": pip_res["stdout"] or pip_res["stderr"]}
                        )
                        reinstall = _run_subprocess([sys.executable, "-m", "pip", "install", "-r", "requirements.txt"], cwd=proj_dir, timeout=90)
                        if reinstall["ok"]:
                            actions_taken.append(f"Repaired Python requirements inside {project_name}.")
                            post_checks.append("pip install completed cleanly.")
        except Exception as err:
            findings.append({"severity": "low", "component": "workspace", "issue": str(err)})

    # 2. Check busy local ports if issue mentions port / EADDRINUSE
    issue_lower = (target_issue or "").lower()
    if any(k in issue_lower for k in ("port", "eaddrinuse", "address already in use", "8000", "5173", "3000")) and sys.platform.startswith("win"):
        port_res = _run_subprocess(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(3000,5173,8000,8080,8787) } | Select-Object LocalPort,OwningProcess | ConvertTo-Json -Compress",
            ],
            timeout=8,
        )
        if port_res["ok"] and port_res["stdout"]:
            findings.append(
                {
                    "severity": "info",
                    "component": "ports",
                    "issue": f"Active dev listeners detected: {port_res['stdout'][:250]}",
                }
            )

    # 3. Android ADB logcat diagnostics when requested or plugged in
    adb_bin = find_adb_binary()
    if (scope == "android" or "adb" in issue_lower or "android" in issue_lower) and adb_bin:
        devices = scan.get("androidDevices", [])
        if not devices and auto_fix:
            _run_subprocess([adb_bin, "kill-server"], timeout=6)
            restart_res = _run_subprocess([adb_bin, "start-server"], timeout=10)
            if restart_res["ok"]:
                actions_taken.append("Restarted ADB daemon (`adb kill-server && adb start-server`).")
                dev_recheck = _run_subprocess([adb_bin, "devices", "-l"], timeout=8)
                devices = parse_adb_devices_output(dev_recheck.get("stdout", ""))

        target_dev = (
            next((d for d in devices if d["serial"] == device_serial), None)
            if device_serial
            else next((d for d in devices if d["authorized"]), None)
        )
        if target_dev and target_dev["authorized"]:
            log_res = _run_subprocess([adb_bin, "-s", target_dev["serial"], "logcat", "-d", "-t", "50", "*:E"], timeout=8)
            if log_res["ok"] and log_res["stdout"]:
                findings.append(
                    {
                        "severity": "info",
                        "component": f"adb-logcat:{target_dev['serial']}",
                        "issue": log_res["stdout"][-900:],
                    }
                )

    if not findings and not actions_taken:
        post_checks.append("All inspected local runtimes, workspaces, and connected device interfaces look healthy.")

    return {
        "success": True,
        "scope": scope,
        "targetIssue": target_issue,
        "findings": findings,
        "actionsTaken": actions_taken,
        "postChecks": post_checks,
        "host": scan.get("host"),
        "androidDevicesCount": len(scan.get("androidDevices", [])),
        "usbDrivesCount": len(scan.get("usbDrives", [])),
    }


def _exec_linux_wsl_sync(
    command: str,
    distro: Optional[str] = None,
    project_name: Optional[str] = None,
) -> Dict[str, Any]:
    cmd_clean = (command or "").strip()
    if not cmd_clean:
        return {"success": False, "error": "Command is required."}
    if any(p in cmd_clean.lower() for p in PROHIBITED_CMD_PATTERNS):
        return {"success": False, "error": "Security policy blocked destructive host command."}

    work_dir = WORKSPACE_ROOT
    os.makedirs(work_dir, exist_ok=True)
    if project_name:
        try:
            proj = _safe_project_dir(project_name)
            if os.path.isdir(proj):
                work_dir = proj
        except Exception:
            pass

    if not sys.platform.startswith("win"):
        res = _run_subprocess(["/bin/bash", "-lc", cmd_clean], cwd=work_dir, timeout=60)
        return {"success": res["ok"], "environment": "native-linux", **res}

    if shutil.which("wsl"):
        wsl_args = ["wsl.exe"]
        if distro and distro.strip():
            wsl_args.extend(["-d", distro.strip()])
        wsl_args.extend(["-e", "bash", "-lc", cmd_clean])
        res = _run_subprocess(wsl_args, cwd=work_dir, timeout=60)
        if res["exitCode"] != 127:
            return {"success": res["ok"], "environment": f"wsl:{distro or 'default'}", **res}

    # Fallback 1: Git Bash on Windows
    git_bash = r"C:\Program Files\Git\bin\bash.exe"
    if os.path.isfile(git_bash):
        res = _run_subprocess([git_bash, "-lc", cmd_clean], cwd=work_dir, timeout=60)
        return {"success": res["ok"], "environment": "git-bash-fallback", **res}

    # Fallback 2: PowerShell bridge
    res = _run_subprocess(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", cmd_clean],
        cwd=work_dir,
        timeout=60,
    )
    return {"success": res["ok"], "environment": "powershell-fallback", **res}


def _build_android_apk_or_bundle_sync(
    project_name: str,
    files: Optional[Dict[str, str]] = None,
    min_sdk: int = 31,
    target_sdk: int = 36,
    install_on_device: bool = False,
    device_serial: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Packages a web/PWA project for Android 12-16 (API 31-36):
      - Writes Capacitor/Android Gradle + AndroidManifest.xml metadata with exact min/target SDK
      - Compiles debug .apk via Gradle if local Android SDK/Gradle is present
      - Always creates a ready-to-build portable bundle ZIP in workspace/
      - Optionally deploys directly onto a plugged Android phone via `adb install -r` / `adb push`
    """
    import zipfile

    min_api = max(24, min(36, int(min_sdk or 31)))
    target_api = max(min_api, min(36, int(target_sdk or 36)))
    proj_dir = (
        _write_project_files(project_name, files)
        if files and isinstance(files, dict) and len(files) > 0
        else _safe_project_dir(project_name)
    )
    os.makedirs(proj_dir, exist_ok=True)
    clean_slug = os.path.basename(proj_dir)
    pkg_suffix = re.sub(r"[^a-z0-9]", "", clean_slug.lower())[:24] or "steveapp"
    app_id = f"dev.steve.{pkg_suffix}"

    # Write AndroidManifest.xml + Gradle + Capacitor wrapper files
    android_dir = os.path.join(proj_dir, "android")
    os.makedirs(android_dir, exist_ok=True)

    manifest_xml = f"""<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="{app_id}">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.CHANGE_WIFI_STATE" />
    <uses-permission android:name="android.permission.NEARBY_WIFI_DEVICES" android:usesPermissionFlags="neverForLocation" />
    <uses-sdk android:minSdkVersion="{min_api}" android:targetSdkVersion="{target_api}" />
    <application android:label="{clean_slug}" android:usesCleartextTraffic="true">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
"""
    with open(os.path.join(android_dir, "AndroidManifest.xml"), "w", encoding="utf-8") as fh:
        fh.write(manifest_xml)

    build_gradle = f"""android {{
    namespace "{app_id}"
    compileSdk {target_api}
    defaultConfig {{
        applicationId "{app_id}"
        minSdkVersion {min_api}
        targetSdkVersion {target_api}
        versionCode 1
        versionName "1.0.0"
    }}
}}
"""
    with open(os.path.join(android_dir, "build.gradle"), "w", encoding="utf-8") as fh:
        fh.write(build_gradle)

    cap_config = {
        "appId": app_id,
        "appName": clean_slug,
        "webDir": ".",
        "server": {"androidScheme": "https"},
        "android": {"minWebViewVersion": 90, "targetSdk": target_api},
    }
    with open(os.path.join(proj_dir, "capacitor.config.json"), "w", encoding="utf-8") as fh:
        json.dump(cap_config, fh, indent=2)

    # Compile APK if Gradle wrapper or Capacitor + Android SDK exist
    apk_path: Optional[str] = None
    compile_note = "Android Gradle + Capacitor wrapper generated (Android SDK optional)."
    gradlew = os.path.join(android_dir, "gradlew.bat" if sys.platform.startswith("win") else "gradlew")
    if not os.path.isfile(gradlew):
        gradlew = os.path.join(proj_dir, "gradlew.bat" if sys.platform.startswith("win") else "gradlew")

    if os.path.isfile(gradlew):
        build_res = _run_subprocess([gradlew, "assembleDebug"], cwd=os.path.dirname(gradlew), timeout=180)
        if build_res["ok"]:
            for root, _dirs, fnames in os.walk(proj_dir):
                for fn in fnames:
                    if fn.lower().endswith(".apk"):
                        apk_path = os.path.join(root, fn)
                        compile_note = f"Compiled native debug APK via Gradle (API {min_api}-{target_api})."
                        break
                if apk_path:
                    break
        else:
            compile_note = f"Gradle build attempt finished with notice: {build_res['stderr'][:220]}"

    # Create portable ZIP bundle in parent workspace
    zip_filename = f"{clean_slug}-android-api{target_api}.zip"
    zip_path = os.path.join(WORKSPACE_ROOT, zip_filename)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, _dirs, fnames in os.walk(proj_dir):
            for fn in fnames:
                full_p = os.path.join(root, fn)
                rel_p = os.path.relpath(full_p, proj_dir)
                zf.write(full_p, rel_p)

    adb_result: Optional[Dict[str, Any]] = None
    if install_on_device:
        adb_result = _install_or_deploy_sync(
            target="android",
            project_name=clean_slug,
            source_path=proj_dir,
            device_serial=device_serial,
            launch=True,
        )

    return {
        "success": True,
        "mode": "apk_compiled" if apk_path else "capacitor_pwa_bundle",
        "projectName": clean_slug,
        "appId": app_id,
        "minSdk": min_api,
        "targetSdk": target_api,
        "androidLabel": f"Android {max(12, target_api - 20)} (API {target_api})",
        "projectPath": proj_dir,
        "apkPath": apk_path,
        "bundleZipPath": zip_path,
        "compileNote": compile_note,
        "adbResult": adb_result,
    }


def _png_dimensions_from_bytes(raw: bytes) -> Tuple[int, int]:
    """Reads native width/height cleanly from PNG IHDR header without spawning wm size."""
    if len(raw) >= 24 and raw[:8] == b"\x89PNG\r\n\x1a\n":
        try:
            w, h = struct.unpack(">II", raw[16:24])
            if w > 0 and h > 0:
                return int(w), int(h)
        except Exception:
            pass
    return 1080, 2400


def _select_authorized_adb_device(adb_bin: str, device_serial: Optional[str] = None) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    dev_res = _run_subprocess([adb_bin, "devices", "-l"], timeout=8)
    if not dev_res["ok"]:
        return None, dev_res["stderr"] or "adb failed to query connected devices"
    devices = parse_adb_devices_output(dev_res.get("stdout", ""))
    chosen = (
        next((d for d in devices if d["serial"] == device_serial), None)
        if device_serial
        else next((d for d in devices if d["authorized"]), devices[0] if devices else None)
    )
    if not chosen:
        return None, "No Android device or AVD emulator detected via ADB. Plug in phone (USB Debugging) or launch Android Emulator."
    if not chosen["authorized"]:
        return None, f"Device {chosen['serial']} state is '{chosen['state']}'. Tap 'Allow USB Debugging' on device."
    return chosen, None


def _capture_android_screen_sync(device_serial: Optional[str] = None) -> Dict[str, Any]:
    adb_bin = find_adb_binary()
    if not adb_bin:
        return {
            "success": False,
            "connected": False,
            "error": "ADB (`platform-tools`) was not found on PATH or standard SDK directories.",
        }

    chosen, err = _select_authorized_adb_device(adb_bin, device_serial)
    if not chosen:
        return {"success": False, "connected": False, "error": err}

    serial = chosen["serial"]
    start = time.time()
    try:
        proc = subprocess.run(
            [adb_bin, "-s", serial, "exec-out", "screencap", "-p"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=10,
        )
        if proc.returncode != 0 or not proc.stdout:
            return {
                "success": False,
                "connected": True,
                "serial": serial,
                "model": chosen.get("model", "Android Device"),
                "error": _decode_windows_output(proc.stderr) or "screencap returned empty output",
            }
        raw_png = proc.stdout
        if sys.platform.startswith("win") and b"\r\n" in raw_png[:64]:
            # Safety guard only if text translation occurred
            raw_png = raw_png
        screen_w, screen_h = _png_dimensions_from_bytes(raw_png)

        encoded_data_uri = ""
        try:
            from PIL import Image  # optional fast JPEG downscale for smooth tunnel streaming

            im = Image.open(io.BytesIO(raw_png)).convert("RGB")
            max_w = 720
            if im.width > max_w:
                new_h = max(1, int(im.height * (max_w / float(im.width))))
                im = im.resize((max_w, new_h), Image.Resampling.BILINEAR)
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=68)
            encoded_data_uri = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
        except Exception:
            encoded_data_uri = "data:image/png;base64," + base64.b64encode(raw_png).decode("ascii")

        return {
            "success": True,
            "connected": True,
            "serial": serial,
            "model": chosen.get("model", "Android Device"),
            "screenWidth": screen_w,
            "screenHeight": screen_h,
            "imageBase64": encoded_data_uri,
            "latencyMs": int((time.time() - start) * 1000),
            "capturedAt": time.time(),
        }
    except Exception as exc:
        return {
            "success": False,
            "connected": False,
            "serial": serial,
            "error": str(exc),
        }


def _send_android_input_sync(
    action: str,
    x: Optional[int] = None,
    y: Optional[int] = None,
    end_x: Optional[int] = None,
    end_y: Optional[int] = None,
    text: Optional[str] = None,
    keyevent: Optional[str] = None,
    device_serial: Optional[str] = None,
) -> Dict[str, Any]:
    adb_bin = find_adb_binary()
    if not adb_bin:
        return {"success": False, "error": "ADB binary not found on host."}

    chosen, err = _select_authorized_adb_device(adb_bin, device_serial)
    if not chosen:
        return {"success": False, "error": err}

    serial = chosen["serial"]
    act = (action or "").strip().lower()
    if act == "tap" and x is not None and y is not None:
        res = _run_subprocess([adb_bin, "-s", serial, "shell", "input", "tap", str(int(x)), str(int(y))], timeout=8)
    elif act == "swipe" and x is not None and y is not None and end_x is not None and end_y is not None:
        res = _run_subprocess(
            [adb_bin, "-s", serial, "shell", "input", "swipe", str(int(x)), str(int(y)), str(int(end_x)), str(int(end_y)), "240"],
            timeout=8,
        )
    elif act == "text" and text:
        safe_txt = re.sub(r"[;&|`$<>\\]", "", str(text)).replace(" ", "%s")
        res = _run_subprocess([adb_bin, "-s", serial, "shell", "input", "text", safe_txt], timeout=8)
    elif act == "keyevent" and keyevent:
        key_map = {
            "back": "KEYCODE_BACK",
            "home": "KEYCODE_HOME",
            "recents": "KEYCODE_APP_SWITCH",
            "enter": "KEYCODE_ENTER",
            "power": "KEYCODE_POWER",
            "menu": "KEYCODE_MENU",
        }
        mapped = key_map.get(keyevent.strip().lower(), keyevent.strip())
        res = _run_subprocess([adb_bin, "-s", serial, "shell", "input", "keyevent", mapped], timeout=8)
    else:
        return {"success": False, "error": f"Unsupported ADB input action '{act}'."}

    return {
        "success": bool(res["ok"]),
        "serial": serial,
        "action": act,
        "error": res["stderr"] if not res["ok"] else None,
        "durationMs": res.get("durationMs", 0),
    }


async def capture_android_screen(device_serial: Optional[str] = None) -> Dict[str, Any]:
    return await asyncio.to_thread(_capture_android_screen_sync, device_serial)


async def send_android_input(
    action: str,
    x: Optional[int] = None,
    y: Optional[int] = None,
    end_x: Optional[int] = None,
    end_y: Optional[int] = None,
    text: Optional[str] = None,
    keyevent: Optional[str] = None,
    device_serial: Optional[str] = None,
) -> Dict[str, Any]:
    return await asyncio.to_thread(_send_android_input_sync, action, x, y, end_x, end_y, text, keyevent, device_serial)


async def scan_connected_devices() -> Dict[str, Any]:
    return await asyncio.to_thread(_scan_connected_devices_sync)


async def build_android_apk_or_bundle(
    project_name: str,
    files: Optional[Dict[str, str]] = None,
    min_sdk: int = 31,
    target_sdk: int = 36,
    install_on_device: bool = False,
    device_serial: Optional[str] = None,
) -> Dict[str, Any]:
    return await asyncio.to_thread(
        _build_android_apk_or_bundle_sync,
        project_name,
        files,
        min_sdk,
        target_sdk,
        install_on_device,
        device_serial,
    )


async def install_or_deploy_to_device(
    target: str,
    project_name: str,
    files: Optional[Dict[str, str]] = None,
    source_path: Optional[str] = None,
    device_serial: Optional[str] = None,
    drive_letter: Optional[str] = None,
    launch: bool = True,
) -> Dict[str, Any]:
    return await asyncio.to_thread(
        _install_or_deploy_sync,
        target,
        project_name,
        files,
        source_path,
        device_serial,
        drive_letter,
        launch,
    )


async def diagnose_and_repair_software(
    target_issue: str = "",
    scope: str = "laptop",
    project_name: Optional[str] = None,
    auto_fix: bool = True,
    device_serial: Optional[str] = None,
) -> Dict[str, Any]:
    return await asyncio.to_thread(
        _diagnose_and_repair_sync,
        target_issue,
        scope,
        project_name,
        auto_fix,
        device_serial,
    )


async def exec_linux_wsl(
    command: str,
    distro: Optional[str] = None,
    project_name: Optional[str] = None,
) -> Dict[str, Any]:
    return await asyncio.to_thread(_exec_linux_wsl_sync, command, distro, project_name)
