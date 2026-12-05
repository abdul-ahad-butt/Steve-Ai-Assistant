import asyncio
import http.server
import sys
import threading
import unittest
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
ENGINE_DIR = ROOT_DIR / "engine"
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

from browser_agent import BrowserAgentManager, browser_agent, resolve_navigation_url  # noqa: E402
from app import (  # noqa: E402
    app,
    BrowserActRequest,
    BrowserNavigateRequest,
    api_browser_act,
    api_browser_close,
    api_browser_interactive_frame,
    api_browser_navigate,
    api_browser_state,
)


class _SampleHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        html = (
            "<!doctype html><html><head><title>Steve QA Harness</title></head>"
            "<body><h1 id='heading'>Hello Steve QA</h1>"
            "<form><input id='nameInput' name='q' placeholder='Enter query' />"
            "<button id='submitBtn' type='button' "
            "onclick=\"document.getElementById('out').innerText='OK:' + document.getElementById('nameInput').value\">Go</button>"
            "</form><div id='out'>idle</div>"
            "<a href='/docs'>Documentation</a></body></html>"
        ).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.wfile.write(html)

    def log_message(self, format, *args):
        return


class TestBrowserAgentAndRoutes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _SampleHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = f"http://127.0.0.1:{cls.port}"

    @classmethod
    def tearDownClass(cls):
        try:
            asyncio.run(browser_agent.close())
        except Exception:
            pass
        cls.server.shutdown()
        cls.server.server_close()

    def test_scheme_validation_rejects_non_http(self):
        mgr = BrowserAgentManager()
        res = asyncio.run(mgr.navigate("javascript:alert(1)"))
        self.assertFalse(res.get("success", True))
        self.assertIn("http", res.get("error", "").lower())

    def test_missing_action_validation(self):
        mgr = BrowserAgentManager()
        res = asyncio.run(mgr.act(""))
        self.assertFalse(res.get("success", True))
        self.assertIn("required", res.get("error", "").lower())

    def test_fastapi_browser_routes_registered_and_executable(self):
        route_paths = {getattr(r, "path", "") for r in app.routes}
        self.assertIn("/api/local/browser/navigate", route_paths)
        self.assertIn("/api/local/browser/act", route_paths)
        self.assertIn("/api/local/browser/state", route_paths)
        self.assertIn("/api/local/browser/close", route_paths)

        async def _run_e2e():
            try:
                state_data = await api_browser_state()
                self.assertIn("playwrightInstalled", state_data)
                self.assertIn("systemChromePath", state_data)

                nav_data = await api_browser_navigate(
                    BrowserNavigateRequest(
                        url=self.base_url,
                        waitUntil="domcontentloaded",
                        viewport={"width": 1280, "height": 800},
                    )
                )
                self.assertTrue(nav_data.get("success"), f"Navigate failed: {nav_data}")
                self.assertEqual(nav_data.get("title"), "Steve QA Harness")
                self.assertIn("Hello Steve QA", nav_data.get("domSummary", ""))

                # If real headless Chrome/Chromium started (not HTTP fallback), verify live DOM interaction + screenshot + console error capture
                if not nav_data.get("fallback"):
                    self.assertTrue(
                        str(nav_data.get("screenshotBase64", "")).startswith("data:image/jpeg;base64,"),
                        "Playwright mode must capture JPEG screenshot",
                    )

                    fill_data = await api_browser_act(
                        BrowserActRequest(action="fill", selector="#nameInput", value="AppSecScan")
                    )
                    self.assertTrue(fill_data.get("success"), f"Fill failed: {fill_data}")

                    click_data = await api_browser_act(
                        BrowserActRequest(action="click", selector="#submitBtn")
                    )
                    self.assertTrue(click_data.get("success"), f"Click failed: {click_data}")
                    self.assertIn("OK:AppSecScan", click_data.get("domSummary", ""))

                    eval_data = await api_browser_act(
                        BrowserActRequest(
                            action="eval_html",
                            html="<html><head><title>JS Err Page</title></head><body><script>console.error('synthetic-err')</script>OK</body></html>",
                        )
                    )
                    self.assertTrue(eval_data.get("success"), f"eval_html failed: {eval_data}")
                    self.assertTrue(
                        any("synthetic-err" in msg for msg in eval_data.get("consoleErrors", [])),
                        f"Expected console error detection, got: {eval_data.get('consoleErrors')}",
                    )

                close_data = await api_browser_close()
                self.assertTrue(close_data.get("success"))
            finally:
                await browser_agent.close()

        asyncio.run(_run_e2e())

    def test_interactive_browser_routes_and_url_resolution(self):
        route_paths = {getattr(r, "path", "") for r in app.routes}
        self.assertIn("/api/local/browser/interactive/start", route_paths)
        self.assertIn("/api/local/browser/interactive/navigate", route_paths)
        self.assertIn("/api/local/browser/interactive/input", route_paths)
        self.assertIn("/api/local/browser/interactive/frame", route_paths)

        self.assertEqual(resolve_navigation_url("example.com"), "https://example.com")
        self.assertEqual(resolve_navigation_url("https://steve-ai-assistant.pages.dev"), "https://steve-ai-assistant.pages.dev")
        self.assertIn("https://www.google.com/search?q=cloudflare+workers", resolve_navigation_url("cloudflare workers"))
        frame = asyncio.run(api_browser_interactive_frame())
        self.assertIn("viewport", frame)


if __name__ == "__main__":
    unittest.main()
