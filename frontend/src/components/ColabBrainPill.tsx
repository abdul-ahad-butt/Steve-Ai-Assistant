import React, { useState, useEffect, useCallback } from "react";
import { Brain, Cpu, Zap, Activity } from "lucide-react";
import { api, type LiveBrainStatusResponse } from "../lib/api";

interface DualBrainPillProps {
  onOpenConfig?: () => void;
}

export const DualBrainStatusPills: React.FC<DualBrainPillProps> = ({ onOpenConfig }) => {
  const [brainStatus, setBrainStatus] = useState<LiveBrainStatusResponse | null>(null);
  const [isThinking, setIsThinking] = useState<boolean>(false);

  const fetchStatus = useCallback(async () => {
    try {
      // Strictly query via Edge Worker (/api/health/brains) — ZERO loopback 127.0.0.1 fetches
      const status = await api.getLiveBrainStatus();
      setBrainStatus(status);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 15000);

    const handleFocus = () => fetchStatus();
    const handleUpdated = () => fetchStatus();
    const handleThinkingStart = () => setIsThinking(true);
    const handleThinkingEnd = () => setIsThinking(false);

    window.addEventListener("focus", handleFocus);
    window.addEventListener("steve:brain-endpoints-updated", handleUpdated);
    window.addEventListener("steve:colab-url-changed", handleUpdated);
    window.addEventListener("steve:stream-start", handleThinkingStart);
    window.addEventListener("steve:stream-end", handleThinkingEnd);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("steve:brain-endpoints-updated", handleUpdated);
      window.removeEventListener("steve:colab-url-changed", handleUpdated);
      window.removeEventListener("steve:stream-start", handleThinkingStart);
      window.removeEventListener("steve:stream-end", handleThinkingEnd);
    };
  }, [fetchStatus]);

  const brain1Online = brainStatus?.primaryBrain?.online ?? false;
  const brain1Latency = brainStatus?.primaryBrain?.latencyMs;

  const brain2Online = brainStatus?.secondaryBrain?.online ?? false;
  const brain2Latency = brainStatus?.secondaryBrain?.latencyMs;

  const isDualOnline = brain1Online && brain2Online;
  const isOnlyBrain1 = brain1Online && !brain2Online;
  const isOnlyBrain2 = brain2Online && !brain1Online;

  const handleClick = () => {
    if (onOpenConfig) {
      onOpenConfig();
    } else {
      window.dispatchEvent(new CustomEvent("steve:open-brain-config"));
    }
  };

  if (isDualOnline) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="group flex items-center space-x-1.5 border rounded-full px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-mono cursor-pointer transition-all shrink-0 bg-emerald-950/70 border-emerald-500/50 hover:border-cyan-400 hover:shadow-glow-cyan"
        title={`Dual-Brain Live: Qwythos-9B (${brain1Latency ?? 0}ms) + Gemma-12B (${brain2Latency ?? 0}ms)`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isThinking ? "bg-cyan-400 animate-ping" : "bg-emerald-400 shadow-glow-sm"
          }`}
        />
        <Zap className="w-3 h-3 text-cyan-400 shrink-0" />
        <span className="whitespace-nowrap font-medium text-emerald-200">
          <span className="font-bold text-cyan-300">Dual-Brain</span>
          <span className="text-slate-400 hidden xl:inline ml-1.5">
            {brain1Latency ?? 0}ms · {brain2Latency ?? 0}ms
          </span>
        </span>
      </button>
    );
  }

  if (isOnlyBrain1) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="group flex items-center space-x-1.5 border rounded-full px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-mono cursor-pointer transition-all shrink-0 bg-purple-950/70 border-purple-500/50 hover:border-purple-400 text-purple-200 hover:shadow-glow-purple"
        title={`Brain 1 Active: Qwythos-9B (${brain1Latency ?? 0}ms). Single-brain autonomous mode.`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isThinking ? "bg-purple-400 animate-ping" : "bg-purple-400 shadow-glow-sm"
          }`}
        />
        <Brain className="w-3 h-3 text-purple-300 shrink-0" />
        <span className="whitespace-nowrap font-bold">
          Brain 1
          <span className="hidden xl:inline font-normal text-purple-300/80 ml-1">
            ({brain1Latency ?? 0}ms)
          </span>
        </span>
      </button>
    );
  }

  if (isOnlyBrain2) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="group flex items-center space-x-1.5 border rounded-full px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-mono cursor-pointer transition-all shrink-0 bg-emerald-950/70 border-emerald-500/50 hover:border-emerald-400 text-emerald-200 shadow-glow-sm"
        title={`Brain 2 Active: Gemma-12B (${brain2Latency ?? 0}ms). Single-brain autonomous mode.`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isThinking ? "bg-cyan-400 animate-ping" : "bg-emerald-400 shadow-glow-sm"
          }`}
        />
        <Cpu className="w-3 h-3 text-emerald-400 shrink-0" />
        <span className="whitespace-nowrap font-bold">
          Brain 2
          <span className="hidden xl:inline font-normal text-emerald-300/80 ml-1">
            ({brain2Latency ?? 0}ms)
          </span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="group flex items-center space-x-1.5 border rounded-full px-2 sm:px-2.5 py-1 text-[10px] sm:text-[11px] font-mono cursor-pointer transition-all shrink-0 bg-rose-950/50 border-rose-500/40 hover:border-rose-400 text-rose-200"
      title="Brains Offline — Turn on laptop (Brain 2) or Colab (Brain 1)"
    >
      <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
      <Activity className="w-3 h-3 text-rose-400 shrink-0" />
      <span className="whitespace-nowrap font-medium">
        <span className="hidden xl:inline">Brains </span>Offline
      </span>
    </button>
  );
};
