import React, { useState, useEffect } from "react";
import {
  Cloud,
  Check,
  AlertCircle,
  Loader2,
  X,
  Zap,
  Copy,
  RefreshCw,
} from "lucide-react";
import { api, type DriveVaultStatusResponse } from "../lib/api";

interface DriveVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigUpdated?: () => void;
}

export const DriveVaultModal: React.FC<DriveVaultModalProps> = ({
  isOpen,
  onClose,
  onConfigUpdated,
}) => {
  const [webhookUrl, setWebhookUrl] = useState<string>("");
  const [status, setStatus] = useState<DriveVaultStatusResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [templateCode, setTemplateCode] = useState<string>("");
  const [showTemplate, setShowTemplate] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    api.getDriveVaultStatus()
      .then((data) => {
        if (!active) return;
        setFeedback(null);
        setSyncResult(null);
        setStatus(data);
        if (data.webhookUrl) setWebhookUrl(data.webhookUrl);
      })
      .catch(() => {});

    api.getDriveTemplate()
      .then((code) => {
        if (active) setTemplateCode(code);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTestAndSave = async () => {
    const trimmed = webhookUrl.trim();
    if (!trimmed) {
      setFeedback({ type: "error", text: "Please enter your Google Apps Script Web App URL." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.updateDriveConfig(trimmed);
      if (res.linked) {
        setFeedback({ type: "success", text: `Connected to 5TB Google Drive Vault (${res.latencyMs || 0}ms)!` });
      } else {
        setFeedback({ type: "error", text: res.error || "Could not reach Google Drive. Verify Apps Script deployment." });
      }
      const refreshed = await api.getDriveVaultStatus();
      setStatus(refreshed);
      onConfigUpdated?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({ type: "error", text: `Failed to configure: ${msg}` });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setSyncResult(null);
    try {
      const res = await api.syncAllToDrive();
      setSyncResult(`Synced ${res.syncedProjects} projects and ${res.syncedSkills} skills to Google Drive Vault!`);
      const refreshed = await api.getDriveVaultStatus();
      setStatus(refreshed);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setSyncResult(`Sync error: ${msg}`);
    } finally {
      setSyncingAll(false);
    }
  };

  const handleCopyTemplate = () => {
    navigator.clipboard.writeText(templateCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-2xl bg-[#090e1a] border border-cyan-500/40 rounded-2xl shadow-[0_0_50px_rgba(0,240,255,0.2)] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-cyber-border bg-[#0b1324]/80">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-cyan-950/80 border border-cyan-500/50 text-cyan-300 shadow-glow-cyan">
              <Cloud className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white font-mono flex items-center space-x-2">
                <span>5TB Google Drive Cloud Storage Vault</span>
                <span className={`text-[10px] font-sans px-2 py-0.5 rounded-full border ${
                  status?.linked
                    ? "bg-emerald-950/80 border-emerald-500/40 text-emerald-300"
                    : "bg-slate-900 border-slate-700 text-slate-400"
                }`}>
                  {status?.linked ? "🟢 Vault Linked" : "⚪ Not Linked"}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Offload all projects, skills, chat archives & tools into your 5TB Google Drive.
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

        {/* Body */}
        <div className="p-6 space-y-6 overflow-y-auto">
          {feedback && (
            <div className={`p-3 rounded-xl border text-xs font-mono flex items-center space-x-2 animate-fade-in ${
              feedback.type === "success"
                ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-300"
                : "bg-rose-950/80 border-rose-500/50 text-rose-300"
            }`}>
              {feedback.type === "success" ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Quick Stats Grid */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-[#0d1424] border border-cyber-border">
              <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">Storage Quota</span>
              <span className="text-sm font-bold text-cyan-300 font-mono">5.0 TB Cloud</span>
            </div>
            <div className="p-3 rounded-xl bg-[#0d1424] border border-cyber-border">
              <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">Synced Projects</span>
              <span className="text-sm font-bold text-emerald-300 font-mono">{status?.totalProjectsSynced || 0} Saved</span>
            </div>
            <div className="p-3 rounded-xl bg-[#0d1424] border border-cyber-border">
              <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">Mastered Skills</span>
              <span className="text-sm font-bold text-purple-300 font-mono">{status?.totalSkillsSynced || 0} Modules</span>
            </div>
          </div>

          {/* Webhook Configuration Form */}
          <div className="glass-panel p-4 rounded-xl border border-cyan-500/40 space-y-3 bg-[#0d1424]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-200 uppercase tracking-wider font-mono">
                Google Apps Script Web App URL
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                Executes in your 5TB Drive
              </span>
            </div>

            <div className="flex items-center space-x-2">
              <div className="flex-1 flex items-center bg-[#060a14] border border-[#1e2d44] focus-within:border-cyan-500/70 rounded-xl px-3 py-2 shadow-inner">
                <Cloud className="w-4 h-4 text-cyan-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full bg-transparent text-xs text-cyan-200 placeholder-slate-600 outline-none font-mono"
                />
              </div>
              <button
                type="button"
                onClick={handleTestAndSave}
                disabled={saving || !webhookUrl.trim()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 hover:brightness-110 text-white font-bold text-xs font-mono flex items-center space-x-1.5 transition-all shadow-glow-cyan cursor-pointer disabled:opacity-50 shrink-0"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                <span>{saving ? "Testing..." : "Test & Link Vault"}</span>
              </button>
            </div>

            {/* Bulk Sync Button */}
            {status?.linked && (
              <div className="pt-2 flex items-center justify-between border-t border-[#1a273e]">
                <span className="text-[11px] font-mono text-slate-400">
                  Target: <code>Steve_AI_5TB_Vault/</code>
                </span>
                <button
                  type="button"
                  onClick={handleSyncAll}
                  disabled={syncingAll}
                  className="px-3 py-1.5 rounded-lg bg-[#14213d] hover:bg-[#1a2e57] border border-cyan-500/30 text-cyan-300 text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? "animate-spin" : ""}`} />
                  <span>{syncingAll ? "Mirroring to Drive..." : "Sync / Mirror All to Drive"}</span>
                </button>
              </div>
            )}

            {syncResult && (
              <div className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 text-[11px] font-mono">
                {syncResult}
              </div>
            )}
          </div>

          {/* Setup Instructions & Template Code Accordion */}
          <div className="glass-panel p-4 rounded-xl border border-cyber-border space-y-3 bg-[#0d1424]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300 font-mono">
                1-Minute Setup Guide (No Coding Needed)
              </span>
              <button
                type="button"
                onClick={() => setShowTemplate(!showTemplate)}
                className="text-[11px] font-mono text-cyan-400 hover:underline cursor-pointer"
              >
                {showTemplate ? "Hide Script Code" : "View Google Apps Script Code"}
              </button>
            </div>

            <ol className="text-[11px] text-slate-400 space-y-1.5 list-decimal pl-4 leading-relaxed font-sans">
              <li>Open <a href="https://script.google.com" target="_blank" rel="noreferrer" className="text-cyan-400 underline">script.google.com</a> on your Google account with the 5TB Drive.</li>
              <li>Click <strong>New Project</strong> and replace the code with the script below.</li>
              <li>Click <strong>Deploy $\rightarrow$ New Deployment</strong> $\rightarrow$ Select <strong>Web App</strong>.</li>
              <li>Set <em>Execute as:</em> <strong>Me</strong> and <em>Who has access:</em> <strong>Anyone</strong>.</li>
              <li>Click <strong>Deploy</strong> and paste your Web App URL into the box above!</li>
            </ol>

            {showTemplate && (
              <div className="space-y-2 pt-2 animate-fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-slate-400">Code.gs:</span>
                  <button
                    type="button"
                    onClick={handleCopyTemplate}
                    className="px-2 py-1 rounded bg-[#1e2d44] hover:bg-cyan-900 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono flex items-center space-x-1 cursor-pointer"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? "Copied!" : "Copy Code"}</span>
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-[#050811] border border-[#1b263b] text-[10px] font-mono text-slate-300 max-h-48 overflow-y-auto leading-tight">
                  {templateCode}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-4 border-t border-cyber-border bg-[#0b1324]/80">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-300 hover:text-white text-xs font-mono font-medium transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
