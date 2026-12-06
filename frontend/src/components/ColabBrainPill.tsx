import React, { useState, useEffect, useCallback } from "react";
import { api, type LiveBrainStatusResponse } from "../lib/api";

interface DualBrainPillProps {
  onOpenConfig?: () => void;
}

export const DualBrainStatusPills: React.FC<DualBrainPillProps> = ({ onOpenConfig }) => {
  const [brainStatus, setBrainStatus] = useState<LiveBrainStatusResponse | null>(null);
  const [isThinking, setIsThinking] = useState<boolean>(false);

  const syncStatus = useCallback((fresh = false) => {
    api
      .getLiveBrainStatus(fresh)
      .then((status) => {
        setBrainStatus(status);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const kick = setTimeout(() => syncStatus(true), 0);
    const interval = setInterval(() => syncStatus(false), 15000);

    const handleThinkingStart = () => setIsThinking(true);
    const handleThinkingEnd = () => setIsThinking(false);
    const handleFocus = () => syncStatus(true);
    const handleUpdated = () => syncStatus(true);

    window.addEventListener("focus", handleFocus);
    window.addEventListener("steve:brain-endpoints-updated", handleUpdated);
    window.addEventListener("steve:colab-url-changed", handleUpdated);
    window.addEventListener("steve:stream-start", handleThinkingStart);
    window.addEventListener("steve:stream-end", handleThinkingEnd);

    return () => {
      clearTimeout(kick);
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("steve:brain-endpoints-updated", handleUpdated);
      window.removeEventListener("steve:colab-url-changed", handleUpdated);
      window.removeEventListener("steve:stream-start", handleThinkingStart);
      window.removeEventListener("steve:stream-end", handleThinkingEnd);
    };
  }, [syncStatus]);

  const b1 = brainStatus?.primaryBrain;
  const b2 = brainStatus?.secondaryBrain;
  const b1Online = Boolean(b1?.online);
  const b2Online = Boolean(b2?.online);

  const handleClick = () => {
    if (onOpenConfig) {
      onOpenConfig();
    } else {
      window.dispatchEvent(new CustomEvent("steve:open-brain-config"));
    }
  };

  const b1Title = b1Online
    ? `Brain 1 ONLINE (${b1?.latencyMs ?? 0}ms) · ${b1?.model || "empero-ai/Qwythos-9B-v2"}${
        b1?.gitCommit ? ` · commit ${b1.gitCommit}` : ""
      } · ${b1?.url || ""}`
    : `Brain 1 OFFLINE · ${b1?.reason || b1?.error || "Start Colab Qwythos-9B-v2 notebook"}${
        b1?.url ? ` (${b1.url})` : ""
      }`;

  const b2Title = b2Online
    ? `Brain 2 ONLINE (${b2?.latencyMs ?? 0}ms) · ${b2?.model || "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M"}${
        b2?.gitCommit ? ` · commit ${b2.gitCommit}` : ""
      } · ${b2?.url || ""}`
    : `Brain 2 OFFLINE · ${b2?.reason || b2?.error || "Start laptop wake_gemma_brain2.py (E:\\Ollama)"}${
        b2?.url ? ` (${b2.url})` : ""
      }`;

  return (
    <div className="flex items-center gap-1 shrink-0 font-mono text-[10px] sm:text-[11px]">
      <button
        type="button"
        onClick={handleClick}
        title={b1Title}
        className={`flex items-center space-x-1.5 border rounded-full px-2 py-1 cursor-pointer transition-all shrink-0 ${
          b1Online
            ? "bg-emerald-950/75 border-emerald-500/50 hover:border-emerald-400 text-emerald-200 shadow-glow-sm"
            : "bg-rose-950/60 border-rose-500/45 hover:border-rose-400 text-rose-200"
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            b1Online
              ? isThinking
                ? "bg-cyan-400 animate-ping"
                : "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.85)]"
              : "bg-rose-500"
          }`}
        />
        <span className="font-bold whitespace-nowrap">
          B1<span className="hidden xl:inline"> Mythos</span>
        </span>
        {b1Online && typeof b1?.latencyMs === "number" && (
          <span className="hidden 2xl:inline text-[10px] text-emerald-300/80">{b1.latencyMs}ms</span>
        )}
      </button>

      <button
        type="button"
        onClick={handleClick}
        title={b2Title}
        className={`flex items-center space-x-1.5 border rounded-full px-2 py-1 cursor-pointer transition-all shrink-0 ${
          b2Online
            ? "bg-emerald-950/75 border-emerald-500/50 hover:border-emerald-400 text-emerald-200 shadow-glow-sm"
            : "bg-rose-950/60 border-rose-500/45 hover:border-rose-400 text-rose-200"
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            b2Online
              ? isThinking
                ? "bg-cyan-400 animate-ping"
                : "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.85)]"
              : "bg-rose-500"
          }`}
        />
        <span className="font-bold whitespace-nowrap">
          B2<span className="hidden xl:inline"> Qwen-Coder</span>
        </span>
        {b2Online && typeof b2?.latencyMs === "number" && (
          <span className="hidden 2xl:inline text-[10px] text-emerald-300/80">{b2.latencyMs}ms</span>
        )}
      </button>
    </div>
  );
};
