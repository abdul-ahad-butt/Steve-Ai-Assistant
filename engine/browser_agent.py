"""
Steve Autonomous Real-Time Chrome / Browser Controller
Runs async Playwright (Chromium / system Chrome) with persistent session state,
console/network telemetry, interactive element mapping, HTML verification,
and real-time JPEG screenshot streaming for UI Brain Vision & Live Browser Drawer.
"""

import asyncio
import base64
import html as html_mod
import importlib.util
import logging
import os
import re
import shutil
import time
import urllib.request
from typing import Any, Dict, List, Optional
from urllib.parse import quote_plus, urlparse

logger = logging.getLogger("steve_browser_agent")

INTERACTIVE_VIEWPORT_PRESETS: Dict[str, Dict[str, int]] = {
    "desktop": {"width": 1280, "height": 800},
    "web": {"width": 1280, "height": 800},
    "android": {"width": 412, "height": 915},
    "iphone": {"width": 390, "height": 844},
    "tablet": {"width": 820, "height": 1180},
}


def resolve_navigation_url(raw_input: str) -> str:
    """Normalizes URLs or converts plain search queries into Google Search URLs."""
    text = (raw_input or "").strip()
    if not text:
        return "https://www.google.com"
    parsed = urlparse(text)
    if parsed.scheme in ("http", "https"):
        return text
    if " " not in text and "." in text and not text.startswith("."):
        scheme = "http" if text.startswith(("localhost", "127.0.0.1")) else "https"
        return f"{scheme}://{text}"
    return f"https://www.google.com/search?q={quote_plus(text)}"

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def find_system_chrome_executable() -> Optional[str]:
    """Discovers installed Google Chrome / Edge / Chromium binary paths on host OS."""
    for name in ("chrome", "google-chrome", "chromium", "chromium-browser", "msedge"):
        found = shutil.which(name)
        if found:
            return found

    win_candidates = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"),
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ]
    for path in win_candidates:
        if path and os.path.isfile(path):
            return path
    return None


def _is_playwright_installed() -> bool:
    return importlib.util.find_spec("playwright") is not None


class BrowserAgentManager:
    """Singleton async Playwright / Chrome browser session manager."""

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._pw: Any = None
        self._browser: Any = None
        self._context: Any = None
        self._page: Any = None
        self._driver: str = "uninitialized"
        self._console_logs: List[Dict[str, str]] = []
        self._page_errors: List[str] = []
        self._failed_requests: List[str] = []
        self._last_screenshot_b64: str = ""
        self._last_url: str = ""
        self._last_title: str = ""
        self._updated_at: float = 0.0
        self._viewport: Dict[str, int] = {"width": 1280, "height": 800}

    def _reset_telemetry(self) -> None:
        self._console_logs = []
        self._page_errors = []
        self._failed_requests = []

    def _attach_listeners(self, page: Any) -> None:
        def on_console(msg: Any) -> None:
            try:
                entry = {
                    "type": str(getattr(msg, "type", "log")),
                    "text": str(getattr(msg, "text", ""))[:500],
                }
                self._console_logs.append(entry)
                if len(self._console_logs) > 40:
                    self._console_logs = self._console_logs[-40:]
            except Exception:
                pass

        def on_pageerror(err: Any) -> None:
            self._page_errors.append(str(err)[:500])
            if len(self._page_errors) > 25:
                self._page_errors = self._page_errors[-25:]

        def on_reqfailed(req: Any) -> None:
            try:
                url = str(getattr(req, "url", ""))[:200]
                fail = str(getattr(req, "failure", "failed"))[:120]
                self._failed_requests.append(f"{url} ({fail})")
                if len(self._failed_requests) > 25:
                    self._failed_requests = self._failed_requests[-25:]
            except Exception:
                pass

        page.on("console", on_console)
        page.on("pageerror", on_pageerror)
        page.on("requestfailed", on_reqfailed)

    async def _ensure_page(self, viewport: Optional[Dict[str, int]] = None) -> Any:
        if viewport and isinstance(viewport, dict):
            w = int(viewport.get("width") or 1280)
            h = int(viewport.get("height") or 800)
            self._viewport = {"width": max(320, min(w, 1920)), "height": max(480, min(h, 1200))}

        if self._page is not None:
            try:
                if not self._page.is_closed():
                    if viewport:
                        await self._page.set_viewport_size(self._viewport)
                    return self._page
            except Exception:
                self._page = None

        if not _is_playwright_installed():
            raise RuntimeError(
                "Playwright package is not installed in engine/.venv. Run `pip install playwright` or use Edge fetch fallback."
            )

        from playwright.async_api import async_playwright

        if self._pw is None:
            self._pw = await async_playwright().start()

        chrome_exe = find_system_chrome_executable()
        launch_args = [
            "--disable-blink-features=AutomationControlled",
            "--no-sandbox",
            "--disable-dev-shm-usage",
        ]

        if self._browser is None or not self._browser.is_connected():
            try:
                self._browser = await self._pw.chromium.launch(
                    headless=True,
                    args=launch_args,
                )
                self._driver = "playwright-chromium"
            except Exception as primary_err:
                if chrome_exe:
                    self._browser = await self._pw.chromium.launch(
                        headless=True,
                        executable_path=chrome_exe,
                        args=launch_args,
                    )
                    self._driver = f"playwright-system-chrome ({os.path.basename(chrome_exe)})"
                else:
                    raise RuntimeError(f"Chromium launch failed: {primary_err}")

        self._context = await self._browser.new_context(
            viewport=self._viewport,
            user_agent=USER_AGENT,
            ignore_https_errors=False,
        )
        self._page = await self._context.new_page()
        self._attach_listeners(self._page)
        return self._page

    async def _capture_snapshot(self, page: Any) -> Dict[str, Any]:
        url = ""
        title = ""
        dom_text = ""
        interactive: List[Dict[str, str]] = []
        screenshot_b64 = ""

        try:
            url = page.url or ""
            title = await page.title()
            dom_text = await page.evaluate(
                """() => {
                    const txt = document.body ? (document.body.innerText || '') : '';
                    return txt.replace(/\\s+/g, ' ').trim().slice(0, 3500);
                }"""
            )
            interactive = await page.evaluate(
                """() => {
                    const out = [];
                    const els = document.querySelectorAll('a[href], button, input, select, textarea, [role="button"]');
                    for (let i = 0; i < els.length && out.length < 30; i++) {
                        const el = els[i];
                        const rect = el.getBoundingClientRect();
                        if (rect.width === 0 && rect.height === 0) continue;
                        const tag = el.tagName.toLowerCase();
                        const id = el.id ? '#' + el.id : '';
                        const name = el.getAttribute('name') ? `[name="${el.getAttribute('name')}"]` : '';
                        const placeholder = el.getAttribute('placeholder') || '';
                        const text = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 80);
                        const selector = id || name || (tag + (text ? `:has-text("${text.slice(0, 24).replace(/"/g, '')}")` : ''));
                        out.push({ tag, selector, text, placeholder, type: el.getAttribute('type') || '' });
                    }
                    return out;
                }"""
            )
            raw_bytes = await page.screenshot(type="jpeg", quality=68, full_page=False)
            screenshot_b64 = "data:image/jpeg;base64," + base64.b64encode(raw_bytes).decode("ascii")
        except Exception as snap_err:
            logger.warning(f"[BROWSER-AGENT] Snapshot warning: {snap_err}")

        self._last_url = url
        self._last_title = title
        if screenshot_b64:
            self._last_screenshot_b64 = screenshot_b64
        self._updated_at = time.time()

        console_errors = [
            c["text"] for c in self._console_logs if c.get("type") in ("error", "warning")
        ] + list(self._page_errors)

        return {
            "url": url,
            "title": title,
            "driver": self._driver,
            "viewport": self._viewport,
            "domSummary": dom_text,
            "interactiveElements": interactive,
            "consoleLogs": self._console_logs[-20:],
            "consoleErrors": console_errors[-15:],
            "failedRequests": self._failed_requests[-15:],
            "screenshotBase64": screenshot_b64 or self._last_screenshot_b64,
            "updatedAt": self._updated_at,
        }

    def _http_inspect_fallback(self, url: str, reason: str) -> Dict[str, Any]:
        """Lightweight read-only HTTP DOM/header fallback when Chromium cannot run locally."""
        start_t = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=10.0) as resp:
                raw_html = resp.read(250_000).decode("utf-8", errors="replace")
                title_m = re.search(r"<title[^>]*>([\s\S]*?)</title>", raw_html, re.IGNORECASE)
                title = html_mod.unescape(title_m.group(1).strip()) if title_m else url
                clean_text = re.sub(r"<(?:script|style)[^>]*>[\s\S]*?</(?:script|style)>", " ", raw_html, flags=re.IGNORECASE)
                clean_text = html_mod.unescape(re.sub(r"<[^>]+>", " ", clean_text))
                clean_text = re.sub(r"\s+", " ", clean_text).strip()[:3500]
                links = re.findall(r'<a[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', raw_html, flags=re.IGNORECASE)
                interactive = [
                    {"tag": "a", "selector": f'a[href="{u[:60]}"]', "text": re.sub(r"<[^>]+>", "", t).strip()[:60]}
                    for u, t in links[:20]
                ]
                self._driver = "http-inspector-fallback"
                self._last_url = str(resp.geturl() or url)
                self._last_title = title
                self._updated_at = time.time()
                return {
                    "success": True,
                    "fallback": True,
                    "fallbackReason": reason,
                    "statusCode": resp.status,
                    "latencyMs": int((time.time() - start_t) * 1000),
                    "url": self._last_url,
                    "title": title,
                    "driver": self._driver,
                    "domSummary": clean_text,
                    "interactiveElements": interactive,
                    "consoleLogs": [],
                    "consoleErrors": [],
                    "failedRequests": [],
                    "screenshotBase64": "",
                }
        except Exception as err:
            return {
                "success": False,
                "fallback": True,
                "error": f"Browser unavailable ({reason}) and HTTP fallback failed: {err}",
                "url": url,
            }

    async def navigate(
        self,
        url: str,
        wait_until: str = "domcontentloaded",
        viewport: Optional[Dict[str, int]] = None,
        timeout_ms: int = 20000,
    ) -> Dict[str, Any]:
        parsed = urlparse(url.strip())
        if parsed.scheme not in ("http", "https"):
            return {"success": False, "error": "Only http:// and https:// URLs are permitted."}

        async with self._lock:
            try:
                page = await self._ensure_page(viewport=viewport)
                self._reset_telemetry()
                start_t = time.time()
                resp = await page.goto(
                    url.strip(),
                    wait_until=wait_until if wait_until in ("load", "domcontentloaded", "networkidle") else "domcontentloaded",
                    timeout=timeout_ms,
                )
                try:
                    await page.wait_for_timeout(450)
                except Exception:
                    pass
                snap = await self._capture_snapshot(page)
                return {
                    "success": True,
                    "statusCode": resp.status if resp else 200,
                    "latencyMs": int((time.time() - start_t) * 1000),
                    **snap,
                }
            except Exception as err:
                logger.warning(f"[BROWSER-AGENT] Playwright navigate fallback triggered: {err}")
                return await asyncio.to_thread(self._http_inspect_fallback, url.strip(), str(err))

    async def act(
        self,
        action: str,
        selector: Optional[str] = None,
        value: Optional[str] = None,
        text: Optional[str] = None,
        key: Optional[str] = None,
        html_content: Optional[str] = None,
        timeout_ms: int = 10000,
    ) -> Dict[str, Any]:
        act_name = (action or "").strip().lower()
        if not act_name:
            return {"success": False, "error": "Action is required (click, fill, type, press, scroll, select, wait, extract, eval_html)."}

        async with self._lock:
            try:
                page = await self._ensure_page()
                start_t = time.time()
                val = value if value is not None else (text or "")
                action_result: Any = None

                if act_name == "eval_html":
                    if not html_content:
                        return {"success": False, "error": "eval_html requires html content."}
                    self._reset_telemetry()
                    await page.set_content(html_content, wait_until="domcontentloaded", timeout=timeout_ms)
                    await page.wait_for_timeout(500)
                    action_result = "Loaded HTML bundle in live headless browser for console & DOM inspection."
                elif act_name == "click":
                    if not selector:
                        return {"success": False, "error": "click requires 'selector'."}
                    await page.click(selector, timeout=timeout_ms)
                    await page.wait_for_timeout(350)
                    action_result = f"Clicked '{selector}'"
                elif act_name in ("fill", "type"):
                    if not selector:
                        return {"success": False, "error": f"{act_name} requires 'selector'."}
                    if act_name == "fill":
                        await page.fill(selector, str(val), timeout=timeout_ms)
                    else:
                        await page.type(selector, str(val), timeout=timeout_ms)
                    action_result = f"Populated '{selector}'"
                elif act_name == "press":
                    target_key = key or val or "Enter"
                    if selector:
                        await page.press(selector, target_key, timeout=timeout_ms)
                    else:
                        await page.keyboard.press(target_key)
                    await page.wait_for_timeout(300)
                    action_result = f"Pressed key '{target_key}'"
                elif act_name == "select":
                    if not selector:
                        return {"success": False, "error": "select requires 'selector'."}
                    await page.select_option(selector, str(val), timeout=timeout_ms)
                    action_result = f"Selected '{val}' in '{selector}'"
                elif act_name == "scroll":
                    delta_y = int(val) if str(val).lstrip("-").isdigit() else 600
                    await page.evaluate(f"window.scrollBy(0, {delta_y})")
                    await page.wait_for_timeout(200)
                    action_result = f"Scrolled vertically by {delta_y}px"
                elif act_name == "wait":
                    wait_ms = min(5000, max(100, int(val) if str(val).isdigit() else 800))
                    await page.wait_for_timeout(wait_ms)
                    action_result = f"Waited {wait_ms}ms"
                elif act_name == "extract":
                    if selector:
                        action_result = await page.locator(selector).all_inner_texts()
                    else:
                        action_result = await page.evaluate("() => document.body ? document.body.innerText.slice(0, 4000) : ''")
                else:
                    return {"success": False, "error": f"Unsupported browser action '{act_name}'."}

                snap = await self._capture_snapshot(page)
                return {
                    "success": True,
                    "action": act_name,
                    "actionResult": action_result,
                    "latencyMs": int((time.time() - start_t) * 1000),
                    **snap,
                }
            except Exception as err:
                return {
                    "success": False,
                    "action": act_name,
                    "error": str(err),
                    "url": self._last_url,
                    "consoleErrors": self._page_errors[-10:],
                    "screenshotBase64": self._last_screenshot_b64,
                }

    async def get_state(self) -> Dict[str, Any]:
        return {
            "active": self._page is not None,
            "playwrightInstalled": _is_playwright_installed(),
            "systemChromePath": find_system_chrome_executable() or "",
            "driver": self._driver,
            "url": self._last_url,
            "title": self._last_title,
            "viewport": self._viewport,
            "consoleLogs": self._console_logs[-20:],
            "consoleErrors": [c["text"] for c in self._console_logs if c.get("type") == "error"] + self._page_errors[-10:],
            "failedRequests": self._failed_requests[-10:],
            "screenshotBase64": self._last_screenshot_b64,
            "updatedAt": self._updated_at,
        }

    async def close(self) -> Dict[str, Any]:
        async with self._lock:
            for obj, meth in ((self._context, "close"), (self._browser, "close"), (self._pw, "stop")):
                if obj is not None:
                    try:
                        await getattr(obj, meth)()
                    except Exception:
                        pass
            self._page = None
            self._context = None
            self._browser = None
            self._pw = None
            self._driver = "closed"
            self._last_screenshot_b64 = ""
            return {"success": True, "status": "closed"}

    @staticmethod
    def _resolve_preset_viewport(preset: Optional[str]) -> Optional[Dict[str, int]]:
        if not preset:
            return None
        return INTERACTIVE_VIEWPORT_PRESETS.get(preset.strip().lower())

    async def _interactive_snapshot(self, page: Any) -> Dict[str, Any]:
        snap = await self._capture_snapshot(page)
        can_go_back = False
        try:
            can_go_back = bool(await page.evaluate("() => window.history.length > 1"))
        except Exception:
            can_go_back = False
        return {
            "success": True,
            "active": True,
            "canGoBack": can_go_back,
            "canGoForward": False,
            **snap,
        }

    async def interactive_start(
        self,
        url: str = "https://www.google.com",
        preset: str = "desktop",
        viewport: Optional[Dict[str, int]] = None,
    ) -> Dict[str, Any]:
        target = resolve_navigation_url(url)
        vp = viewport or self._resolve_preset_viewport(preset) or INTERACTIVE_VIEWPORT_PRESETS["desktop"]
        res = await self.navigate(url=target, viewport=vp, timeout_ms=20000)
        res["preset"] = preset
        return res

    async def interactive_navigate(
        self,
        target: str,
        preset: Optional[str] = None,
        viewport: Optional[Dict[str, int]] = None,
    ) -> Dict[str, Any]:
        resolved = resolve_navigation_url(target)
        vp = viewport or self._resolve_preset_viewport(preset)
        res = await self.navigate(url=resolved, viewport=vp, timeout_ms=20000)
        if preset:
            res["preset"] = preset
        return res

    async def interactive_input(
        self,
        action: str,
        x: Optional[float] = None,
        y: Optional[float] = None,
        delta_y: Optional[int] = None,
        text: Optional[str] = None,
        key: Optional[str] = None,
        submit: bool = False,
        preset: Optional[str] = None,
    ) -> Dict[str, Any]:
        act = (action or "").strip().lower()
        if not act:
            return {"success": False, "error": "Interactive action is required (click, scroll, type, key, back, forward, reload, resize)."}

        async with self._lock:
            try:
                vp = self._resolve_preset_viewport(preset)
                page = await self._ensure_page(viewport=vp)
                if not page.url or page.url == "about:blank":
                    await page.goto("https://www.google.com", wait_until="domcontentloaded", timeout=15000)

                if act == "click" and x is not None and y is not None:
                    px = max(1, min(int(round(float(x))), self._viewport["width"] - 1))
                    py = max(1, min(int(round(float(y))), self._viewport["height"] - 1))
                    await page.mouse.click(px, py)
                    await page.wait_for_timeout(350)
                elif act == "scroll":
                    dy = int(delta_y if delta_y is not None else 360)
                    await page.mouse.wheel(0, dy)
                    await page.wait_for_timeout(160)
                elif act == "type" and text:
                    await page.keyboard.type(str(text), delay=18)
                    if submit:
                        await page.keyboard.press("Enter")
                        await page.wait_for_timeout(450)
                elif act == "key" and (key or text):
                    await page.keyboard.press(str(key or text))
                    await page.wait_for_timeout(300)
                elif act == "back":
                    await page.go_back(wait_until="domcontentloaded", timeout=12000)
                    await page.wait_for_timeout(250)
                elif act == "forward":
                    await page.go_forward(wait_until="domcontentloaded", timeout=12000)
                    await page.wait_for_timeout(250)
                elif act == "reload":
                    await page.reload(wait_until="domcontentloaded", timeout=15000)
                    await page.wait_for_timeout(300)
                elif act == "resize" and vp:
                    await page.set_viewport_size(vp)
                    await page.wait_for_timeout(180)
                else:
                    return {"success": False, "error": f"Unsupported or incomplete interactive input '{act}'."}

                return await self._interactive_snapshot(page)
            except Exception as err:
                return {
                    "success": False,
                    "error": str(err),
                    "url": self._last_url,
                    "title": self._last_title,
                    "viewport": self._viewport,
                    "screenshotBase64": self._last_screenshot_b64,
                }

    async def interactive_frame(self) -> Dict[str, Any]:
        async with self._lock:
            if self._page is None or self._page.is_closed():
                return {
                    "success": False,
                    "active": False,
                    "url": self._last_url,
                    "title": self._last_title,
                    "viewport": self._viewport,
                    "screenshotBase64": self._last_screenshot_b64,
                    "error": "Interactive browser session not started yet.",
                }
            return await self._interactive_snapshot(self._page)


browser_agent = BrowserAgentManager()
