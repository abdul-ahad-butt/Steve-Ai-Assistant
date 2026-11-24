import React, { useState, useEffect, useCallback } from "react";
import { Brain, Cpu, Zap, Activity } from "lucide-react";
import { api, type LiveBrainStatusResponse } from "../lib/api";

interface DualBrainPillProps {
  onOpenConfig?: () => void;
}

export const DualBrainStatusPills: React.FC<DualBrainPillProps> = ({ onOpenConfig }) => {
  const [brainStatus, setBrainStatus] = useState<LiveBrainStatusResponse | null>(null);
  const [localDirectOnline, setLocalDirectOnline] = useState<boolean>(false);
  const [localDirectLatency, setLocalDirectLatency] = useState<number | undefined>(undefined);
  const [isThinking, setIsThinking] = useState<boolean>(false);

  const fetchStatus = useCallback(async () => {
    try {
      const status = await api.getLiveBrainStatus();
      setBrainStatus(status);

      // If cloud worker tunnel reports offline, test direct browser-to-localhost loopback (Chrome PNA)
      if (!status.secondaryBrain?.online) {
        const direct = await api.checkLocalhostDirect();
        if (direct.online) {
          setLocalDirectOnline(true);
          setLocalDirectLatency(direct.latencyMs);
        } else {
          setLocalDirectOnline(false);
        }
      } else {
        setLocalDirectOnline(false);
      }
    } catch {
      try {
        const direct = await api.checkLocalhostDirect();
        setLocalDirectOnline(direct.online);
        if (direct.online) setLocalDirectLatency(direct.latencyMs);
      } catch {}
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    // Poll smoothly every 15s + on window focus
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

  const brain2Online = (brainStatus?.secondaryBrain?.online ?? false) || localDirectOnline;
  const brain2Latency = brainStatus?.secondaryBrain?.latencyMs ?? localDirectLatency;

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

  // 1. DUAL-BRAIN LIVE (Both brains active)
  if (isDualOnline) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="group flex items-center space-x-2 border rounded-full px-2.5 sm:px-3 py-1 text-[11px] font-mono cursor-pointer transition-all shrink-0 bg-emerald-950/70 border-emerald-500/50 hover:border-cyan-400 hover:shadow-glow-cyan"
        title={`Dual-Brain Live: Qwythos-9B (${brain1Latency ?? 0}ms) + Gemma-12B (${brain2Latency ?? 0}ms). Click to view brain orchestration.`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isThinking ? "bg-cyan-400 animate-ping" : "bg-emerald-400 shadow-glow-sm"
          }`}
        />
        <Zap className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        <span className="whitespace-nowrap font-medium text-emerald-200">
          <span className="font-bold text-cyan-300">Dual-Brain Live</span>
          <span className="text-slate-400 hidden md:inline ml-1.5">
            B1: <span className="text-purple-300">{brain1Latency ?? 0}ms</span> · B2: <span className="text-emerald-300">{brain2Latency ?? 0}ms</span>
          </span>
        </span>
      </button>
    );
  }

  // 2. ONLY BRAIN 1 ACTIVE (Qwythos-9B)
  if (isOnlyBrain1) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="group flex items-center space-x-1.5 border rounded-full px-2.5 py-1 text-[11px] font-mono cursor-pointer transition-all shrink-0 bg-purple-950/70 border-purple-500/50 hover:border-purple-400 text-purple-200 hover:shadow-glow-purple"
        title={`Brain 1 Active: Qwythos-9B (${brain1Latency ?? 0}ms). Single-brain autonomous mode.`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isThinking ? "bg-purple-400 animate-ping" : "bg-emerald-400 shadow-glow-sm"
          }`}
        />
        <Brain className="w-3.5 h-3.5 text-purple-400 shrink-0" />
        <span className="whitespace-nowrap font-medium">
          <span className="font-bold text-purple-300">Brain 1 Active</span>
          <span className="text-purple-200 hidden sm:inline ml-1 font-semibold">({brain1Latency ?? 0}ms)</span>
        </span>
      </button>
    );
  }

  // 3. ONLY BRAIN 2 ACTIVE (Gemma-12B)
  if (isOnlyBrain2) {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="group flex items-center space-x-1.5 border rounded-full px-2.5 py-1 text-[11px] font-mono cursor-pointer transition-all shrink-0 bg-emerald-950/70 border-emerald-500/50 hover:border-emerald-400 text-emerald-200 hover:shadow-glow-cyan"
        title={`Brain 2 Active: Gemma-12B (${brain2Latency ?? 0}ms). Single-brain autonomous mode.`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isThinking ? "bg-emerald-400 animate-ping" : "bg-emerald-400 shadow-glow-sm"
          }`}
        />
        <Cpu className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span className="whitespace-nowrap font-medium">
          <span className="font-bold text-emerald-300">Brain 2 Active</span>
          <span className="text-emerald-200 hidden sm:inline ml-1 font-semibold">({brain2Latency ?? 0}ms)</span>
        </span>
      </button>
    );
  }

  // 4. BOTH OFFLINE
  return (
    <button
      type="button"
      onClick={handleClick}
      className="group flex items-center space-x-1.5 border rounded-full px-2.5 py-1 text-[11px] font-mono cursor-pointer transition-all shrink-0 bg-slate-900/80 border-rose-900/50 hover:border-rose-700 text-slate-400"
      title="Brains Offline. Click to configure endpoints or wake Brain 2 on local PC."
    >
      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
      <Activity className="w-3.5 h-3.5 text-rose-400 shrink-0" />
      <span className="whitespace-nowrap font-medium text-rose-300">Brains Offline</span>
    </button>
  );
};

export const ColabBrainPill: React.FC<DualBrainPillProps> = (props) => (
  <DualBrainStatusPills {...props} />
);

export const LocalBrainPill: React.FC<DualBrainPillProps> = () => null;
