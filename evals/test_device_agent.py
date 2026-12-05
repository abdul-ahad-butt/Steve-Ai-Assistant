import asyncio
import shutil
import sys
import unittest
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
ENGINE_DIR = ROOT_DIR / "engine"
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

from device_agent import (  # noqa: E402
    _png_dimensions_from_bytes,
    build_android_apk_or_bundle,
    diagnose_and_repair_software,
    exec_linux_wsl,
    install_or_deploy_to_device,
    parse_adb_devices_output,
    parse_wsl_list_output,
    scan_connected_devices,
)
from app import (  # noqa: E402
    app,
    PackageApkRequest,
    WslExecRequest,
    api_devices_input,
    api_devices_package_apk,
    api_devices_scan,
    api_devices_screen,
    api_wsl_exec,
)


class TestDeviceAgentAndRoutes(unittest.TestCase):
    def test_parse_adb_devices_output(self):
        sample = (
            "List of devices attached\n"
            "emulator-5554          device product:sdk_gphone64 model:Pixel_8_Pro transport_id:1\n"
            "R5CT12345AB            unauthorized transport_id:2\n"
        )
        parsed = parse_adb_devices_output(sample)
        self.assertEqual(len(parsed), 2)
        self.assertEqual(parsed[0]["serial"], "emulator-5554")
        self.assertTrue(parsed[0]["authorized"])
        self.assertEqual(parsed[0]["model"], "Pixel 8 Pro")
        self.assertEqual(parsed[1]["serial"], "R5CT12345AB")
        self.assertFalse(parsed[1]["authorized"])
        self.assertTrue(parsed[1]["needsUsbDebuggingApproval"])

    def test_parse_wsl_list_output(self):
        sample = (
            "  NAME            STATE           VERSION\n"
            "* Ubuntu-22.04    Running         2\n"
            "  kali-linux      Stopped         2\n"
        )
        distros = parse_wsl_list_output(sample)
        self.assertEqual(len(distros), 2)
        self.assertEqual(distros[0]["name"], "Ubuntu-22.04")
        self.assertTrue(distros[0]["isDefault"])
        self.assertEqual(distros[1]["name"], "kali-linux")
        self.assertEqual(distros[1]["state"], "Stopped")

    def test_install_laptop_and_diagnose_temp_project(self):
        proj_slug = "test_device_agent_temp_proj"
        proj_dir = ROOT_DIR / "workspace" / proj_slug
        try:
            install_res = asyncio.run(
                install_or_deploy_to_device(
                    target="laptop",
                    project_name=proj_slug,
                    files={
                        "index.html": "<!doctype html><html><body><h1>Hi Device</h1></body></html>",
                        "package.json": '{"name": "test_device_agent_temp_proj", "version": "1.0.0"}',
                    },
                    launch=False,
                )
            )
            self.assertTrue(install_res.get("success"), msg=str(install_res))
            self.assertTrue((proj_dir / "index.html").is_file())

            diag_res = asyncio.run(
                diagnose_and_repair_software(
                    target_issue="check missing deps",
                    scope="project",
                    project_name=proj_slug,
                    auto_fix=False,
                )
            )
            self.assertTrue(diag_res.get("success"))
            findings = diag_res.get("findings") or []
            self.assertTrue(any(f.get("component") == "npm-deps" for f in findings), msg=str(findings))
        finally:
            if proj_dir.exists():
                shutil.rmtree(proj_dir, ignore_errors=True)

    def test_wsl_exec_blocks_destructive_command(self):
        blocked = asyncio.run(exec_linux_wsl(command="rm -rf /"))
        self.assertFalse(blocked.get("success", True))
        self.assertIn("blocked", blocked.get("error", "").lower())

    def test_scan_and_fastapi_routes_registered(self):
        route_paths = {getattr(r, "path", "") for r in app.routes}
        self.assertIn("/api/local/devices/scan", route_paths)
        self.assertIn("/api/local/devices/install", route_paths)
        self.assertIn("/api/local/devices/diagnose", route_paths)
        self.assertIn("/api/local/wsl-exec", route_paths)

        async def _verify():
            scan = await scan_connected_devices()
            self.assertTrue(scan.get("success"))
            self.assertIn("androidDevices", scan)
            self.assertIn("usbDrives", scan)
            self.assertIn("wslDistros", scan)
            self.assertIn("host", scan)

            route_scan = await api_devices_scan()
            self.assertTrue(route_scan.get("success"))

            route_wsl = await api_wsl_exec(WslExecRequest(command="echo steve_wsl_ok"))
            self.assertTrue(route_wsl.get("success"), msg=str(route_wsl))
            self.assertIn("steve_wsl_ok", route_wsl.get("stdout", ""))

        asyncio.run(_verify())

    def test_android_apk_packager_api_levels_and_route(self):
        route_paths = {getattr(r, "path", "") for r in app.routes}
        self.assertIn("/api/local/devices/package-apk", route_paths)

        proj_slug = "test_apk_bundle_proj"
        proj_dir = ROOT_DIR / "workspace" / proj_slug
        zip_file = ROOT_DIR / "workspace" / f"{proj_slug}-android-api35.zip"
        try:
            res = asyncio.run(
                api_devices_package_apk(
                    PackageApkRequest(
                        project_name=proj_slug,
                        files={"index.html": "<!doctype html><html><body>APK Test</body></html>"},
                        min_sdk=31,
                        target_sdk=35,
                        install_on_device=False,
                    )
                )
            )
            self.assertTrue(res.get("success"), msg=str(res))
            self.assertEqual(res.get("minSdk"), 31)
            self.assertEqual(res.get("targetSdk"), 35)
            manifest_file = proj_dir / "android" / "AndroidManifest.xml"
            gradle_file = proj_dir / "android" / "build.gradle"
            self.assertTrue(manifest_file.is_file())
            self.assertTrue(gradle_file.is_file())
            self.assertIn('targetSdkVersion="35"', manifest_file.read_text(encoding="utf-8"))
            self.assertIn("minSdkVersion 31", gradle_file.read_text(encoding="utf-8"))
            self.assertTrue(zip_file.is_file())
        finally:
            if proj_dir.exists():
                shutil.rmtree(proj_dir, ignore_errors=True)
            if zip_file.exists():
                zip_file.unlink(missing_ok=True)

    def test_wake_gemma_brain2_heartbeat_configuration(self):
        wake_src = (ENGINE_DIR / "wake_gemma_brain2.py").read_text(encoding="utf-8")
        self.assertIn("workers.dev", wake_src)
        self.assertIn("/api/system/register-brain", wake_src)
        self.assertIn('"brainId": "brain2_gemma"', wake_src)
        self.assertIn("HEARTBEAT_INTERVAL_SECONDS = 45", wake_src)

    def test_android_screen_mirror_routes_and_png_header_parser(self):
        import struct
        route_paths = {getattr(r, "path", "") for r in app.routes}
        self.assertIn("/api/local/devices/screen", route_paths)
        self.assertIn("/api/local/devices/input", route_paths)

        fake_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" + struct.pack(">II", 1080, 2340)
        self.assertEqual(_png_dimensions_from_bytes(fake_png), (1080, 2340))
        screen = asyncio.run(api_devices_screen())
        self.assertIn("success", screen)
        self.assertTrue(callable(api_devices_input))


if __name__ == "__main__":
    unittest.main()
