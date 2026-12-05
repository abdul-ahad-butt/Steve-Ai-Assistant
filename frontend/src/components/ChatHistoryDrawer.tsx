import React, { useState, useEffect, useCallback } from "react";
import {
  Plus,
  Trash2,
  FolderCode,
  Clock,
  Search,
  RefreshCw,
  Loader2,
} from "lucide-react";
import { api, type ChatSessionItem, type SavedProjectItem } from "../lib/api";

interface ChatHistoryDrawerProps {
  isOpen: boolean;
  onClose?: () => void;
  onToggle?: () => void;
  currentSessionId: string | null;
  onSelectSession: (session: ChatSessionItem) => void;
  onNewChat: () => void;
  onSelectProject?: (project: SavedProjectItem) => void;
}

export const ChatHistoryDrawer: React.FC<ChatHistoryDrawerProps> = ({
  isOpen,
  onClose,
  currentSessionId,
  onSelectSession,
  onNewChat,
}) => {
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.getChatSessions();
      setSessions(res.sessions || []);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncSessions = () => {
      api
        .getChatSessions()
        .then((res) => {
          if (active) setSessions(res.sessions || []);
        })
        .catch(() => {});
    };

    const kick = setTimeout(syncSessions, 0);
    window.addEventListener("steve:sessions-updated", syncSessions);
    return () => {
      active = false;
      clearTimeout(kick);
      window.removeEventListener("steve:sessions-updated", syncSessions);
    };
  }, []);

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm("Delete this chat session?")) return;
    setDeletingId(id);
    try {
      await api.deleteChatSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (currentSessionId === id) {
        onNewChat();
      }
    } catch {
      // Ignore
    } finally {
      setDeletingId(null);
    }
  };

  const filtered = sessions.filter((s) =>
    (s.title || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
    (s.last_message || "").toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <aside
      className={`relative z-20 flex flex-col bg-[#070c18] border-r border-cyber-border transition-all duration-300 ease-in-out shrink-0 ${
        isOpen ? "w-72 sm:w-80" : "w-0 overflow-hidden border-r-0"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-3.5 border-b border-cyber-border bg-[#0b1324]/90">
        <div className="flex items-center space-x-2">
          <img
            src="/steve/steve_portrait.png"
            alt="Steve"
            className="w-5 h-5 rounded-full object-cover object-top border border-cyan-400/50 shadow-glow-cyan shrink-0"
            onError={(e) => {
              (e.currentTarget as HTMLElement).style.display = "none";
            }}
          />
          <span className="text-xs font-bold text-white font-mono tracking-wide">
            Chat & Project Vault
          </span>
        </div>
        <div className="flex items-center space-x-1.5">
          <button
            type="button"
            onClick={onNewChat}
            className="p-1.5 rounded-lg bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 hover:from-cyan-500/30 hover:to-emerald-500/30 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center space-x-1 cursor-pointer transition-all shadow-glow-cyan"
            title="Start Fresh Chat Session"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New Chat</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-white text-xs cursor-pointer"
              title="Close Drawer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Search Input */}
      <div className="p-2.5 border-b border-cyber-border/60 bg-[#090e1c]">
        <div className="flex items-center bg-[#050812] border border-[#1b263b] rounded-lg px-2.5 py-1.5 focus-within:border-cyan-500/60">
          <Search className="w-3.5 h-3.5 text-slate-500 mr-2 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations..."
            className="w-full bg-transparent text-[11px] text-slate-200 placeholder-slate-600 outline-none font-mono"
          />
        </div>
      </div>

      {/* Session Threads List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#131d2e] p-1.5 space-y-1">
        {loading && sessions.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 font-mono">
            Loading sessions from D1 Edge...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 font-mono">
            {searchQuery ? "No matching sessions" : "No past conversations yet"}
          </div>
        ) : (
          filtered.map((s) => {
            const isSelected = s.id === currentSessionId;
            return (
              <div
                key={s.id}
                onClick={() => onSelectSession(s)}
                className={`group p-2.5 rounded-xl cursor-pointer transition-all border ${
                  isSelected
                    ? "bg-[#111c33] border-cyan-500/50 text-white shadow-glow-sm"
                    : "bg-[#080d1a] border-transparent hover:bg-[#0d1629] hover:border-slate-800 text-slate-300"
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-semibold truncate leading-tight flex-1">
                    {s.title || "Untitled Session"}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, s.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-400 transition-opacity"
                    title="Delete session"
                  >
                    {deletingId === s.id ? (
                      <Loader2 className="w-3 h-3 animate-spin text-rose-400" />
                    ) : (
                      <Trash2 className="w-3 h-3" />
                    )}
                  </button>
                </div>

                {s.last_message && (
                  <p className="text-[11px] text-slate-500 truncate mt-1 line-clamp-1">
                    {s.last_message}
                  </p>
                )}

                <div className="flex items-center justify-between mt-2 pt-1 border-t border-[#131f33]/60 text-[10px] text-slate-500 font-mono">
                  <span className="flex items-center space-x-1">
                    <Clock className="w-3 h-3 text-slate-600" />
                    <span>{new Date(s.updated_at || s.created_at).toLocaleDateString([], { month: "short", day: "numeric" })}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#0a1122] border border-[#18263f] text-slate-400">
                    {s.message_count || 1} msgs
                  </span>
                </div>

                {s.active_project_id && (
                  <div className="mt-1.5 flex items-center space-x-1 text-[10px] text-emerald-400 font-mono bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-500/20">
                    <FolderCode className="w-3 h-3 shrink-0" />
                    <span className="truncate">Active Project Linked</span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer Info */}
      <div className="p-3 border-t border-cyber-border bg-[#090e1c] flex items-center justify-between text-[10px] font-mono text-slate-500">
        <span>Tier 1: Cloudflare D1 Edge</span>
        <button
          type="button"
          onClick={fetchSessions}
          className="hover:text-cyan-400 transition-colors cursor-pointer"
          title="Refresh Sessions"
        >
          <RefreshCw className="w-3 h-3" />
        </button>
      </div>
    </aside>
  );
};
