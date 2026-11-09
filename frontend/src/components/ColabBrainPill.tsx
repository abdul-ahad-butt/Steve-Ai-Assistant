import React, { useState, useEffect, useCallback } from "react";
import { Brain, Cpu, Edit2 } from "lucide-react";
import { api, type LiveBrainStatusResponse } from "../lib/api";

export const ColabBrainPill: React.FC<{ onOpenConfig?: () => void }> = ({ onOpenConfig }) => {
  const [brainStatus, setBrainStatus] = useState<LiveBrainStatusResponse | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const status = await api.getLiveBrainStatus();
      setBrainStatus(status);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 8000);

    const handleUpdated = () => fetchStatus();
    window.addEventListener("steve:brain-endpoints-updated", handleUpdated);
    window.addEventListener("steve:colab-url-changed", handleUpdated);

    return () => {
      clearInterval(interval);
      window.removeEventListener("steve:brain-endpoints-updated", handleUpdated);
      window.removeEventListener("steve:colab-url-changed", handleUpdated);
    };
  }, [fetchStatus]);

  const isOnline = brainStatus?.primaryBrain?.online ?? false;
  const latency = brainStatus?.primaryBrain?.latencyMs;

  const handleClick = () => {
    if (onOpenConfig) {
      onOpenConfig();
    } else {
      window.dispatchEvent(new CustomEvent("steve:open-brain-config"));
    }
  };

  return (
    <div
      onClick={handleClick}
      className={`group flex items-center space-x-1.5 border rounded-full px-2.5 py-1 text-xs font-mono cursor-pointer transition-all shadow-sm ${
        isOnline
          ? "bg-gradient-to-r from-purple-950/80 to-indigo-950/80 border-purple-500/50 hover:border-purple-400 hover:shadow-glow-purple text-purple-200"
          : "bg-slate-900/80 border-slate-700/60 text-slate-400 hover:border-purple-500/50"
      }`}
      title={`Brain #1: Qwythos-9B-Claude-Mythos-5-1M on Google Colab (${isOnline ? `Online, ${latency ?? 0}ms` : "Offline"}). Click to configure/edit URL.`}
    >
      <span
        className={`w-2 h-2 rounded-full flex-shrink-0 ${
          isOnline ? "bg-purple-400 animate-pulse shadow-glow-purple" : "bg-rose-500"
        }`}
      />
      <Brain className={`w-3.5 h-3.5 flex-shrink-0 ${isOnline ? "text-purple-400" : "text-slate-500"}`} />
      <span className="text-[11px] font-semibold whitespace-nowrap">
        Brain 1:{" "}
        <span className={isOnline ? "text-purple-300 font-bold" : "text-rose-400 font-medium"}>
          {isOnline ? `Qwythos-9B (${latency ?? 0}ms)` : "Qwythos-9B (Offline)"}
        </span>
      </span>
      <Edit2 className="w-3 h-3 text-purple-400/50 group-hover:text-purple-300 transition-colors flex-shrink-0 ml-0.5" />
    </div>
  );
};

export const LocalBrainPill: React.FC<{ onOpenConfig?: () => void }> = ({ onOpenConfig }) => {
  const [brainStatus, setBrainStatus] = useState<LiveBrainStatusResponse | null>(null);
  const [localDirectOnline, setLocalDirectOnline] = useState<boolean>(false);
  const [localDirectLatency, setLocalDirectLatency] = useState<number | undefined>(undefined);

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
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 8000);

    const handleUpdated = () => fetchStatus();
    window.addEventListener("steve:brain-endpoints-updated", handleUpdated);

    return () => {
      clearInterval(interval);
      window.removeEventListener("steve:brain-endpoints-updated", handleUpdated);
    };
  }, [fetchStatus]);

  const isOnline = (brainStatus?.secondaryBrain?.online ?? false) || localDirectOnline;
  const latency = brainStatus?.secondaryBrain?.latencyMs ?? localDirectLatency;
  const isDirectLoopback = localDirectOnline && !brainStatus?.secondaryBrain?.online;

  const handleClick = () => {
    if (onOpenConfig) {
      onOpenConfig();
    } else {
      window.dispatchEvent(new CustomEvent("steve:open-brain-config"));
    }
  };

  return (
    <div
      onClick={handleClick}
      className={`hidden lg:flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border transition-all cursor-pointer group ${
        isOnline
          ? "bg-emerald-950/60 border-emerald-500/50 hover:border-emerald-400 text-emerald-200 shadow-glow-sm"
          : "bg-slate-900/60 border-slate-700/60 hover:border-emerald-500/50 text-slate-400"
      }`}
      title={`Brain #2: Gemma-4-12b-it on Local PC Engine (${isOnline ? `Online ${isDirectLoopback ? "(Local Core)" : "(Tunnel)"}, ${latency ?? 0}ms` : "Offline"}). Click to configure/edit URL.`}
    >
      <span
        className={`w-2 h-2 rounded-full flex-shrink-0 ${
          isOnline ? "bg-emerald-400 animate-pulse shadow-glow-cyan" : "bg-slate-600"
        }`}
      />
      <Cpu className={`w-3.5 h-3.5 flex-shrink-0 ${isOnline ? "text-emerald-400" : "text-slate-500"}`} />
      <span className="font-semibold whitespace-nowrap">
        Brain 2:{" "}
        <span className={isOnline ? "text-emerald-300 font-bold" : "text-slate-400"}>
          {isOnline
            ? `Gemma-12B (${latency ?? 0}ms${isDirectLoopback ? " Local" : ""})`
            : "Gemma-12B (Offline)"}
        </span>
      </span>
      <Edit2 className="w-3 h-3 text-emerald-400/40 group-hover:text-emerald-300 transition-colors flex-shrink-0 ml-0.5" />
    </div>
  );
};
