import { useState, useEffect } from "react";
import {
  Terminal,
  Check,
  Copy,
  X,
  Wifi,
  RefreshCw,
  Cpu,
  Link2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { api } from "../lib/api";
import type { EngineHealthResponse } from "../lib/api";

interface TunnelModalProps {
  isOpen: boolean;
  onClose: () => void;
  engineHealth: EngineHealthResponse | null;
  onHealthUpdate: (health: EngineHealthResponse) => void;
}

export function TunnelModal({
  isOpen,
  onClose,
  engineHealth,
  onHealthUpdate,
}: TunnelModalProps) {
  const [tunnelUrlInput, setTunnelUrlInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  // Fetch current config when opening
  useEffect(() => {
    if (!isOpen) return;

    // Pre-fill input if there is already a configured tunnel URL
    api
      .getEngineConfig()
      .then((cfg) => {
        if (cfg?.tunnelUrl && !cfg.tunnelUrl.includes("127.0.0.1")) {
          setTunnelUrlInput(cfg.tunnelUrl);
        }
      })
      .catch(() => {});

    // Also run an immediate health check
    checkHealth();
  }, [isOpen]);

  // Live health polling while modal is open and offline
  useEffect(() => {
    if (!isOpen) return;
    if (engineHealth?.status === "online") return;

    const interval = setInterval(async () => {
      try {
        const res = await api.getEngineHealth();
        if (res.status === "online") {
          onHealthUpdate(res);
          setFeedback({
            type: "success",
            message: `Engine connected! Latency: ${res.latencyMs || 0}ms`,
          });
        }
      } catch {
        // Still waiting for engine
      }
    }, 4000);

    return () => clearInterval(interval);
  }, [isOpen, engineHealth?.status]);

  if (!isOpen) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const checkHealth = async () => {
    setTesting(true);
    try {
      const res = await api.getEngineHealth();
      onHealthUpdate(res);
      if (res.status === "online") {
        setFeedback({
          type: "success",
          message: `Local engine is online and responding! Latency: ${res.latencyMs || 0}ms`,
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Engine offline. Please start start_steve.bat and save your tunnel URL.",
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({
        type: "error",
        message: `Connection test failed: ${msg}`,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveAndConnect = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const rawUrl = tunnelUrlInput.trim();
    if (!rawUrl) {
      setFeedback({
        type: "error",
        message: "Please enter your Cloudflare Tunnel URL (e.g. https://xxx.trycloudflare.com).",
      });
      return;
    }

    setSaving(true);
    setFeedback({ type: "info", message: "Updating Edge configuration and verifying connection..." });

    try {
      const res = await api.updateEngineConfig(rawUrl);
      if (res.health?.online) {
        const onlineHealth: EngineHealthResponse = {
          status: "online",
          connected: true,
          online: true,
          engineUrl: res.tunnelUrl,
          latencyMs: res.health.latencyMs,
          model: "Gemma-4-12b-it",
        };
        onHealthUpdate(onlineHealth);
        setFeedback({
          type: "success",
          message: `Connected successfully! Engine responded in ${res.health.latencyMs}ms.`,
        });
      } else {
        // Saved, now ping health route to confirm
        const health = await api.getEngineHealth();
        onHealthUpdate(health);
        if (health.status === "online") {
          setFeedback({
            type: "success",
            message: `Connected successfully! Engine is active (${health.latencyMs}ms).`,
          });
        } else {
          setFeedback({
            type: "info",
            message: "Tunnel URL saved! Waiting for local engine response...",
          });
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({
        type: "error",
        message: `Failed to save tunnel URL: ${msg}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const isOnline = engineHealth?.status === "online";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="glass-panel w-full max-w-2xl rounded-2xl border border-cyber-border shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-cyber-900/95 px-6 py-4 border-b border-cyber-border flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Terminal className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-bold text-white">Bridge Cloudflare to Local Gemma Engine</h2>
              <p className="text-[11px] font-mono text-slate-400">
                1-Click Engine Launcher & In-Dashboard Cloudflare Tunnel Connector
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-cyber-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 overflow-y-auto font-mono text-xs flex-1">
          {/* Live Status Pill Card */}
          <div
            className={`p-4 rounded-xl border flex items-center justify-between transition-all ${
              isOnline
                ? "bg-emerald-950/40 border-emerald-500/50 text-emerald-300 shadow-glow-sm"
                : "bg-amber-950/30 border-amber-500/40 text-amber-200"
            }`}
          >
            <div className="flex items-center space-x-3">
              <span
                className={`w-3.5 h-3.5 rounded-full flex items-center justify-center ${
                  isOnline ? "bg-emerald-400 animate-pulse shadow-glow-cyan" : "bg-amber-500 animate-pulse"
                }`}
              />
              <div>
                <div className="font-bold text-sm flex items-center space-x-2">
                  <span>{isOnline ? "● Local Engine Connected" : "○ Local Gemma Engine Offline"}</span>
                  {isOnline && <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">Ready</span>}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Target Gateway: <span className="text-cyan-300 break-all">{engineHealth?.engineUrl || "http://127.0.0.1:8000"}</span>
                  {engineHealth?.latencyMs ? ` (${engineHealth.latencyMs}ms latency)` : ""}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={checkHealth}
              disabled={testing || saving}
              className="px-3 py-1.5 rounded-lg bg-cyber-900 border border-cyber-border text-slate-300 hover:text-white flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? "animate-spin text-cyan-400" : ""}`} />
              <span>{testing ? "Testing..." : "Test Ping"}</span>
            </button>
          </div>

          {/* Feedback Alert if present */}
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center space-x-2 animate-fade-in ${
                feedback.type === "success"
                  ? "bg-emerald-950/50 border-emerald-500/50 text-emerald-200"
                  : feedback.type === "error"
                  ? "bg-rose-950/50 border-rose-500/50 text-rose-200"
                  : "bg-cyan-950/50 border-cyan-500/50 text-cyan-200"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              ) : feedback.type === "error" ? (
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              ) : (
                <RefreshCw className="w-4 h-4 text-cyan-400 animate-spin flex-shrink-0" />
              )}
              <span className="leading-snug">{feedback.message}</span>
            </div>
          )}

          {/* Why Tunnel is Needed info pill */}
          <div className="p-3.5 rounded-xl bg-cyber-900/70 border border-cyber-border/70 space-y-1.5">
            <div className="text-cyan-300 font-bold flex items-center space-x-2">
              <Wifi className="w-4 h-4" />
              <span>Why Cloudflare Needs a Tunnel</span>
            </div>
            <p className="text-slate-300 leading-relaxed font-sans text-xs">
              Your website is live on the internet (<code>steve-ai-assistant.pages.dev</code>), but your Gemma-4-12b-it model runs on your computer (<code>127.0.0.1:8000</code>). Cloudflare’s cloud servers cannot reach your computer’s localhost without a secure outward tunnel.
            </p>
          </div>

          {/* 2-Step Rapid Setup */}
          <div className="space-y-4">
            <div className="text-slate-200 font-bold uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
              <span>Fast 2-Step Connection:</span>
            </div>

            {/* Step 1: 1-Click Launcher */}
            <div className="p-4 rounded-xl bg-cyber-950 border border-cyber-border space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs text-white font-bold flex items-center space-x-2">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 flex items-center justify-center text-[11px]">1</span>
                  <span>Start Engine & Cloudflare Tunnel</span>
                </div>
                <span className="text-[10px] text-slate-500">In project root</span>
              </div>
              <p className="text-slate-400 font-sans text-[11px]">
                Run the 1-click startup script. It starts your local Gemma engine at <code>127.0.0.1:8000</code> and launches <code>cloudflared</code>:
              </p>

              {/* Launcher Command Tabs */}
              <div className="space-y-2">
                {/* Windows Command */}
                <div className="flex items-center justify-between bg-cyber-900 p-2.5 rounded-lg border border-cyber-border text-cyan-300">
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] uppercase font-bold text-slate-400 bg-cyber-800 px-1.5 py-0.5 rounded">Windows</span>
                    <code>start_steve.bat</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy("start_steve.bat", "win")}
                    className="text-slate-400 hover:text-white transition-colors cursor-pointer p-1"
                    title="Copy command"
                  >
                    {copiedId === "win" ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                {/* macOS / Linux Command */}
                <div className="flex items-center justify-between bg-cyber-900 p-2.5 rounded-lg border border-cyber-border text-cyan-300">
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] uppercase font-bold text-slate-400 bg-cyber-800 px-1.5 py-0.5 rounded">Mac / Linux</span>
                    <code>./start_steve.sh</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy("chmod +x start_steve.sh && ./start_steve.sh", "nix")}
                    className="text-slate-400 hover:text-white transition-colors cursor-pointer p-1"
                    title="Copy command"
                  >
                    {copiedId === "nix" ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                {/* Direct quick command */}
                <div className="flex items-center justify-between bg-cyber-900/60 p-2 rounded-lg border border-cyber-border/60 text-slate-300 text-[11px]">
                  <div className="truncate mr-2">
                    <span className="text-slate-500 mr-2">Or tunnel only:</span>
                    <code>npx cloudflared tunnel --url http://127.0.0.1:8000</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy("npx cloudflared tunnel --url http://127.0.0.1:8000", "cf")}
                    className="text-slate-400 hover:text-white transition-colors cursor-pointer p-1"
                  >
                    {copiedId === "cf" ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Step 2: In-Dashboard Tunnel URL Configuration */}
            <div className="p-4 rounded-xl bg-cyber-950 border border-cyber-border space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs text-white font-bold flex items-center space-x-2">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 flex items-center justify-center text-[11px]">2</span>
                  <span>Connect In-Dashboard (No Wrangler Needed!)</span>
                </div>
                <span className="text-[10px] text-emerald-400 font-bold">Instant Sync</span>
              </div>
              <p className="text-slate-400 font-sans text-[11px]">
                Copy the <code>https://...trycloudflare.com</code> URL printed in your terminal and paste it here:
              </p>

              <form onSubmit={handleSaveAndConnect} className="space-y-3">
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
                    <Link2 className="w-4 h-4 text-cyan-400" />
                  </div>
                  <input
                    type="text"
                    value={tunnelUrlInput}
                    onChange={(e) => setTunnelUrlInput(e.target.value)}
                    placeholder="Paste your trycloudflare.com URL here (e.g. https://swift-fox-123.trycloudflare.com)"
                    className="glass-input w-full pl-9 pr-4 py-2.5 rounded-xl text-xs font-mono text-cyan-200 placeholder-slate-600 focus:border-cyan-400"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="text-[10px] text-slate-500 font-sans">
                    Saves to Cloudflare KV/D1 memory edge instantly.
                  </div>
                  <button
                    type="submit"
                    disabled={saving || !tunnelUrlInput.trim()}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-cyber-950 font-bold text-xs font-mono shadow-glow-cyan transition-all flex items-center space-x-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {saving ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving & Testing...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Save & Connect</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-cyber-900/95 px-6 py-3.5 border-t border-cyber-border flex items-center justify-between">
          <span className="text-[11px] text-slate-400 font-mono flex items-center space-x-2">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span>Gemma-4-12b-it • Zero-Trust Tunnel</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-cyber-800 hover:bg-cyber-700 text-slate-200 font-bold text-xs font-mono transition-colors cursor-pointer"
          >
            {isOnline ? "Done" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
