import React, { useState, useEffect, useCallback } from "react";
import { Brain, Cpu } from "lucide-react";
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

      // If cloud worker tunnel reports offline or unverified, test direct browser-to-localhost loopback (Chrome PNA)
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
      // Non-fatal fallback: check local direct directly
      try {
        const direct = await api.checkLocalhostDirect();
        setLocalDirectOnline(direct.online);
        if (direct.online) setLocalDirectLatency(direct.latencyMs);
      } catch {}
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 6000);

    const handleUpdated = () => fetchStatus();
    const handleThinkingStart = () => setIsThinking(true);
    const handleThinkingEnd = () => setIsThinking(false);

    window.addEventListener("steve:brain-endpoints-updated", handleUpdated);
    window.addEventListener("steve:colab-url-changed", handleUpdated);
    window.addEventListener("steve:stream-start", handleThinkingStart);
    window.addEventListener("steve:stream-end", handleThinkingEnd);

    return () => {
      clearInterval(interval);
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

  const handleClick = () => {
    if (onOpenConfig) {
      onOpenConfig();
    } else {
      window.dispatchEvent(new CustomEvent("steve:open-brain-config"));
    }
  };

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      {/* Brain 1: Qwythos-9B */}
      <button
        type="button"
        onClick={handleClick}
        className={`group flex items-center space-x-1.5 border rounded-full px-2 sm:px-2.5 py-1 text-[11px] font-mono cursor-pointer transition-all shrink-0 ${
          brain1Online
            ? "bg-purple-950/70 border-purple-500/40 hover:border-purple-400 text-purple-200 hover:shadow-glow-purple"
            : "bg-slate-900/70 border-slate-700/50 hover:border-slate-600 text-slate-400"
        }`}
        title={`Brain 1 (B1): empero-ai/Qwythos-9B-Claude-Mythos (${brain1Online ? `Online · ${brain1Latency ?? 0}ms` : "Offline"}). Click to configure endpoints.`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            isThinking && brain1Online
              ? "bg-purple-400 animate-ping"
              : brain1Online
              ? "bg-emerald-400 shadow-glow-sm"
              : "bg-rose-500"
          }`}
        />
        <Brain className={`w-3 h-3 shrink-0 ${brain1Online ? "text-purple-400" : "text-slate-500"}`} />
        <span className="whitespace-nowrap font-medium">
          <span className="hidden xl:inline">Brain 1: </span>
          <span className="xl:hidden font-bold">B1: </span>
          <span className={brain1Online ? "text-purple-300 font-semibold" : "text-rose-400"}>
            {isThinking && brain1Online ? "Thinking..." : brain1Online ? "Qwythos-9B" : "Offline"}
          </span>
        </span>
      </button>

      {/* Brain 2: Gemma-12B */}
      <button
        type="button"
        onClick={handleClick}
        className={`group flex items-center space-x-1.5 border rounded-full px-2 sm:px-2.5 py-1 text-[11px] font-mono cursor-pointer transition-all shrink-0 ${
          brain2Online
            ? "bg-emerald-950/70 border-emerald-500/40 hover:border-emerald-400 text-emerald-200 hover:shadow-glow-cyan"
            : "bg-slate-900/70 border-slate-700/50 hover:border-slate-600 text-slate-400"
        }`}
        title={`Brain 2 (B2): Gemma-4-12B Local PC Core (${brain2Online ? `Online · ${brain2Latency ?? 0}ms` : "Offline"}). Click to configure endpoints.`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            isThinking && brain2Online
              ? "bg-emerald-400 animate-ping"
              : brain2Online
              ? "bg-emerald-400 shadow-glow-sm"
              : "bg-rose-500"
          }`}
        />
        <Cpu className={`w-3 h-3 shrink-0 ${brain2Online ? "text-emerald-400" : "text-slate-500"}`} />
        <span className="whitespace-nowrap font-medium">
          <span className="hidden xl:inline">Brain 2: </span>
          <span className="xl:hidden font-bold">B2: </span>
          <span className={brain2Online ? "text-emerald-300 font-semibold" : "text-rose-400"}>
            {isThinking && brain2Online ? "Synced..." : brain2Online ? "Gemma-12B" : "Offline"}
          </span>
        </span>
      </button>
    </div>
  );
};

export const ColabBrainPill: React.FC<DualBrainPillProps> = (props) => (
  <DualBrainStatusPills {...props} />
);

export const LocalBrainPill: React.FC<DualBrainPillProps> = () => null;
