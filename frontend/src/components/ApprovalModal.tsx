import React, { useState } from "react";
import { AlertTriangle, CheckCircle, XCircle, Terminal, FileCode, Clock, ShieldCheck, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import type { WorkspaceApprovalItem } from "../lib/api";

interface ApprovalModalProps {
  approval: WorkspaceApprovalItem;
  isOpen: boolean;
  onClose: () => void;
  onResolved: (status: "approved" | "rejected", result?: any) => void;
}

export const ApprovalModal: React.FC<ApprovalModalProps> = ({
  approval,
  isOpen,
  onClose,
  onResolved,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  let parsedPayload: any = {};
  try {
    parsedPayload = JSON.parse(approval.payload);
  } catch {
    parsedPayload = { raw: approval.payload };
  }

  const handleApprove = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.approveWorkspaceAction(approval.id);
      if (res.success) {
        onResolved("approved", res.result);
        onClose();
      } else {
        setError(res.error || "Approval execution failed.");
      }
    } catch (e: any) {
      setError(e.message || "Failed to submit approval.");
    } finally {
      setLoading(false);
    }
  };

  const handleReject = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.rejectWorkspaceAction(approval.id, "Rejected via Web Dashboard");
      if (res.success) {
        onResolved("rejected");
        onClose();
      } else {
        setError(res.error || "Rejection failed.");
      }
    } catch (e: any) {
      setError(e.message || "Failed to submit rejection.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="glass-card w-full max-w-lg border border-amber-500/40 shadow-2xl rounded-2xl overflow-hidden p-6 relative">
        {/* Header */}
        <div className="flex items-center space-x-3 mb-4 pb-3 border-b border-cyber-border/60">
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <AlertTriangle className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center space-x-2">
              <span>Security Guard: Approval Required</span>
            </h3>
            <p className="text-xs text-slate-400">Human-in-the-Loop authorization gate</p>
          </div>
        </div>

        {/* Request Details */}
        <div className="space-y-3 mb-5 font-mono text-xs">
          <div className="flex items-center justify-between p-2 rounded-lg bg-cyber-900 border border-cyber-border">
            <span className="text-slate-400">Action:</span>
            <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold flex items-center space-x-1">
              {approval.tool === "execute_command" ? (
                <>
                  <Terminal className="w-3 h-3 inline mr-1" />
                  <span>Execute Shell Command</span>
                </>
              ) : (
                <>
                  <FileCode className="w-3 h-3 inline mr-1" />
                  <span>Write Workspace File</span>
                </>
              )}
            </span>
          </div>

          <div className="p-2.5 rounded-lg bg-cyber-900/90 border border-cyber-border">
            <span className="text-slate-400 block mb-1">Target:</span>
            <span className="text-emerald-300 break-all select-all font-bold">
              {approval.target}
            </span>
          </div>

          {/* Payload Preview */}
          <div className="p-3 rounded-lg bg-cyber-950 border border-cyber-border max-h-48 overflow-y-auto">
            <span className="text-slate-400 block mb-1 text-[11px]">Command / Payload Preview:</span>
            {approval.tool === "execute_command" ? (
              <pre className="text-cyan-300 text-xs whitespace-pre-wrap select-all">
                $ {parsedPayload.command || approval.target}
              </pre>
            ) : (
              <pre className="text-slate-200 text-xs whitespace-pre-wrap select-all">
                {parsedPayload.content || "(empty file)"}
              </pre>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center space-x-1">
              <Clock className="w-3 h-3 text-slate-500" />
              <span>Requested by: {approval.requested_by}</span>
            </span>
            <span>ID: <code className="text-amber-400">{approval.id}</code></span>
          </div>
        </div>

        {/* Error Notice */}
        {error && (
          <div className="mb-4 p-2.5 rounded-lg bg-rose-950/80 border border-rose-500/40 text-rose-300 text-xs font-mono">
            ⚠️ {error}
          </div>
        )}

        {/* Scope Notice */}
        <div className="mb-5 p-2 rounded-lg bg-indigo-950/30 border border-indigo-500/20 text-[11px] text-slate-400 flex items-center space-x-2">
          <ShieldCheck className="w-4 h-4 text-indigo-400 flex-shrink-0" />
          <span>Action will be executed strictly within the sandboxed <code>./workspace</code> folder.</span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end space-x-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl border border-cyber-border bg-cyber-900 text-slate-300 hover:text-white text-xs font-mono transition-colors cursor-pointer"
          >
            Dismiss
          </button>

          <button
            type="button"
            onClick={handleReject}
            disabled={loading}
            className="px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-950 text-rose-300 hover:text-white text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
          >
            <XCircle className="w-3.5 h-3.5 text-rose-400" />
            <span>Reject</span>
          </button>

          <button
            type="button"
            onClick={handleApprove}
            disabled={loading}
            className="px-5 py-2 rounded-xl border border-emerald-500/50 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center space-x-1.5 shadow-lg shadow-emerald-950/60 transition-all cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Executing...</span>
              </>
            ) : (
              <>
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Approve & Execute</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
