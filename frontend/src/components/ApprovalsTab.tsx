import React, { useState, useEffect } from "react";
import {
  ShieldAlert,
  RefreshCw,
  Terminal,
  FileCode,
  Folder,
  FileText,
  Activity,
  ShieldCheck,
  Search,
} from "lucide-react";
import { api } from "../lib/api";
import type { WorkspaceApprovalItem, WorkspaceAuditItem, WorkspaceFileItem } from "../lib/api";
import { ApprovalModal } from "./ApprovalModal";

export const ApprovalsTab: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<"approvals" | "audit" | "files">("approvals");
  const [approvals, setApprovals] = useState<WorkspaceApprovalItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<WorkspaceAuditItem[]>([]);
  const [files, setFiles] = useState<WorkspaceFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedApproval, setSelectedApproval] = useState<WorkspaceApprovalItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const loadData = async () => {
    setLoading(true);
    try {
      const [apprRes, auditRes, filesRes] = await Promise.all([
        api.getWorkspaceApprovals(),
        api.getWorkspaceAudit(50),
        api.getWorkspaceFiles(".").catch(() => ({ success: true, items: [], relative_path: "." })),
      ]);
      if (apprRes.success) setApprovals(apprRes.approvals);
      if (auditRes.success) setAuditLogs(auditRes.logs);
      if (filesRes.success && filesRes.items) setFiles(filesRes.items);
    } catch (e) {
      console.error("Failed to load workspace data:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const syncWorkspace = () => {
      Promise.all([
        api.getWorkspaceApprovals(),
        api.getWorkspaceAudit(50),
        api.getWorkspaceFiles(".").catch(() => ({ success: true, items: [], relative_path: "." })),
      ])
        .then(([apprRes, auditRes, filesRes]) => {
          if (!active) return;
          if (apprRes.success) setApprovals(apprRes.approvals);
          if (auditRes.success) setAuditLogs(auditRes.logs);
          if (filesRes.success && filesRes.items) setFiles(filesRes.items);
        })
        .catch((e) => {
          console.error("Failed to load workspace data:", e);
        });
    };

    const kick = setTimeout(syncWorkspace, 0);
    const interval = setInterval(syncWorkspace, 10000);
    return () => {
      active = false;
      clearTimeout(kick);
      clearInterval(interval);
    };
  }, []);

  const handleOpenModal = (appr: WorkspaceApprovalItem) => {
    setSelectedApproval(appr);
    setIsModalOpen(true);
  };

  const handleResolved = () => {
    loadData();
  };

  const filteredApprovals = approvals.filter((a) => {
    if (statusFilter !== "all" && a.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        a.id.toLowerCase().includes(q) ||
        a.target.toLowerCase().includes(q) ||
        a.tool.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pendingCount = approvals.filter((a) => a.status === "pending").length;

  return (
    <div className="flex flex-col h-full bg-cyber-950 p-4 sm:p-6 overflow-y-auto">
      {/* Top Banner & Diagnostics */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-4 border-b border-cyber-border/60 gap-3">
        <div>
          <div className="flex items-center space-x-2">
            <h2 className="text-lg font-bold text-white flex items-center space-x-2">
              <ShieldAlert className="w-5 h-5 text-amber-400" />
              <span>Workspace Security & Approvals</span>
            </h2>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                {pendingCount} Pending Review
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Human-in-the-loop authorization gates and immutable audit logging for sandboxed <code>./workspace</code> actions.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-300 hover:text-white text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
            title="Refresh Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Subtab Selector */}
      <div className="flex items-center space-x-2 mb-4">
        <button
          type="button"
          onClick={() => setActiveSubTab("approvals")}
          className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer ${
            activeSubTab === "approvals"
              ? "bg-amber-500/20 border border-amber-500/50 text-amber-300"
              : "bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Approvals Queue ({approvals.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab("audit")}
          className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer ${
            activeSubTab === "audit"
              ? "bg-cyan-500/20 border border-cyan-500/50 text-cyan-300"
              : "bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white"
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Audit Log ({auditLogs.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab("files")}
          className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer ${
            activeSubTab === "files"
              ? "bg-emerald-500/20 border border-emerald-500/50 text-emerald-300"
              : "bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white"
          }`}
        >
          <Folder className="w-3.5 h-3.5" />
          <span>Workspace Sandbox ({files.length})</span>
        </button>
      </div>

      {/* SUBTAB 1: APPROVALS QUEUE */}
      {activeSubTab === "approvals" && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center space-x-2">
              <span className="text-xs font-mono text-slate-400">Filter:</span>
              {["all", "pending", "approved", "rejected"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono capitalize cursor-pointer transition-colors ${
                    statusFilter === st
                      ? "bg-cyber-700 text-white font-bold border border-cyan-500/40"
                      : "bg-cyber-900 text-slate-400 hover:text-white border border-cyber-border"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search approval ID or target..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-cyber-900 border border-cyber-border text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Approvals Table / Card List */}
          {filteredApprovals.length === 0 ? (
            <div className="glass-card p-8 text-center rounded-2xl border border-cyber-border">
              <ShieldCheck className="w-10 h-10 text-emerald-400/60 mx-auto mb-2" />
              <p className="text-sm font-mono text-slate-300">No actions matching filter criteria.</p>
              <p className="text-xs text-slate-500 mt-1">Mutating workspace actions will appear here for human authorization.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredApprovals.map((appr) => {
                const isPending = appr.status === "pending";
                return (
                  <div
                    key={appr.id}
                    className={`glass-card p-4 rounded-xl border transition-all ${
                      isPending
                        ? "border-amber-500/40 bg-amber-950/10 hover:border-amber-500/70"
                        : "border-cyber-border hover:border-cyber-border/80"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center space-x-2 mb-1.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${
                              appr.status === "pending"
                                ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                                : appr.status === "approved" || appr.status === "executed"
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                : "bg-rose-500/20 text-rose-300 border-rose-500/40"
                            }`}
                          >
                            {appr.status}
                          </span>
                          <span className="text-xs font-mono font-bold text-white flex items-center space-x-1">
                            {appr.tool === "execute_command" ? (
                              <>
                                <Terminal className="w-3 h-3 text-cyan-400 inline" />
                                <span>execute_command</span>
                              </>
                            ) : (
                              <>
                                <FileCode className="w-3 h-3 text-purple-400 inline" />
                                <span>write_workspace_file</span>
                              </>
                            )}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">#{appr.id}</span>
                        </div>

                        <p className="text-xs font-mono text-cyan-300 break-all mb-1">
                          Target: <span className="font-semibold">{appr.target}</span>
                        </p>

                        <div className="flex items-center space-x-3 text-[11px] text-slate-400 font-mono">
                          <span>Requested by: {appr.requested_by}</span>
                          <span>•</span>
                          <span>{new Date(appr.created_at).toLocaleString()}</span>
                          {appr.resolved_by && <span>• Resolved by: {appr.resolved_by}</span>}
                        </div>
                      </div>

                      <div className="flex items-center space-x-2 flex-shrink-0">
                        {isPending ? (
                          <button
                            type="button"
                            onClick={() => handleOpenModal(appr)}
                            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-mono text-xs font-bold transition-all shadow-md shadow-amber-950 cursor-pointer"
                          >
                            Review & Authorize
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenModal(appr)}
                            className="px-3 py-1.5 rounded-lg bg-cyber-900 border border-cyber-border text-slate-300 hover:text-white font-mono text-xs transition-colors cursor-pointer"
                          >
                            View Details
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: AUDIT LOG */}
      {activeSubTab === "audit" && (
        <div className="space-y-3 font-mono text-xs">
          <div className="glass-panel p-3 rounded-xl border border-cyber-border flex items-center justify-between text-slate-400">
            <span>Showing latest {auditLogs.length} audited operations</span>
            <span className="text-[11px] text-emerald-400">● Live Audit Tracking Active</span>
          </div>

          <div className="space-y-2">
            {auditLogs.map((log) => {
              const isBlocked = log.status === "blocked_security";
              return (
                <div
                  key={log.id}
                  className={`p-3 rounded-xl border bg-cyber-900/60 ${
                    isBlocked
                      ? "border-rose-500/50 bg-rose-950/20 text-rose-200"
                      : "border-cyber-border text-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center space-x-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          isBlocked
                            ? "bg-rose-500/30 text-rose-300"
                            : log.status === "executed" || log.status === "approved"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-slate-700 text-slate-300"
                        }`}
                      >
                        {log.status}
                      </span>
                      <span className="font-bold text-white">{log.action}</span>
                      <span className="text-slate-400">→</span>
                      <span className="text-cyan-300 truncate max-w-xs">{log.target}</span>
                    </div>
                    <span className="text-[10px] text-slate-500">
                      {log.created_at ? new Date(log.created_at).toLocaleTimeString() : ""}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                    <span>Actor: {log.actor}</span>
                    {log.details && <span className="text-slate-500 truncate max-w-sm">{log.details}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTAB 3: WORKSPACE SANDBOX FILES */}
      {activeSubTab === "files" && (
        <div className="glass-card p-4 rounded-xl border border-cyber-border space-y-3 font-mono text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-cyber-border/60 text-slate-400">
            <span>Sandboxed Folder: <code>./workspace</code></span>
            <span>Total: {files.length} items</span>
          </div>

          {files.length === 0 ? (
            <p className="text-slate-500 py-4 text-center">Workspace folder is empty.</p>
          ) : (
            <div className="space-y-1.5">
              {files.map((file) => (
                <div
                  key={file.path}
                  className="flex items-center justify-between p-2 rounded-lg bg-cyber-900 border border-cyber-border text-slate-300"
                >
                  <div className="flex items-center space-x-2">
                    {file.is_dir ? (
                      <Folder className="w-4 h-4 text-amber-400" />
                    ) : (
                      <FileText className="w-4 h-4 text-cyan-400" />
                    )}
                    <span className="font-semibold text-white">{file.path}</span>
                  </div>
                  <span className="text-[11px] text-slate-500">{file.size_bytes} bytes</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active Modal */}
      {selectedApproval && (
        <ApprovalModal
          approval={selectedApproval}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onResolved={handleResolved}
        />
      )}
    </div>
  );
};
