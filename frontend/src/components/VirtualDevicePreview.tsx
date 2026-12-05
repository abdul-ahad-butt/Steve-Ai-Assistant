import React, { useEffect, useRef, useState } from "react";
import { Smartphone, Tablet, Monitor, Maximize2, Minimize2, X, Wifi, Battery, Signal } from "lucide-react";

export type DevicePreviewMode = "android" | "iphone" | "tablet" | "desktop";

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

const apiToAndroidLabel = (api = 36) => {
  if (api === 31) return "Android 12";
  if (api === 32) return "Android 12L";
  if (api === 33) return "Android 13";
  if (api === 34) return "Android 14";
  if (api === 35) return "Android 15";
  return "Android 16";
};

interface ScaledViewportCanvasProps {
  htmlContent: string;
  previewKey: string;
  mode: DevicePreviewMode;
  targetAndroidApi: number;
  projectTitle?: string;
}

const ScaledViewportCanvas: React.FC<ScaledViewportCanvasProps> = ({
  htmlContent,
  previewKey,
  mode,
  targetAndroidApi,
  projectTitle,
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
          {/* Desktop Chrome Bar */}
          <div className="h-7 px-3 bg-[#0c1322] border-b border-white/10 flex items-center justify-between text-[10px] font-mono text-slate-400 shrink-0">
            <div className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            </div>
            <span className="px-2.5 py-0.5 rounded bg-black/40 border border-white/5 truncate max-w-[260px]">
              https://preview.steve.local/{encodeURIComponent(projectTitle || "app")}
            </span>
            <span className="text-cyan-400">Desktop</span>
          </div>
          <iframe
            key={`desktop-${previewKey}`}
            title="Desktop Web Preview"
            srcDoc={htmlContent}
            sandbox="allow-scripts allow-forms allow-modals"
            className="w-full flex-1 border-none bg-[#070b14]"
          />
        </div>
      </div>
    );
  }

  const spec = DEVICE_SPECS[mode];
  const outerW = spec.width + spec.bezelPadX;
  const outerH = spec.height + spec.bezelPadY;
  const availW = Math.max(200, boxSize.w - 20);
  const availH = Math.max(240, boxSize.h - 20);
  const scale = Math.min(availW / outerW, availH / outerH, 1);

  return (
    <div
      ref={containerRef}
      className="w-full h-full flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(6,182,212,0.09),_transparent_58%),_#04070f]"
    >
      {/* Scaled Wrapper Box matching visual bounds cleanly so flex centering NEVER clips top/bottom */}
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
          {/* Side Power / Volume Hardware Accents */}
          <div className="absolute -right-[3px] top-28 w-[3px] h-14 rounded-r bg-slate-500/70 pointer-events-none" />
          <div className="absolute -left-[3px] top-24 w-[3px] h-10 rounded-l bg-slate-500/70 pointer-events-none" />
          <div className="absolute -left-[3px] top-36 w-[3px] h-10 rounded-l bg-slate-500/70 pointer-events-none" />

          {/* Screen Inner Frame */}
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
                    {apiToAndroidLabel(targetAndroidApi)}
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

            {/* Sandbox Preview */}
            <iframe
              key={`${mode}-${previewKey}`}
              title={`${mode} Virtual Emulator`}
              srcDoc={htmlContent}
              sandbox="allow-scripts allow-forms allow-modals"
              className="w-full flex-1 border-none bg-[#070b14]"
            />

            {/* Bottom System Navigation Pill */}
            <div className="h-5 bg-[#070b14]/95 flex items-center justify-center shrink-0 pointer-events-none">
              <span className="w-28 h-1 rounded-full bg-white/35" />
            </div>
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

  const modeTabs: Array<{ id: DevicePreviewMode; label: string; icon: React.ReactNode }> = [
    { id: "android", label: "Android", icon: <Smartphone className="w-3.5 h-3.5" /> },
    { id: "iphone", label: "iPhone", icon: <Smartphone className="w-3.5 h-3.5" /> },
    { id: "tablet", label: "Tablet", icon: <Tablet className="w-3.5 h-3.5" /> },
    { id: "desktop", label: "Web", icon: <Monitor className="w-3.5 h-3.5" /> },
  ];

  return (
    <>
      <div className="w-full h-full flex flex-col overflow-hidden bg-[#070b16]">
        {/* Device Switcher Header */}
        <div className="px-3 py-2 border-b border-cyber-border/70 bg-[#090f1f] flex items-center justify-between gap-2 text-xs font-mono shrink-0">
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

          <button
            type="button"
            onClick={() => setPopOutOpen(true)}
            className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-[11px] font-semibold flex items-center space-x-1 cursor-pointer shrink-0"
            title="Pop out Virtual Device Studio to full screen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pop-Out</span>
          </button>
        </div>

        {/* Auto-Scaled Device Canvas */}
        <div className="flex-1 min-h-0 overflow-hidden">
          <ScaledViewportCanvas
            htmlContent={htmlContent}
            previewKey={previewKey}
            mode={mode}
            targetAndroidApi={targetAndroidApi}
            projectTitle={projectTitle}
          />
        </div>
      </div>

      {/* Pop-Out Fullscreen Device Studio Modal */}
      {popOutOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col p-3 sm:p-5 animate-fade-in">
          <div className="flex items-center justify-between pb-3 border-b border-white/10 shrink-0 gap-3 flex-wrap">
            <div className="flex items-center space-x-3">
              <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-mono text-xs font-bold">
                Virtual Device Studio — {projectTitle || "Live App"}
              </span>
              {mode === "android" && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px]">
                  {apiToAndroidLabel(targetAndroidApi)} (API {targetAndroidApi})
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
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

          <div className="flex-1 min-h-0 mt-3 rounded-2xl border border-white/10 overflow-hidden bg-[#04070f]">
            <ScaledViewportCanvas
              htmlContent={htmlContent}
              previewKey={`pop-${previewKey}`}
              mode={mode}
              targetAndroidApi={targetAndroidApi}
              projectTitle={projectTitle}
            />
          </div>
        </div>
      )}
    </>
  );
};
