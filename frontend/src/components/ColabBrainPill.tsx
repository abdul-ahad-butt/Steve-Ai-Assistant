import React, { useState, useEffect } from "react";
import { Brain, Check, Edit2, Loader2 } from "lucide-react";
import { api } from "../lib/api";

export const ColabBrainPill: React.FC = () => {
  const [colabUrl, setColabUrl] = useState<string>("https://supplemental-admit-rough-downloads.trycloudflare.com");
  const [inputUrl, setInputUrl] = useState<string>("");
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [justSaved, setJustSaved] = useState<boolean>(false);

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
    } catch (err) {
      console.error("[COLAB-BRAIN-PILL] Failed to update Colab URL:", err);
    } finally {
      setIsSaving(false);
    }
  };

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
      className="group flex items-center space-x-1.5 bg-gradient-to-r from-purple-950/70 to-indigo-950/70 border border-purple-500/40 hover:border-purple-400 rounded-full px-2.5 py-1 text-xs font-mono cursor-pointer transition-all shadow-sm hover:shadow-glow-purple"
      title="Click to update Google Colab Qwythos-9B Tunnel URL without redeploying"
    >
      <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse shadow-glow-purple flex-shrink-0" />
      <Brain className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
      <span className="text-[11px] font-semibold text-purple-200">
        Colab Brain: <span className="text-purple-300 truncate max-w-[120px] sm:max-w-[160px] inline-block align-bottom">{displayHost}</span>
      </span>
      {justSaved ? (
        <span className="text-emerald-400 text-[10px] font-bold flex items-center space-x-0.5">
          <Check className="w-3 h-3" />
          <span>Saved</span>
        </span>
      ) : (
        <Edit2 className="w-3 h-3 text-purple-400/60 group-hover:text-purple-300 transition-colors flex-shrink-0" />
      )}
    </div>
  );
};
