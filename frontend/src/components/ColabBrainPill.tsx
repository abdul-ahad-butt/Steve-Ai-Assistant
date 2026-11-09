import React, { useState, useEffect, useCallback } from "react";
import { Brain, Check, Edit2, Loader2, Cpu } from "lucide-react";
import { api, type LiveBrainStatusResponse } from "../lib/api";

export const ColabBrainPill: React.FC = () => {
  const [colabUrl, setColabUrl] = useState<string>("https://supplemental-admit-rough-downloads.trycloudflare.com");
  const [inputUrl, setInputUrl] = useState<string>("");
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [justSaved, setJustSaved] = useState<boolean>(false);
  const [brainStatus, setBrainStatus] = useState<LiveBrainStatusResponse | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const status = await api.getLiveBrainStatus();
      setBrainStatus(status);
      if (status.primaryBrain?.url) {
        setColabUrl(status.primaryBrain.url);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 10000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  useEffect(() => {
    let mounted = true;
    api.getEngineConfig().then((cfg) => {
      if (!mounted) return;
      if (cfg.colabApiUrl) {
        setColabUrl(cfg.colabApiUrl);
        setInputUrl(cfg.colabApiUrl);
      }
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  const handleSave = async () => {
    const trimmed = inputUrl.trim();
    if (!trimmed) return;
    setIsSaving(true);
    try {
      await api.updateColabUrl(trimmed);
      setColabUrl(trimmed);
      setIsEditing(false);
      setJustSaved(true);
      window.dispatchEvent(new CustomEvent("steve:colab-url-changed", { detail: { colabApiUrl: trimmed } }));
      setTimeout(() => setJustSaved(false), 3000);
      fetchStatus();
    } catch (err) {
      console.error("[COLAB-BRAIN-PILL] Failed to update Colab URL:", err);
    } finally {
      setIsSaving(false);
    }
  };

  const isOnline = brainStatus?.primaryBrain?.online ?? false;
  const latency = brainStatus?.primaryBrain?.latencyMs;

  const displayHost = (() => {
    try {
      const u = new URL(colabUrl);
      return u.hostname;
    } catch {
      return colabUrl.replace(/^https?:\/\//, "").slice(0, 24);
    }
  })();

  if (isEditing) {
    return (
      <div className="flex items-center space-x-1.5 bg-[#0f172a] border border-purple-500/60 rounded-full px-2.5 py-1 shadow-glow-purple text-xs font-mono">
        <Brain className="w-3.5 h-3.5 text-purple-400 animate-pulse flex-shrink-0" />
        <input
          type="text"
          value={inputUrl}
          onChange={(e) => setInputUrl(e.target.value)}
          placeholder="https://...trycloudflare.com"
          className="bg-transparent text-purple-200 placeholder-purple-500/50 text-[11px] font-mono outline-none w-48 sm:w-64 border-b border-purple-500/40 focus:border-purple-300"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSave();
            if (e.key === "Escape") setIsEditing(false);
          }}
        />
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="px-2 py-0.5 rounded-full bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-semibold transition-colors flex items-center space-x-1 cursor-pointer"
        >
          {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
          <span>Save</span>
        </button>
        <button
          type="button"
          onClick={() => setIsEditing(false)}
          className="text-slate-400 hover:text-white text-[10px] px-1 cursor-pointer"
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div
      onClick={() => {
        setInputUrl(colabUrl);
        setIsEditing(true);
      }}
      className={`group flex items-center space-x-1.5 border rounded-full px-2.5 py-1 text-xs font-mono cursor-pointer transition-all shadow-sm ${
        isOnline
          ? "bg-gradient-to-r from-purple-950/80 to-indigo-950/80 border-purple-500/50 hover:border-purple-400 hover:shadow-glow-purple text-purple-200"
          : "bg-slate-900/80 border-slate-700/60 text-slate-400 hover:border-slate-500"
      }`}
      title={`Brain #1: empero-ai/Qwythos-9B-Claude-Mythos-5-1M on Google Colab (${displayHost}) - ${isOnline ? `Online (${latency ?? 0}ms)` : "Offline"}. Click to edit.`}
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
      {justSaved ? (
        <span className="text-emerald-400 text-[10px] font-bold flex items-center space-x-0.5">
          <Check className="w-3 h-3" />
          <span>Saved</span>
        </span>
      ) : (
        <Edit2 className="w-3 h-3 text-purple-400/50 group-hover:text-purple-300 transition-colors flex-shrink-0 ml-0.5" />
      )}
    </div>
  );
};

export const LocalBrainPill: React.FC = () => {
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
    const interval = setInterval(fetchStatus, 10000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const isOnline = brainStatus?.secondaryBrain?.online ?? false;
  const latency = brainStatus?.secondaryBrain?.latencyMs;

  return (
    <div
      className={`hidden lg:flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border transition-all ${
        isOnline
          ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-200 shadow-glow-sm"
          : "bg-slate-900/60 border-slate-700/60 text-slate-400"
      }`}
      title={`Brain #2: Gemma-4-12b-it on Local PC Engine (${isOnline ? `Online, ${latency ?? 0}ms` : "Offline"}).`}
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
          {isOnline ? `Gemma-12B (${latency ?? 0}ms)` : "Gemma-12B (Offline)"}
        </span>
      </span>
    </div>
  );
};
