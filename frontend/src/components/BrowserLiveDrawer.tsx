import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  Globe,
  RefreshCw,
  Monitor,
  Smartphone,
  MousePointerClick,
  Terminal,
  AlertTriangle,
  Power,
  Loader2,
  Play,
} from "lucide-react";
import { api, type BrowserSnapshotState } from "../lib/api";

interface BrowserLiveDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BrowserLiveDrawer: React.FC<BrowserLiveDrawerProps> = ({ isOpen, onClose }) => {
  const [state, setState] = useState<BrowserSnapshotState | null>(null);
  const [urlInput, setUrlInput] = useState("https://example.com");
  const [viewportMode, setViewportMode] = useState<"desktop" | "mobile">("desktop");
  const [loading, setLoading] = useState(false);
  const [actionType, setActionType] = useState<"click" | "fill" | "press" | "scroll" | "extract">("click");
  const [selectorInput, setSelectorInput] = useState("");
  const [valueInput, setValueInput] = useState("");
  const [panelTab, setPanelTab] = useState<"elements" | "console">("elements");

  const fetchState = useCallback(async () => {
    try {
      const s = await api.browserState();
      setState(s);
      if (s?.url) setUrlInput(s.url);
    } catch {}
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const syncBrowser = () => {
      api
        .browserState()
        .then((s) => {
          if (!active) return;
          setState(s);
          if (s?.url) setUrlInput(s.url);
        })
        .catch(() => {});
    };

    const kick = setTimeout(syncBrowser, 0);
    const onBrowserUpdate = (e: Event) => {
      const detail = (e as CustomEvent<BrowserSnapshotState>).detail;
      if (detail) {
        setState((prev) => ({ ...(prev || {}), ...detail }));
        if (detail.url) setUrlInput(detail.url);
      }
    };
    window.addEventListener("steve:browser-updated", onBrowserUpdate);
    const interval = setInterval(syncBrowser, 4500);
    return () => {
      active = false;
      clearTimeout(kick);
      window.removeEventListener("steve:browser-updated", onBrowserUpdate);
      clearInterval(interval);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleNavigate = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = urlInput.trim();
    if (!target) return;
    setLoading(true);
    try {
      const res = await api.browserNavigate({
        url: /^https?:\/\//i.test(target) ? target : `https://${target}`,
        viewport: viewportMode === "mobile" ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      });
      setState(res);
      if (res.url) setUrlInput(res.url);
    } catch (err: any) {
      setState((prev) => ({ ...(prev || {}), error: err?.message || "Navigation failed" }));
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.browserAct({
        action: actionType,
        selector: selectorInput.trim() || undefined,
        value: valueInput,
      });
      setState(res);
    } catch (err: any) {
      setState((prev) => ({ ...(prev || {}), error: err?.message || "Browser action failed" }));
    } finally {
      setLoading(false);
    }
  };

  const handleCloseBrowser = async () => {
    setLoading(true);
    try {
      await api.browserClose();
      setState((prev) => (prev ? { ...prev, active: false, screenshotBase64: "", driver: "closed" } : null));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end"
      role="dialog"
      aria-label="Live Chrome Browser Inspector"
    >
      <div className="w-full max-w-4xl h-[100dvh] bg-[#060a15] border-l border-cyan-500/30 flex flex-col overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-white/10 bg-[#090f20] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-400">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-white font-mono truncate">
                Steve Live Chrome Vision &amp; QA
              </h2>
              <p className="text-[10px] font-mono text-slate-400 truncate">
                {state?.driver ? `Driver: ${state.driver}` : "Standby — triggers automatically or via URL bar"}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewportMode((m) => (m === "desktop" ? "mobile" : "desktop"))}
              className="p-2 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-cyan-300 text-xs font-mono flex items-center space-x-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Toggle Desktop / Mobile Viewport"
            >
              {viewportMode === "mobile" ? <Smartphone className="w-3.5 h-3.5" /> : <Monitor className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{viewportMode === "mobile" ? "Mobile" : "Desktop"}</span>
            </button>
            <button
              type="button"
              onClick={fetchState}
              className="p-2 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-white cursor-pointer focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Refresh Browser Frame"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
            </button>
            <button
              type="button"
              onClick={handleCloseBrowser}
              className="p-2 rounded-lg border border-rose-500/30 bg-rose-950/30 text-rose-300 hover:bg-rose-900/50 cursor-pointer focus-visible:ring-2 focus-visible:ring-rose-400"
              title="Reset / Close Browser Session"
            >
              <Power className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white cursor-pointer focus-visible:ring-2 focus-visible:ring-cyan-400"
              aria-label="Close Live Browser"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Bar */}
        <form onSubmit={handleNavigate} className="px-4 py-2.5 border-b border-white/10 bg-[#070c19] flex flex-wrap gap-2 shrink-0">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com"
            className="flex-1 min-w-[200px] bg-[#040811] border border-[#1b2944] focus:border-cyan-400 rounded-xl px-3 py-1.5 text-sm sm:text-xs font-mono text-slate-100 outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold text-xs font-mono flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>Open URL</span>
          </button>
        </form>

        {/* Quick Interactive Controller */}
        <form onSubmit={handleAction} className="px-4 py-2 border-b border-white/10 bg-[#050914] flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={actionType}
            onChange={(e) => setActionType(e.target.value as any)}
            className="bg-[#0b1322] border border-[#1d2e4c] text-cyan-300 rounded-lg px-2 py-1 text-xs font-mono outline-none"
          >
            <option value="click">Click</option>
            <option value="fill">Fill Input</option>
            <option value="press">Press Key</option>
            <option value="scroll">Scroll</option>
            <option value="extract">Extract Text</option>
          </select>
          <input
            type="text"
            value={selectorInput}
            onChange={(e) => setSelectorInput(e.target.value)}
            placeholder="CSS selector (#btn, input[name='q'])"
            className="flex-1 min-w-[140px] bg-[#040811] border border-[#1b2944] rounded-lg px-2.5 py-1 text-xs font-mono text-slate-200 outline-none"
          />
          <input
            type="text"
            value={valueInput}
            onChange={(e) => setValueInput(e.target.value)}
            placeholder="Value / Text / px"
            className="w-36 bg-[#040811] border border-[#1b2944] rounded-lg px-2.5 py-1 text-xs font-mono text-slate-200 outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-3 py-1 rounded-lg bg-purple-600/30 border border-purple-500/40 text-purple-200 hover:bg-purple-600/40 text-xs font-mono flex items-center space-x-1 cursor-pointer disabled:opacity-50"
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            <span>Run Action</span>
          </button>
        </form>

        {/* Body Split: Screenshot Stage + Console/Elements */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 flex flex-col gap-2">
            {state?.error && (
              <div className="p-2.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 text-xs font-mono flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{state.error}</span>
              </div>
            )}
            <div className="flex-1 min-h-[260px] rounded-2xl border border-white/10 bg-[#03060c] flex items-center justify-center overflow-hidden p-2">
              {state?.screenshotBase64 ? (
                <img
                  src={state.screenshotBase64}
                  alt={state.title || "Live Chrome frame"}
                  className="max-w-full max-h-[60vh] object-contain rounded-lg border border-white/5"
                />
              ) : (
                <div className="text-center p-6 space-y-2 max-w-md">
                  <Globe className="w-10 h-10 text-cyan-500/40 mx-auto" />
                  <p className="text-xs font-mono text-slate-300">
                    {state?.domSummary
                      ? `Edge Inspector Text Preview (${state.title || state.url}):`
                      : "Enter any URL above or ask Steve in Chat to inspect/test a web app in Chrome."}
                  </p>
                  {state?.domSummary && (
                    <p className="text-[11px] text-slate-400 bg-[#080f1d] p-3 rounded-xl border border-white/5 text-left max-h-48 overflow-y-auto">
                      {state.domSummary}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Interactive Elements & Console Logs */}
          <div className="flex flex-col rounded-2xl border border-white/10 bg-[#080e1c] overflow-hidden min-h-[220px]">
            <div className="flex border-b border-white/10 text-xs font-mono">
              <button
                type="button"
                onClick={() => setPanelTab("elements")}
                className={`flex-1 py-2 font-bold cursor-pointer ${
                  panelTab === "elements" ? "text-cyan-300 bg-cyan-950/30 border-b-2 border-cyan-400" : "text-slate-400"
                }`}
              >
                Elements ({state?.interactiveElements?.length || 0})
              </button>
              <button
                type="button"
                onClick={() => setPanelTab("console")}
                className={`flex-1 py-2 font-bold cursor-pointer flex items-center justify-center space-x-1 ${
                  panelTab === "console" ? "text-emerald-300 bg-emerald-950/30 border-b-2 border-emerald-400" : "text-slate-400"
                }`}
              >
                <Terminal className="w-3 h-3" />
                <span>Console ({(state?.consoleErrors?.length || 0) + (state?.consoleLogs?.length || 0)})</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 text-[11px] font-mono">
              {panelTab === "elements" ? (
                (state?.interactiveElements || []).length === 0 ? (
                  <p className="text-slate-500 p-2">No interactive elements captured yet.</p>
                ) : (
                  (state?.interactiveElements || []).map((el, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectorInput(el.selector)}
                      className="w-full text-left p-2 rounded-lg bg-[#050914] hover:bg-[#0d172c] border border-white/5 space-y-0.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-cyan-300">
                        <span className="truncate font-bold">{el.selector}</span>
                        <span className="text-[9px] text-slate-500 uppercase ml-1">{el.tag}</span>
                      </div>
                      {(el.text || el.placeholder) && (
                        <div className="text-[10px] text-slate-400 truncate">
                          {el.text || el.placeholder}
                        </div>
                      )}
                    </button>
                  ))
                )
              ) : (
                <>
                  {(state?.consoleErrors || []).map((err, idx) => (
                    <div key={`err-${idx}`} className="p-2 rounded bg-rose-950/40 border border-rose-500/30 text-rose-300">
                      {err}
                    </div>
                  ))}
                  {(state?.consoleLogs || []).map((log, idx) => (
                    <div key={`log-${idx}`} className="p-1.5 rounded bg-[#050914] text-slate-300">
                      [{log.type}] {log.text}
                    </div>
                  ))}
                  {!(state?.consoleErrors?.length || state?.consoleLogs?.length) && (
                    <p className="text-slate-500 p-2">Zero console errors or logs captured.</p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
