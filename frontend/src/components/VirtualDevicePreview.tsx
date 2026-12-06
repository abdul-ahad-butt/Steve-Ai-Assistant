import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Smartphone,
  Tablet,
  Monitor,
  Maximize2,
  Minimize2,
  X,
  Wifi,
  Battery,
  Signal,
  Globe,
  RefreshCw,
  ArrowLeft,
  ArrowRight,
  Search,
  Home,
  Undo2,
  Square,
  AppWindow,
  Send,
  Loader2,
} from "lucide-react";
import { api, type AndroidScreenFrame, type InteractiveBrowserFrame } from "../lib/api";

export type DevicePreviewMode = "android" | "iphone" | "tablet" | "desktop";
export type StudioSurfaceMode = "app" | "browser" | "android_mirror";

interface VirtualDevicePreviewProps {
  htmlContent: string;
  previewKey: string;
  mode: DevicePreviewMode;
  onChangeMode: (mode: DevicePreviewMode) => void;
  targetAndroidApi?: number;
  projectTitle?: string;
}

const DEVICE_SPECS: Record<
  Exclude<DevicePreviewMode, "desktop">,
  { width: number; height: number; bezelPadX: number; bezelPadY: number; radius: number }
> = {
  android: { width: 396, height: 844, bezelPadX: 16, bezelPadY: 22, radius: 34 },
  iphone: { width: 390, height: 844, bezelPadX: 16, bezelPadY: 22, radius: 44 },
  tablet: { width: 768, height: 960, bezelPadX: 22, bezelPadY: 24, radius: 26 },
};

const apiToAndroidLabel = (apiNum = 36) => {
  if (apiNum === 31) return "Android 12";
  if (apiNum === 32) return "Android 12L";
  if (apiNum === 33) return "Android 13";
  if (apiNum === 34) return "Android 14";
  if (apiNum === 35) return "Android 15";
  return "Android 16";
};

function injectSmoothScrollCss(rawHtml: string): string {
  const scrollCss = `<style data-steve-scroll="true">html,body{overflow-y:auto!important;overflow-x:hidden;scroll-behavior:smooth;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y pan-x;}::-webkit-scrollbar{width:5px;height:5px;}::-webkit-scrollbar-thumb{background:rgba(34,211,238,0.35);border-radius:99px;}</style>`;
  if (rawHtml.includes('data-steve-scroll="true"')) return rawHtml;
  if (/<\/head>/i.test(rawHtml)) {
    return rawHtml.replace(/<\/head>/i, `${scrollCss}\n</head>`);
  }
  return `${scrollCss}\n${rawHtml}`;
}

interface InteractiveSurfaceProps {
  surface: StudioSurfaceMode;
  mode: DevicePreviewMode;
  htmlContent: string;
  previewKey: string;
  browserState: InteractiveBrowserFrame | null;
  browserBusy: boolean;
  onBrowserAction: (action: "click" | "scroll" | "type" | "key" | "back" | "forward" | "reload", payload?: Record<string, any>) => void;
  onBrowserStart: () => void;
  androidFrame: AndroidScreenFrame | null;
  androidBusy: boolean;
  onAndroidAction: (action: "tap" | "swipe" | "keyevent" | "text" | "refresh", payload?: Record<string, any>) => void;
}

/** Maps pointer client coordinates onto the actual object-contain rendered content box (excluding letterbox margins). */
function mapObjectContainCoords(
  clientX: number,
  clientY: number,
  imgEl: HTMLImageElement,
  targetW: number,
  targetH: number
): { x: number; y: number } {
  const rect = imgEl.getBoundingClientRect();
  const boxW = Math.max(1, rect.width);
  const boxH = Math.max(1, rect.height);
  const natW = imgEl.naturalWidth > 0 ? imgEl.naturalWidth : targetW;
  const natH = imgEl.naturalHeight > 0 ? imgEl.naturalHeight : targetH;
  const imgRatio = natW / Math.max(1, natH);
  const boxRatio = boxW / boxH;

  let renderedW = boxW;
  let renderedH = boxH;
  let offsetX = 0;
  let offsetY = 0;

  if (imgRatio > boxRatio) {
    renderedW = boxW;
    renderedH = boxW / Math.max(0.01, imgRatio);
    offsetY = (boxH - renderedH) / 2;
  } else {
    renderedH = boxH;
    renderedW = boxH * imgRatio;
    offsetX = (boxW - renderedW) / 2;
  }

  const relX = Math.max(0, Math.min(1, (clientX - rect.left - offsetX) / Math.max(1, renderedW)));
  const relY = Math.max(0, Math.min(1, (clientY - rect.top - offsetY) / Math.max(1, renderedH)));

  return {
    x: Math.round(relX * targetW),
    y: Math.round(relY * targetH),
  };
}

const InteractiveScreenContent: React.FC<InteractiveSurfaceProps> = ({
  surface,
  mode,
  htmlContent,
  previewKey,
  browserState,
  browserBusy,
  onBrowserAction,
  onBrowserStart,
  androidFrame,
  androidBusy,
  onAndroidAction,
}) => {
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const wheelTimerRef = useRef<number | null>(null);
  const wheelDeltaAcc = useRef<number>(0);
  const pendingTextRef = useRef<string>("");
  const typeFlushTimerRef = useRef<number | null>(null);
  const browserSurfaceRef = useRef<HTMLDivElement | null>(null);

  const flushPendingText = useCallback(() => {
    if (typeFlushTimerRef.current !== null) {
      window.clearTimeout(typeFlushTimerRef.current);
      typeFlushTimerRef.current = null;
    }
    const textChunk = pendingTextRef.current;
    if (textChunk) {
      pendingTextRef.current = "";
      onBrowserAction("type", { text: textChunk, submit: false });
    }
  }, [onBrowserAction]);

  useEffect(() => {
    const el = browserSurfaceRef.current;
    if (!el || surface !== "browser") return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      wheelDeltaAcc.current += e.deltaY;
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => {
        const delta = Math.max(-900, Math.min(900, Math.round(wheelDeltaAcc.current)));
        wheelDeltaAcc.current = 0;
        if (delta !== 0) onBrowserAction("scroll", { deltaY: delta });
      }, 75);
    };

    el.addEventListener("wheel", handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleNativeWheel);
      if (wheelTimerRef.current) {
        window.clearTimeout(wheelTimerRef.current);
        wheelTimerRef.current = null;
      }
      if (typeFlushTimerRef.current !== null) {
        window.clearTimeout(typeFlushTimerRef.current);
        typeFlushTimerRef.current = null;
      }
      pendingTextRef.current = "";
    };
  }, [surface, onBrowserAction]);

  if (surface === "app") {
    return (
      <iframe
        key={`${mode}-${previewKey}`}
        title={`${mode} App Preview`}
        srcDoc={htmlContent}
        sandbox="allow-scripts allow-forms allow-modals allow-popups"
        className="w-full flex-1 border-none bg-[#070b14] overflow-auto"
        style={{ touchAction: "auto" }}
      />
    );
  }

  if (surface === "browser") {
    const vpW = browserState?.viewport?.width || (mode === "android" ? 412 : mode === "iphone" ? 390 : mode === "tablet" ? 820 : 1280);
    const vpH = browserState?.viewport?.height || (mode === "android" ? 915 : mode === "iphone" ? 844 : mode === "tablet" ? 1180 : 800);

    return (
      <div
        ref={browserSurfaceRef}
        tabIndex={0}
        aria-label="Live Chromium Browser Canvas (click to focus and type)"
        onKeyDown={(e) => {
          if (!browserState?.active) return;
          const specialKeys = ["Enter", "Backspace", "Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
          if (specialKeys.includes(e.key)) {
            e.preventDefault();
            flushPendingText();
            onBrowserAction("key", { key: e.key });
            return;
          }
          if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
            e.preventDefault();
            pendingTextRef.current += e.key;
            if (typeFlushTimerRef.current !== null) {
              window.clearTimeout(typeFlushTimerRef.current);
            }
            typeFlushTimerRef.current = window.setTimeout(flushPendingText, 140);
          }
        }}
        className="w-full flex-1 bg-[#050811] relative overflow-hidden flex items-center justify-center select-none outline-none focus:ring-1 focus:ring-cyan-400/50"
      >
        {browserState?.screenshotBase64 ? (
          <img
            src={browserState.screenshotBase64}
            alt={browserState.title || "Interactive Browser Frame"}
            draggable={false}
            onClick={(e) => {
              browserSurfaceRef.current?.focus({ preventScroll: true });
              flushPendingText();
              const { x, y } = mapObjectContainCoords(e.clientX, e.clientY, e.currentTarget, vpW, vpH);
              onBrowserAction("click", { x, y });
            }}
            className="w-full h-full object-contain cursor-crosshair"
          />
        ) : browserState?.domSummary ? (
          <div className="p-4 text-[11px] font-mono text-slate-300 overflow-y-auto w-full h-full space-y-2 select-text">
            <div className="text-cyan-300 font-bold">{browserState.title || browserState.url}</div>
            <p className="text-slate-400 whitespace-pre-wrap leading-relaxed">{browserState.domSummary}</p>
          </div>
        ) : (
          <div className="p-5 text-center space-y-3 font-mono text-xs text-slate-300">
            <Globe className="w-8 h-8 text-cyan-400 mx-auto opacity-80" />
            <div className="font-bold text-white">Live Chromium Browser Ready</div>
            <p className="text-[11px] text-slate-400 max-w-xs mx-auto leading-relaxed">
              {browserState?.error ||
                "Launch an interactive Chrome session powered by Brain 2 (Playwright) to search Google, test live websites, click elements, and scroll natively."}
            </p>
            <button
              type="button"
              onClick={onBrowserStart}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold cursor-pointer"
            >
              Launch Interactive Browser
            </button>
          </div>
        )}
        {browserBusy && (
          <div className="absolute top-2 right-2 px-2 py-1 rounded-full bg-black/75 border border-cyan-400/40 text-[10px] font-mono text-cyan-300 flex items-center gap-1">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Sync</span>
          </div>
        )}
      </div>
    );
  }

  // Android Live Mirror (Real ADB Screen & Touch)
  const devW = androidFrame?.screenWidth || 1080;
  const devH = androidFrame?.screenHeight || 2400;

  return (
    <div className="w-full flex-1 bg-[#04070e] relative overflow-hidden flex items-center justify-center select-none">
      {androidFrame?.imageBase64 ? (
        <img
          src={androidFrame.imageBase64}
          alt={androidFrame.model || "Android Live Screen"}
          draggable={false}
          onPointerDown={(e) => {
            dragStartRef.current = mapObjectContainCoords(e.clientX, e.clientY, e.currentTarget, devW, devH);
          }}
          onPointerUp={(e) => {
            const start = dragStartRef.current;
            dragStartRef.current = null;
            const end = mapObjectContainCoords(e.clientX, e.clientY, e.currentTarget, devW, devH);
            if (!start) {
              onAndroidAction("tap", { x: end.x, y: end.y });
              return;
            }
            const dist = Math.hypot(end.x - start.x, end.y - start.y);
            if (dist > 36) {
              onAndroidAction("swipe", { x: start.x, y: start.y, endX: end.x, endY: end.y });
            } else {
              onAndroidAction("tap", { x: end.x, y: end.y });
            }
          }}
          className="w-full h-full object-contain cursor-pointer"
        />
      ) : (
        <div className="p-5 text-center space-y-3 font-mono text-xs text-slate-300">
          <Smartphone className="w-8 h-8 text-emerald-400 mx-auto opacity-80" />
          <div className="font-bold text-white">Android Live Mirror (ADB)</div>
          <p className="text-[11px] text-slate-400 max-w-xs mx-auto leading-relaxed">
            {androidFrame?.error ||
              "Plug in a physical Android phone with USB Debugging enabled (or start an Android Emulator/AVD on Brain 2's laptop) to mirror screen, open Play Store, and tap/swipe live."}
          </p>
          <button
            type="button"
            onClick={() => onAndroidAction("refresh")}
            className="px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30 font-bold cursor-pointer"
          >
            Connect Android Screen
          </button>
        </div>
      )}
      {androidBusy && (
        <div className="absolute top-2 right-2 px-2 py-1 rounded-full bg-black/75 border border-emerald-400/40 text-[10px] font-mono text-emerald-300 flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>ADB</span>
        </div>
      )}
    </div>
  );
};

interface ScaledViewportCanvasProps extends InteractiveSurfaceProps {
  targetAndroidApi: number;
  projectTitle?: string;
}

const ScaledViewportCanvas: React.FC<ScaledViewportCanvasProps> = ({
  surface,
  htmlContent,
  previewKey,
  mode,
  targetAndroidApi,
  projectTitle,
  browserState,
  browserBusy,
  onBrowserAction,
  onBrowserStart,
  androidFrame,
  androidBusy,
  onAndroidAction,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 440, h: 640 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  if (mode === "desktop") {
    return (
      <div ref={containerRef} className="w-full h-full p-2.5 flex flex-col bg-[#04070f]">
        <div className="flex-1 w-full rounded-xl border border-white/15 overflow-hidden bg-[#070b14] shadow-2xl flex flex-col">
          <div className="h-7 px-3 bg-[#0c1322] border-b border-white/10 flex items-center justify-between text-[10px] font-mono text-slate-400 shrink-0">
            <div className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            </div>
            <span className="px-2.5 py-0.5 rounded bg-black/40 border border-white/5 truncate max-w-[260px]">
              {surface === "browser"
                ? browserState?.url || "https://www.google.com"
                : surface === "android_mirror"
                ? `adb://${androidFrame?.model || "android-device"}`
                : `https://preview.steve.local/${encodeURIComponent(projectTitle || "app")}`}
            </span>
            <span className="text-cyan-400 capitalize">{surface === "app" ? "Web Preview" : surface.replace("_", " ")}</span>
          </div>
          <InteractiveScreenContent
            surface={surface}
            mode={mode}
            htmlContent={htmlContent}
            previewKey={previewKey}
            browserState={browserState}
            browserBusy={browserBusy}
            onBrowserAction={onBrowserAction}
            onBrowserStart={onBrowserStart}
            androidFrame={androidFrame}
            androidBusy={androidBusy}
            onAndroidAction={onAndroidAction}
          />
        </div>
      </div>
    );
  }

  const spec = DEVICE_SPECS[mode];
  const outerW = spec.width + spec.bezelPadX;
  const outerH = spec.height + spec.bezelPadY;
  const availW = Math.max(200, boxSize.w - 16);
  const availH = Math.max(240, boxSize.h - 16);
  const scale = Math.min(availW / outerW, availH / outerH, 1);

  return (
    <div
      ref={containerRef}
      className="w-full h-full flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(6,182,212,0.09),_transparent_58%),_#04070f]"
    >
      <div
        style={{
          width: `${Math.round(outerW * scale)}px`,
          height: `${Math.round(outerH * scale)}px`,
        }}
        className="relative shrink-0"
      >
        <div
          style={{
            width: `${outerW}px`,
            height: `${outerH}px`,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            borderRadius: `${spec.radius}px`,
          }}
          className="relative bg-gradient-to-b from-[#1e2738] via-[#0f1623] to-[#1a2232] p-[8px] shadow-[0_24px_60px_rgba(0,0,0,0.85)] ring-1 ring-cyan-400/30 flex flex-col"
        >
          <div className="absolute -right-[3px] top-28 w-[3px] h-14 rounded-r bg-slate-500/70 pointer-events-none" />
          <div className="absolute -left-[3px] top-24 w-[3px] h-10 rounded-l bg-slate-500/70 pointer-events-none" />
          <div className="absolute -left-[3px] top-36 w-[3px] h-10 rounded-l bg-slate-500/70 pointer-events-none" />

          <div
            style={{ borderRadius: `${Math.max(16, spec.radius - 8)}px` }}
            className="w-full h-full bg-[#070b14] overflow-hidden flex flex-col relative border border-black"
          >
            {/* Status Bar */}
            <div className="h-8 px-5 bg-[#070b14]/95 border-b border-white/5 flex items-center justify-between text-[11px] font-mono text-slate-200 relative z-20 shrink-0 select-none">
              <span className="font-bold">9:41</span>
              {mode === "iphone" ? (
                <div className="w-24 h-5 bg-black rounded-full border border-white/10 flex items-center justify-end pr-2 shadow-inner">
                  <span className="w-2 h-2 rounded-full bg-emerald-400/70" />
                </div>
              ) : mode === "android" ? (
                <div className="flex items-center space-x-2">
                  <span className="w-3.5 h-3.5 rounded-full bg-black border border-slate-700 inline-block" />
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {surface === "android_mirror" && androidFrame?.model
                      ? androidFrame.model
                      : apiToAndroidLabel(targetAndroidApi)}
                  </span>
                </div>
              ) : (
                <span className="text-[10px] text-cyan-300">Tablet Studio</span>
              )}
              <div className="flex items-center space-x-1.5 text-slate-300">
                <Signal className="w-3 h-3" />
                <Wifi className="w-3 h-3" />
                <Battery className="w-3.5 h-3.5 text-emerald-400" />
              </div>
            </div>

            <InteractiveScreenContent
              surface={surface}
              mode={mode}
              htmlContent={htmlContent}
              previewKey={previewKey}
              browserState={browserState}
              browserBusy={browserBusy}
              onBrowserAction={onBrowserAction}
              onBrowserStart={onBrowserStart}
              androidFrame={androidFrame}
              androidBusy={androidBusy}
              onAndroidAction={onAndroidAction}
            />

            {/* Bottom Nav: Android Hardware Controls when mirroring, or Gesture Pill */}
            {surface === "android_mirror" ? (
              <div className="h-9 px-8 bg-[#070b14]/95 border-t border-white/10 flex items-center justify-around text-slate-300 shrink-0">
                <button
                  type="button"
                  onClick={() => onAndroidAction("keyevent", { keyevent: "back" })}
                  className="p-1.5 hover:text-cyan-300 cursor-pointer"
                  title="Android Back"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onAndroidAction("keyevent", { keyevent: "home" })}
                  className="p-1.5 hover:text-cyan-300 cursor-pointer"
                  title="Android Home"
                >
                  <Home className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onAndroidAction("keyevent", { keyevent: "recents" })}
                  className="p-1.5 hover:text-cyan-300 cursor-pointer"
                  title="Android Recents"
                >
                  <Square className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <div className="h-5 bg-[#070b14]/95 flex items-center justify-center shrink-0 pointer-events-none">
                <span className="w-28 h-1 rounded-full bg-white/35" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const VirtualDevicePreview: React.FC<VirtualDevicePreviewProps> = ({
  htmlContent,
  previewKey,
  mode,
  onChangeMode,
  targetAndroidApi = 36,
  projectTitle,
}) => {
  const [popOutOpen, setPopOutOpen] = useState(false);
  const [surface, setSurface] = useState<StudioSurfaceMode>("app");
  const [reloadNonce, setReloadNonce] = useState(0);

  // Interactive Browser state
  const [addressInput, setAddressInput] = useState("https://www.google.com");
  const [typeInput, setTypeInput] = useState("");
  const [browserState, setBrowserState] = useState<InteractiveBrowserFrame | null>(null);
  const [browserBusy, setBrowserBusy] = useState(false);

  // Live Android Mirror state
  const [androidFrame, setAndroidFrame] = useState<AndroidScreenFrame | null>(null);
  const [androidBusy, setAndroidBusy] = useState(false);
  const [androidTextInput, setAndroidTextInput] = useState("");
  const [androidLiveAuto, setAndroidLiveAuto] = useState(true);

  const enhancedHtml = useMemo(() => injectSmoothScrollCss(htmlContent), [htmlContent]);

  const handleBrowserStart = useCallback(
    async (customUrl?: string) => {
      setBrowserBusy(true);
      try {
        const res = await api.interactiveBrowserStart({
          url: customUrl || addressInput || "https://www.google.com",
          preset: mode,
        });
        setBrowserState(res);
        if (res.url) setAddressInput(res.url);
      } catch (err: any) {
        setBrowserState({ success: false, error: err?.message || "Failed to start interactive browser" });
      } finally {
        setBrowserBusy(false);
      }
    },
    [addressInput, mode]
  );

  const handleBrowserNavigate = async (target: string) => {
    setBrowserBusy(true);
    try {
      const res = await api.interactiveBrowserNavigate({
        target,
        preset: mode,
      });
      setBrowserState(res);
      if (res.url) setAddressInput(res.url);
    } catch (err: any) {
      setBrowserState((prev) => ({ ...(prev || {}), success: false, error: err?.message || "Navigation failed" }));
    } finally {
      setBrowserBusy(false);
    }
  };

  const browserActionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const browserPendingCountRef = useRef(0);

  const handleBrowserAction = useCallback(
    async (action: "click" | "scroll" | "type" | "key" | "back" | "forward" | "reload", payload?: Record<string, any>) => {
      browserPendingCountRef.current += 1;
      setBrowserBusy(true);

      const job = browserActionQueueRef.current.then(async () => {
        try {
          const res = await api.interactiveBrowserInput({
            action,
            x: payload?.x,
            y: payload?.y,
            deltaY: payload?.deltaY,
            text: payload?.text,
            key: payload?.key,
            submit: payload?.submit,
            preset: mode,
          });
          setBrowserState(res);
          if (res.url) setAddressInput(res.url);
        } catch {}
      });

      browserActionQueueRef.current = job.finally(() => {
        browserPendingCountRef.current = Math.max(0, browserPendingCountRef.current - 1);
        if (browserPendingCountRef.current === 0) {
          setBrowserBusy(false);
        }
      });

      return browserActionQueueRef.current;
    },
    [mode]
  );

  const androidPollInFlightRef = useRef(false);

  const fetchAndroidFrame = useCallback(async () => {
    if (androidPollInFlightRef.current) return;
    androidPollInFlightRef.current = true;
    setAndroidBusy(true);
    try {
      const frame = await api.getDeviceScreen();
      setAndroidFrame(frame);
    } catch (err: any) {
      setAndroidFrame({ success: false, connected: false, error: err?.message || "Failed contacting Brain 2 ADB bridge." });
    } finally {
      androidPollInFlightRef.current = false;
      setAndroidBusy(false);
    }
  }, []);

  const handleAndroidAction = useCallback(
    async (action: "tap" | "swipe" | "keyevent" | "text" | "refresh", payload?: Record<string, any>) => {
      if (action === "refresh") {
        await fetchAndroidFrame();
        return;
      }
      setAndroidBusy(true);
      try {
        await api.sendDeviceInput({
          action,
          x: payload?.x,
          y: payload?.y,
          endX: payload?.endX,
          endY: payload?.endY,
          text: payload?.text,
          keyevent: payload?.keyevent,
        });
        await new Promise((r) => setTimeout(r, 220));
        await fetchAndroidFrame();
      } catch {}
      setAndroidBusy(false);
    },
    [fetchAndroidFrame]
  );

  // Sync browser preset resize when switching Android/iPhone/Tablet/Web inside Live Browser mode
  useEffect(() => {
    if (surface !== "browser" || !browserState?.active) return;
    void api.interactiveBrowserInput({ action: "resize", preset: mode }).then((res) => {
      if (res?.screenshotBase64) setBrowserState(res);
    }).catch(() => {});
  }, [mode, surface, browserState?.active]);

  // Sequential in-flight-guarded ADB mirror polling while Android Mirror tab is active
  useEffect(() => {
    if (surface !== "android_mirror") return;
    let cancelled = false;
    let timerId: number | null = null;

    const pollLoop = (delayMs: number) => {
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        await fetchAndroidFrame();
        if (!cancelled && androidLiveAuto) {
          pollLoop(900);
        }
      }, delayMs);
    };

    pollLoop(0);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [surface, androidLiveAuto, fetchAndroidFrame]);

  const modeTabs: Array<{ id: DevicePreviewMode; label: string; icon: React.ReactNode }> = [
    { id: "android", label: "Android", icon: <Smartphone className="w-3.5 h-3.5" /> },
    { id: "iphone", label: "iPhone", icon: <Smartphone className="w-3.5 h-3.5" /> },
    { id: "tablet", label: "Tablet", icon: <Tablet className="w-3.5 h-3.5" /> },
    { id: "desktop", label: "Web", icon: <Monitor className="w-3.5 h-3.5" /> },
  ];

  const surfaceTabs: Array<{ id: StudioSurfaceMode; label: string; icon: React.ReactNode }> = [
    { id: "app", label: "App", icon: <AppWindow className="w-3 h-3" /> },
    { id: "browser", label: "Browser", icon: <Globe className="w-3 h-3" /> },
    { id: "android_mirror", label: "ADB Mirror", icon: <Smartphone className="w-3 h-3" /> },
  ];

  const renderSurfaceToolBar = () => {
    if (surface === "browser") {
      return (
        <div className="px-2.5 py-1.5 border-b border-cyber-border/70 bg-[#080e1c] flex flex-col gap-1.5 text-[11px] font-mono shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleBrowserAction("back")}
              className="p-1.5 rounded-lg bg-[#0d1628] border border-white/10 text-slate-300 hover:text-white cursor-pointer"
              title="Back"
            >
              <ArrowLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => void handleBrowserAction("forward")}
              className="p-1.5 rounded-lg bg-[#0d1628] border border-white/10 text-slate-300 hover:text-white cursor-pointer"
              title="Forward"
            >
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => void (browserState?.active ? handleBrowserAction("reload") : handleBrowserStart())}
              className="p-1.5 rounded-lg bg-[#0d1628] border border-white/10 text-slate-300 hover:text-cyan-300 cursor-pointer"
              title="Reload / Launch"
            >
              <RefreshCw className={`w-3 h-3 ${browserBusy ? "animate-spin" : ""}`} />
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (addressInput.trim()) void handleBrowserNavigate(addressInput.trim());
              }}
              className="flex-1 flex items-center bg-[#040812] border border-[#1d2d48] focus-within:border-cyan-400 rounded-lg px-2 py-1"
            >
              <Search className="w-3 h-3 text-cyan-400 mr-1.5 shrink-0" />
              <input
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="Enter URL or Google search..."
                className="flex-1 bg-transparent text-slate-100 outline-none text-[11px]"
              />
            </form>
          </div>
          {browserState?.active && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!typeInput.trim()) return;
                const txt = typeInput;
                setTypeInput("");
                void handleBrowserAction("type", { text: txt, submit: true });
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                value={typeInput}
                onChange={(e) => setTypeInput(e.target.value)}
                placeholder="Click input inside browser & type text here (+ Enter)..."
                className="flex-1 bg-[#040812] border border-white/10 rounded-lg px-2 py-1 text-[10px] text-slate-200 outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 text-[10px] font-bold cursor-pointer flex items-center gap-1"
              >
                <Send className="w-2.5 h-2.5" />
                <span>Send</span>
              </button>
            </form>
          )}
        </div>
      );
    }

    if (surface === "android_mirror") {
      return (
        <div className="px-2.5 py-1.5 border-b border-cyber-border/70 bg-[#080e1c] flex items-center gap-1.5 text-[10px] font-mono shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => void fetchAndroidFrame()}
            className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 cursor-pointer flex items-center gap-1"
          >
            <RefreshCw className={`w-3 h-3 ${androidBusy ? "animate-spin" : ""}`} />
            <span>Snap</span>
          </button>
          <button
            type="button"
            onClick={() => setAndroidLiveAuto((prev) => !prev)}
            className={`px-2 py-1 rounded-lg border cursor-pointer ${
              androidLiveAuto
                ? "bg-cyan-500/15 border-cyan-400/40 text-cyan-200"
                : "bg-[#0d1628] border-white/10 text-slate-400"
            }`}
          >
            {androidLiveAuto ? "Live ON" : "Paused"}
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!androidTextInput.trim()) return;
              const txt = androidTextInput;
              setAndroidTextInput("");
              void handleAndroidAction("text", { text: txt });
            }}
            className="flex-1 flex items-center gap-1 min-w-[140px]"
          >
            <input
              type="text"
              value={androidTextInput}
              onChange={(e) => setAndroidTextInput(e.target.value)}
              placeholder="Send text to Android field..."
              className="flex-1 bg-[#040812] border border-white/10 rounded-lg px-2 py-1 text-slate-200 outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 cursor-pointer"
            >
              Type
            </button>
          </form>
        </div>
      );
    }

    return null;
  };

  return (
    <>
      <div className="w-full h-full flex flex-col overflow-hidden bg-[#070b16]">
        {/* Device + Interactive Surface Switcher Header */}
        <div className="px-2.5 py-2 border-b border-cyber-border/70 bg-[#090f1f] flex items-center justify-between gap-1.5 text-xs font-mono shrink-0 flex-wrap">
          <div className="flex items-center bg-[#060a14] border border-[#1a2840] rounded-xl p-0.5 overflow-x-auto">
            {modeTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeMode(t.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer flex items-center space-x-1 whitespace-nowrap ${
                  mode === t.id
                    ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <div className="flex items-center bg-[#060a14] border border-[#1a2840] rounded-xl p-0.5">
              {surfaceTabs.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSurface(s.id);
                    if (s.id === "android_mirror") onChangeMode("android");
                    if (s.id === "browser" && !browserState?.active) void handleBrowserStart();
                  }}
                  className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                    surface === s.id
                      ? "bg-cyan-500/25 border border-cyan-400/50 text-cyan-200"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {s.icon}
                  <span>{s.label}</span>
                </button>
              ))}
            </div>

            {surface === "app" && (
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="p-1.5 rounded-lg bg-[#0c1424] border border-white/10 text-slate-300 hover:text-cyan-300 cursor-pointer"
                title="Reload App Preview"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setPopOutOpen(true)}
              className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-[11px] font-semibold flex items-center space-x-1 cursor-pointer shrink-0"
              title="Pop out Virtual Device Studio to full screen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Pop-Out</span>
            </button>
          </div>
        </div>

        {renderSurfaceToolBar()}

        {/* Auto-Scaled Device Canvas */}
        <div className="flex-1 min-h-0 overflow-hidden">
          <ScaledViewportCanvas
            surface={surface}
            htmlContent={enhancedHtml}
            previewKey={`${previewKey}-${reloadNonce}`}
            mode={mode}
            targetAndroidApi={targetAndroidApi}
            projectTitle={projectTitle}
            browserState={browserState}
            browserBusy={browserBusy}
            onBrowserAction={handleBrowserAction}
            onBrowserStart={() => void handleBrowserStart()}
            androidFrame={androidFrame}
            androidBusy={androidBusy}
            onAndroidAction={handleAndroidAction}
          />
        </div>
      </div>

      {/* Pop-Out Fullscreen Device Studio Modal */}
      {popOutOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col p-3 sm:p-5 animate-fade-in">
          <div className="flex items-center justify-between pb-3 border-b border-white/10 shrink-0 gap-3 flex-wrap">
            <div className="flex items-center space-x-3 flex-wrap gap-y-1">
              <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-mono text-xs font-bold">
                Virtual Device Studio — {projectTitle || "Live App"}
              </span>
              {mode === "android" && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px]">
                  {apiToAndroidLabel(targetAndroidApi)} (API {targetAndroidApi})
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-[#091120] border border-white/15 rounded-xl p-0.5 font-mono">
                {surfaceTabs.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSurface(s.id);
                      if (s.id === "android_mirror") onChangeMode("android");
                      if (s.id === "browser" && !browserState?.active) void handleBrowserStart();
                    }}
                    className={`px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1 ${
                      surface === s.id ? "bg-cyan-500/25 text-cyan-200" : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {s.icon}
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center bg-[#091120] border border-white/15 rounded-xl p-0.5 font-mono">
                {modeTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeMode(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer flex items-center space-x-1 ${
                      mode === t.id
                        ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPopOutOpen(false)}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-mono text-xs flex items-center space-x-1.5 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Dock</span>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {renderSurfaceToolBar()}

          <div className="flex-1 min-h-0 mt-3 rounded-2xl border border-white/10 overflow-hidden bg-[#04070f]">
            <ScaledViewportCanvas
              surface={surface}
              htmlContent={enhancedHtml}
              previewKey={`pop-${previewKey}-${reloadNonce}`}
              mode={mode}
              targetAndroidApi={targetAndroidApi}
              projectTitle={projectTitle}
              browserState={browserState}
              browserBusy={browserBusy}
              onBrowserAction={handleBrowserAction}
              onBrowserStart={() => void handleBrowserStart()}
              androidFrame={androidFrame}
              androidBusy={androidBusy}
              onAndroidAction={handleAndroidAction}
            />
          </div>
        </div>
      )}
    </>
  );
};
