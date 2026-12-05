import React, { useState, useEffect } from "react";
import {
  Shield,
  GitBranch,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Plus,
  RefreshCw,
  Clock,
  FileCode,
  ArrowRight,
} from "lucide-react";
import { api } from "../lib/api";
import type { PromptVersionItem } from "../lib/api";

export const PromptVersionsTab: React.FC = () => {
  const [versions, setVersions] = useState<PromptVersionItem[]>([]);
  const [activeVersion, setActiveVersion] = useState<PromptVersionItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Proposal Form State
  const [isProposing, setIsProposing] = useState(false);
  const [proposedText, setProposedText] = useState("");
  const [proposedReason, setProposedReason] = useState("");
  const [evalBefore, setEvalBefore] = useState<number>(4.6);
  const [evalAfter, setEvalAfter] = useState<number>(4.75);
  const [submitting, setSubmitting] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const fetchVersions = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPromptVersions();
      setVersions(res.versions || []);
      setActiveVersion(res.active || null);
      if (res.active && !proposedText) {
        setProposedText(res.active.prompt_text);
        setEvalBefore(res.active.eval_score_after || 4.6);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Failed to retrieve prompt versions: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    api
      .getPromptVersions()
      .then((res) => {
        if (!active) return;
        setVersions(res.versions || []);
        setActiveVersion(res.active || null);
        if (res.active) {
          setProposedText((prev) => prev || res.active!.prompt_text);
          setEvalBefore(res.active.eval_score_after || 4.6);
        }
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : String(err);
        setError(`Failed to retrieve prompt versions: ${msg}`);
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePropose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposedText.trim() || !proposedReason.trim()) {
      setError("Please provide both proposed prompt text and an engineering rationale.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.proposePrompt(
        proposedText.trim(),
        proposedReason.trim(),
        evalBefore,
        evalAfter
      );
      setSuccess(`Proposed version ${res.proposal.version} created successfully.`);
      setIsProposing(false);
      setProposedReason("");
      await fetchVersions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Failed to propose prompt update: ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id: string, version: string) => {
    setActionLoadingId(id);
    setError(null);
    setSuccess(null);
    try {
      await api.approvePrompt(id);
      setSuccess(`Version ${version} approved and activated.`);
      await fetchVersions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRollback = async (id?: string) => {
    setActionLoadingId(id || "rollback");
    setError(null);
    setSuccess(null);
    try {
      const res = await api.rollbackPrompt(id);
      setSuccess(`Rollback successful. Restored prompt version ${res.restored.version}.`);
      await fetchVersions();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-cyber-950 p-4 sm:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto w-full space-y-6">
        {/* Header Banner */}
        <div className="glass-panel p-6 rounded-2xl border border-cyber-border shadow-cyber-card relative overflow-hidden">
          <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl -z-10 pointer-events-none" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-glow-cyan">
                <GitBranch className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold font-mono tracking-wide text-white flex items-center gap-2">
                  AUDITED PROMPT EVOLUTION
                  <span className="text-xs font-mono font-normal px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">
                    Safe Self-Improvement
                  </span>
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Propose, diff, and approve system prompt updates. Automatic safety gates block prompt regressions.
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setIsProposing(!isProposing)}
                className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-cyber-950 font-bold text-xs font-mono shadow-glow-cyan hover:opacity-95 transition-opacity cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isProposing ? "Cancel Proposal" : "Propose Prompt Update"}</span>
              </button>

              <button
                type="button"
                onClick={fetchVersions}
                disabled={loading}
                className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-300 hover:text-white transition-colors cursor-pointer"
                title="Refresh Version Registry"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
              </button>
            </div>
          </div>

          {/* Active Prompt Summary Banner */}
          {activeVersion && (
            <div className="mt-6 pt-6 border-t border-cyber-border/60 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-cyber-900/40 p-4 rounded-xl border border-cyber-border">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-mono font-bold text-white">
                    ACTIVE DIRECTIVE: {activeVersion.version}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    CURRENT INFERENCE
                  </span>
                </div>
                <p className="text-xs text-slate-400 font-mono">
                  {activeVersion.reason}
                </p>
              </div>

              <div className="flex items-center space-x-4 text-xs font-mono">
                <div className="text-right">
                  <div className="text-[10px] text-slate-500">BENCHMARK SCORE</div>
                  <div className="text-emerald-400 font-bold text-sm">
                    {activeVersion.eval_score_after.toFixed(2)} / 5.0
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRollback()}
                  disabled={actionLoadingId === "rollback"}
                  className="px-3 py-1.5 rounded-lg bg-cyber-850 border border-cyber-border hover:border-amber-500/40 text-slate-300 hover:text-amber-400 text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${actionLoadingId === "rollback" ? "animate-spin" : ""}`} />
                  <span>1-Click Rollback</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Notifications */}
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-mono flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Propose Prompt Update Form */}
        {isProposing && (
          <div className="glass-panel p-6 rounded-2xl border border-cyan-500/40 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-mono font-bold text-white flex items-center space-x-2">
                <FileCode className="w-4 h-4 text-cyan-400" />
                <span>PROPOSE DIRECTIVE MUTATION</span>
              </h2>
              <span className="text-[11px] font-mono text-cyan-300">
                Unified diff will be automatically generated
              </span>
            </div>

            <form onSubmit={handlePropose} className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  Proposed Directive Text:
                </label>
                <textarea
                  value={proposedText}
                  onChange={(e) => setProposedText(e.target.value)}
                  rows={8}
                  className="w-full p-3 rounded-xl bg-cyber-900 border border-cyber-border text-xs text-white font-mono focus:outline-none focus:border-cyan-400/60 leading-relaxed"
                  placeholder="Enter complete proposed directive..."
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  Reason / Optimization Hypothesis:
                </label>
                <input
                  type="text"
                  value={proposedReason}
                  onChange={(e) => setProposedReason(e.target.value)}
                  placeholder="e.g. Optimize directness in coding tasks and enforce strict RFC referencing"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-cyber-900 border border-cyber-border text-xs text-white font-mono focus:outline-none focus:border-cyan-400/60"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono text-slate-300 mb-1">
                    Benchmark Score Before:
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="1.0"
                    max="5.0"
                    value={evalBefore}
                    onChange={(e) => setEvalBefore(parseFloat(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-xs text-white font-mono focus:outline-none focus:border-cyan-400/60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-mono text-slate-300 mb-1">
                    Benchmark Score After:
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="1.0"
                    max="5.0"
                    value={evalAfter}
                    onChange={(e) => setEvalAfter(parseFloat(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-xs text-white font-mono focus:outline-none focus:border-cyan-400/60"
                  />
                </div>
              </div>

              {evalAfter < evalBefore && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-mono flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                  <span>
                    Warning: Eval score drops from {evalBefore.toFixed(2)} to {evalAfter.toFixed(2)}. The safety gate will automatically reject approving this version.
                  </span>
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsProposing(false)}
                  className="px-4 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-xs font-mono text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-cyber-950 font-bold text-xs font-mono shadow-glow-cyan hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Submitting..." : "Submit Proposal"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Prompt Versions Registry */}
        <div className="space-y-4">
          <h2 className="text-sm font-mono font-bold text-slate-300 flex items-center space-x-2">
            <Shield className="w-4 h-4 text-cyan-400" />
            <span>VERSION HISTORY & AUDITED PATCHES</span>
          </h2>

          {loading && versions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500 font-mono text-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-cyan-400 mb-2" />
              <span>RETRIEVING PROMPT VERSION AUDIT TRAIL...</span>
            </div>
          ) : (
            versions.map((ver) => {
              const scoreDiff = ver.eval_score_after - ver.eval_score_before;
              const isRegression = ver.eval_score_after < ver.eval_score_before;

              return (
                <div
                  key={ver.id}
                  className="glass-panel p-5 rounded-2xl border border-cyber-border hover:border-cyan-500/30 transition-all space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center space-x-2.5">
                      <span className="text-sm font-bold font-mono text-white">
                        {ver.version}
                      </span>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                          ver.status === "active"
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                            : ver.status === "proposed"
                            ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                            : ver.status === "rolled_back"
                            ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                            : "bg-slate-800 text-slate-400 border-slate-700"
                        }`}
                      >
                        {ver.status.toUpperCase()}
                      </span>
                      <span className="text-xs text-slate-400 font-mono">
                        "{ver.reason}"
                      </span>
                    </div>

                    <div className="flex items-center space-x-3 text-xs font-mono">
                      {/* Score comparison */}
                      <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-cyber-900 border border-cyber-border">
                        <span className="text-slate-400">{ver.eval_score_before.toFixed(2)}</span>
                        <ArrowRight className="w-3 h-3 text-slate-500" />
                        <span
                          className={`font-bold ${
                            isRegression
                              ? "text-rose-400"
                              : scoreDiff > 0
                              ? "text-emerald-400"
                              : "text-slate-300"
                          }`}
                        >
                          {ver.eval_score_after.toFixed(2)}
                        </span>
                      </div>

                      {/* Action buttons */}
                      {ver.status === "proposed" && (
                        <button
                          type="button"
                          onClick={() => handleApprove(ver.id, ver.version)}
                          disabled={actionLoadingId === ver.id}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 text-cyber-950 font-bold hover:bg-emerald-400 text-xs font-mono transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {actionLoadingId === ver.id ? "Approving..." : "Approve & Activate"}
                        </button>
                      )}

                      {ver.status === "archived" && (
                        <button
                          type="button"
                          onClick={() => handleRollback(ver.id)}
                          disabled={actionLoadingId === ver.id}
                          className="px-3 py-1.5 rounded-lg bg-cyber-900 border border-cyber-border text-slate-300 hover:text-amber-400 text-xs font-mono transition-colors cursor-pointer"
                        >
                          {actionLoadingId === ver.id ? "Restoring..." : "Restore Version"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Diff patch view */}
                  {ver.diff_patch && (
                    <div className="bg-cyber-950/80 rounded-xl p-3 border border-cyber-border/80 font-mono text-[11px] overflow-x-auto max-h-56 overflow-y-auto">
                      <div className="text-[10px] text-slate-500 mb-1 border-b border-cyber-border/40 pb-1">
                        UNIFIED DIFF
                      </div>
                      {ver.diff_patch.split("\n").map((line, idx) => {
                        const isAdd = line.startsWith("+");
                        const isSub = line.startsWith("-");
                        return (
                          <div
                            key={idx}
                            className={`${
                              isAdd
                                ? "text-emerald-400 bg-emerald-950/20"
                                : isSub
                                ? "text-rose-400 bg-rose-950/20"
                                : "text-slate-400"
                            } whitespace-pre`}
                          >
                            {line}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="text-[10px] font-mono text-slate-500 flex items-center space-x-2">
                    <Clock className="w-3 h-3" />
                    <span>Created: {new Date(ver.created_at).toLocaleString()}</span>
                    {ver.approved_at && (
                      <span>• Approved: {new Date(ver.approved_at).toLocaleString()}</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
