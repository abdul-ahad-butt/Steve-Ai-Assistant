import React, { useState, useEffect } from "react";
import {
  Brain,
  Cpu,
  Check,
  AlertCircle,
  Loader2,
  X,
  Zap,
  Globe,
  HardDrive,
} from "lucide-react";
import {
  api,
  describeBrainRuntimeMode,
  type BrainEndpointTelemetry,
} from "../lib/api";

interface BrainConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEndpointsUpdated?: () => void;
}

export const BrainConfigModal: React.FC<BrainConfigModalProps> = ({
  isOpen,
  onClose,
  onEndpointsUpdated,
}) => {
  const [colabUrl, setColabUrl] = useState<string>("https://supplemental-admit-rough-downloads.trycloudflare.com");
  const [engineUrl, setEngineUrl] = useState<string>("");

  const [testingBrain1, setTestingBrain1] = useState(false);
  const [testResult1, setTestResult1] = useState<{ online: boolean; latencyMs?: number; error?: string } | null>(null);

  const [testingBrain2, setTestingBrain2] = useState(false);
  const [testResult2, setTestResult2] = useState<{ online: boolean; latencyMs?: number; error?: string } | null>(null);
  const [secondaryBrainTelemetry, setSecondaryBrainTelemetry] = useState<BrainEndpointTelemetry | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Load existing endpoints & runtime mode on open
  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    Promise.all([
      api.getEngineConfig().catch(() => null),
      api.getLiveBrainStatus(true).catch(() => null),
    ]).then(([cfg, live]) => {
      if (!active) return;
      setSaveSuccess(null);
      setSaveError(null);
      setTestResult1(null);
      setTestResult2(null);
      if (cfg?.colabApiUrl) setColabUrl(cfg.colabApiUrl);
      if (cfg?.engineUrl || cfg?.tunnelUrl) setEngineUrl(cfg.engineUrl || cfg.tunnelUrl);
      if (live?.secondaryBrain) setSecondaryBrainTelemetry(live.secondaryBrain);
    });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Test Brain 1 (Colab Qwythos-9B)
  const handleTestBrain1 = async () => {
    const trimmed = colabUrl.trim();
    if (!trimmed) return;
    setTestingBrain1(true);
    setTestResult1(null);
    try {
      const res = await api.testBrainEndpoint(trimmed);
      setTestResult1(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestResult1({ online: false, error: msg });
    } finally {
      setTestingBrain1(false);
    }
  };

  // Test Brain 2 (Local Gemma-12B via Edge Tunnel — zero browser loopback fetches)
  const handleTestBrain2 = async () => {
    const trimmed = engineUrl.trim();
    if (!trimmed) return;
    setTestingBrain2(true);
    setTestResult2(null);
    try {
      if (trimmed.includes("127.0.0.1") || trimmed.includes("localhost")) {
        setTestResult2({
          online: false,
          error: "Paste your Cloudflare Tunnel URL (https://xxxx.trycloudflare.com); laptop engine auto-registers on boot.",
        });
      } else {
        const res = await api.testBrainEndpoint(trimmed);
        setTestResult2(res);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestResult2({ online: false, error: msg });
    } finally {
      setTestingBrain2(false);
    }
  };

  // Save & Activate Globally
  const handleSaveAll = async () => {
    setSaving(true);
    setSaveSuccess(null);
    setSaveError(null);
    try {
      await api.updateBrainEndpoints({
        colabApiUrl: colabUrl.trim(),
        engineApiUrl: engineUrl.trim(),
      });
      setSaveSuccess("Brain endpoints saved & activated globally across D1 and Edge cache!");
      onEndpointsUpdated?.();
      setTimeout(() => {
        setSaveSuccess(null);
        onClose();
      }, 1500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveError(`Failed to save endpoints: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-2xl bg-[#090e1a] border border-cyan-500/40 rounded-2xl shadow-[0_0_50px_rgba(0,240,255,0.2)] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-cyber-border bg-[#0b1324]/80">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-purple-950/80 border border-purple-500/50 text-purple-300 shadow-glow-purple">
              <Brain className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white font-mono flex items-center space-x-2">
                <span>Brain Endpoint Manager</span>
                <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
                  Dual-Brain Live Sync
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Configure, test, and activate your frontier Colab GPU and local engine URLs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-cyber-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6 overflow-y-auto">
          {/* Success / Error Banners */}
          {saveSuccess && (
            <div className="p-3 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 text-xs font-mono flex items-center space-x-2 animate-fade-in">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{saveSuccess}</span>
            </div>
          )}
          {saveError && (
            <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-300 text-xs font-mono flex items-center space-x-2 animate-fade-in">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {/* Brain 1: Colab Qwythos-9B Section */}
          <div className="glass-panel p-4 rounded-xl border border-purple-500/40 space-y-3 bg-[#0d1424]">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Brain className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-bold text-purple-200 uppercase tracking-wider font-mono">
                  Brain 1: Primary Frontier Mind (Colab Qwythos-9B)
                </span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950/70 border border-purple-500/30 text-purple-300">
                1M Context • 4-bit T4 GPU
              </span>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Paste your active Google Colab Cloudflare tunnel URL. Auto-syncs via Colab webhook or update manually anytime:
            </p>

            <div className="space-y-2">
              <div className="flex items-center space-x-2">
                <div className="flex-1 flex items-center bg-[#060a14] border border-[#1e2d44] focus-within:border-purple-500/70 rounded-xl px-3 py-2 shadow-inner">
                  <Globe className="w-4 h-4 text-purple-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={colabUrl}
                    onChange={(e) => setColabUrl(e.target.value)}
                    placeholder="https://supplemental-admit-rough-downloads.trycloudflare.com"
                    className="w-full bg-transparent text-xs text-purple-200 placeholder-slate-600 outline-none font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleTestBrain1}
                  disabled={testingBrain1 || !colabUrl.trim()}
                  className="px-3.5 py-2 rounded-xl bg-purple-950/80 hover:bg-purple-900 border border-purple-500/40 text-purple-300 font-semibold text-xs font-mono flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {testingBrain1 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  <span>{testingBrain1 ? "Pinging..." : "Test"}</span>
                </button>
              </div>

              {testResult1 && (
                <div className={`p-2 rounded-lg text-[11px] font-mono flex items-center space-x-1.5 ${
                  testResult1.online
                    ? "bg-emerald-950/60 border border-emerald-500/40 text-emerald-300"
                    : "bg-rose-950/60 border border-rose-500/40 text-rose-300"
                }`}>
                  <span className={`w-2 h-2 rounded-full ${testResult1.online ? "bg-emerald-400" : "bg-rose-500"}`} />
                  <span>
                    {testResult1.online
                      ? `Connected — Qwythos-9B-Claude-Mythos (${testResult1.latencyMs ?? 0}ms)`
                      : `Unreachable: ${testResult1.error || "Connection timed out"}`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Brain 2: Local Gemma-12B Section */}
          <div className="glass-panel p-4 rounded-xl border border-emerald-500/40 space-y-3 bg-[#0d1424]">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Cpu className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold text-emerald-200 uppercase tracking-wider font-mono">
                  Brain 2: Secondary Core ({secondaryBrainTelemetry?.model || "Qwen2.5-Coder-7B"})
                </span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/30 text-emerald-300">
                E:\Ollama Uncensored Local Core
              </span>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Your laptop engine (<code>wake_gemma_brain2.py</code>) automatically registers its Cloudflare Tunnel URL here on startup, or paste it manually:
            </p>

            {secondaryBrainTelemetry && (() => {
              const rtInfo = describeBrainRuntimeMode(secondaryBrainTelemetry);
              if (rtInfo.mode === "real_llm") {
                return (
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-mono px-2.5 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/45 text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>{rtInfo.badgeText}</span>
                  </div>
                );
              }
              if (rtInfo.noticeText) {
                return (
                  <div className="text-[11px] font-mono px-2.5 py-2 rounded-lg bg-amber-950/60 border border-amber-500/45 text-amber-200 leading-relaxed">
                    {rtInfo.noticeText}
                  </div>
                );
              }
              return null;
            })()}

            <div className="space-y-2">
              <div className="flex items-center space-x-2">
                <div className="flex-1 flex items-center bg-[#060a14] border border-[#1e2d44] focus-within:border-emerald-500/70 rounded-xl px-3 py-2 shadow-inner">
                  <HardDrive className="w-4 h-4 text-emerald-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={engineUrl}
                    onChange={(e) => setEngineUrl(e.target.value)}
                    placeholder="https://xxxx.trycloudflare.com"
                    className="w-full bg-transparent text-xs text-emerald-200 placeholder-slate-600 outline-none font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleTestBrain2}
                  disabled={testingBrain2 || !engineUrl.trim()}
                  className="px-3.5 py-2 rounded-xl bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 font-semibold text-xs font-mono flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {testingBrain2 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  <span>{testingBrain2 ? "Pinging..." : "Test"}</span>
                </button>
              </div>

              {testResult2 && (
                <div className={`p-2 rounded-lg text-[11px] font-mono flex items-center space-x-1.5 ${
                  testResult2.online
                    ? "bg-emerald-950/60 border border-emerald-500/40 text-emerald-300"
                    : "bg-rose-950/60 border border-rose-500/40 text-rose-300"
                }`}>
                  <span className={`w-2 h-2 rounded-full ${testResult2.online ? "bg-emerald-400" : "bg-rose-500"}`} />
                  <span>
                    {testResult2.online
                      ? `Connected — ${secondaryBrainTelemetry?.model || "Qwen2.5-Coder-7B"} (${testResult2.latencyMs ?? 0}ms)`
                      : `Unreachable: ${testResult2.error || "Verify E:\\Ollama + engine/app.py tunnel is running"}`}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-cyber-border bg-[#0b1324]/80">
          <span className="text-[11px] font-mono text-slate-400">
            Changes persist to Cloudflare D1 with instant global activation.
          </span>
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-300 hover:text-white text-xs font-mono font-medium transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-white text-xs font-mono font-bold flex items-center space-x-1.5 transition-all shadow-glow-purple cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{saving ? "Saving Globally..." : "Save & Activate Globally"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
