import React, { useState, useEffect } from "react";
import {
  Brain,
  Search,
  Plus,
  Trash2,
  Edit3,
  ShieldAlert,
  Sparkles,
  RefreshCw,
  Tag,
  Clock,
  CheckCircle,
  AlertCircle,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import type { MemoryItem } from "../lib/api";

const SENSITIVE_KEYWORDS = [
  /sk-[a-zA-Z0-9_-]{15,}/i,
  /AIza[0-9A-Za-z-_]{25,}/i,
  /gh[pousr]_[A-Za-z0-9_]{25,}/i,
  /AKIA[0-9A-Z]{16}/i,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /(?:password|passwd|pwd)\s*(?:is|=|:)\s*["']?[^\s"']{4,}["']?/i,
  /(?:api[_-]?key|secret[_-]?key)\s*(?:is|=|:)\s*["']?[^\s"']{8,}["']?/i,
];

export const MemoryTab: React.FC = () => {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryItem | null>(null);
  const [factInput, setFactInput] = useState("");
  const [categoryInput, setCategoryInput] = useState("general");
  const [submitting, setSubmitting] = useState(false);
  const [sensitiveWarning, setSensitiveWarning] = useState<string | null>(null);

  // Interactive Recall Test state
  const [recallQuery, setRecallQuery] = useState("");
  const [recalledList, setRecalledList] = useState<MemoryItem[] | null>(null);
  const [recalling, setRecalling] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [purging, setPurging] = useState(false);

  const fetchMemories = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getMemories(search);
      setMemories(res.memories || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Failed to load persistent memories: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSyncFromLessons = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await api.syncMemoriesFromLessons();
      if (res.synced > 0) {
        setSuccess(`Successfully synchronized ${res.synced} lesson(s) into persistent memory!`);
      } else {
        setSuccess("All lessons are already synchronized with memory.");
      }
      await fetchMemories();
      setTimeout(() => setSuccess(null), 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Sync failed: ${msg}`);
    } finally {
      setSyncing(false);
    }
  };

  const handlePurgeMentorNoise = async () => {
    setPurging(true);
    setError(null);
    try {
      const res = await api.purgeMentorNoise();
      setSuccess(`Purged ${res.purgedCount} robotic mentor directive(s) from persistent memory.`);
      await fetchMemories();
      setTimeout(() => setSuccess(null), 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Purge failed: ${msg}`);
    } finally {
      setPurging(false);
    }
  };

  // Fetch memories cleanly on mount and when search changes (NO auto-sync pollution)
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api
        .getMemories(search.trim() || undefined)
        .then((res) => {
          if (!active) return;
          setMemories(res.memories || []);
          setError(null);
        })
        .catch((err: unknown) => {
          if (!active) return;
          const msg = err instanceof Error ? err.message : String(err);
          setError(`Failed to load memories: ${msg}`);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search]);

  // Real-time client-side sensitive content guard
  const handleFactChange = (val: string) => {
    setFactInput(val);
    const hasSensitive = SENSITIVE_KEYWORDS.some((re) => re.test(val));
    if (hasSensitive) {
      setSensitiveWarning(
        "Security Alert: This text appears to contain a password, API key, or credential. Steve strictly rejects storing secrets in memory."
      );
    } else {
      setSensitiveWarning(null);
    }
  };

  const handleOpenAdd = () => {
    setEditingMemory(null);
    setFactInput("");
    setCategoryInput("general");
    setSensitiveWarning(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (mem: MemoryItem) => {
    setEditingMemory(mem);
    setFactInput(mem.fact);
    setCategoryInput(mem.category || "general");
    setSensitiveWarning(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factInput.trim() || submitting) return;

    if (sensitiveWarning) {
      setError("Cannot save: Remove sensitive credentials before committing to memory.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      if (editingMemory) {
        await api.updateMemory(editingMemory.id, factInput.trim(), categoryInput.trim());
        setSuccess("Memory updated successfully.");
      } else {
        await api.addMemory(factInput.trim(), categoryInput.trim());
        setSuccess("New fact saved to persistent memory.");
      }
      setModalOpen(false);
      await fetchMemories();
      setTimeout(() => setSuccess(null), 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want Steve to forget this memory record?")) return;
    try {
      await api.deleteMemory(id);
      setSuccess("Memory record purged.");
      await fetchMemories();
      setTimeout(() => setSuccess(null), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Failed to delete: ${msg}`);
    }
  };

  const handleRunRecallTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recallQuery.trim() || recalling) return;
    setRecalling(true);
    try {
      const res = await api.recallMemories(recallQuery.trim(), 5);
      setRecalledList(res.memories);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Recall query failed: ${msg}`);
    } finally {
      setRecalling(false);
    }
  };

  const filteredMemories = memories.filter((m) => {
    if (selectedCategory === "all") return true;
    return (m.category || "general").toLowerCase() === selectedCategory.toLowerCase();
  });

  const uniqueCategories = Array.from(
    new Set(memories.map((m) => (m.category || "general").toLowerCase()))
  );

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-cyber-950 p-4 sm:p-8 space-y-6">
      {/* Header Banner */}
      <div className="max-w-6xl w-full mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-cyber-border">
        <div>
          <div className="flex items-center space-x-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-purple-950/80 border border-purple-500/40 flex items-center justify-center text-purple-400">
              <Brain className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold font-mono tracking-tight text-white">
              Persistent Memory Core
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyber-850 border border-purple-500/30 text-purple-300">
              D1 + Semantic Recall
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Stores persistent facts, user preferences, and architectural guidelines. Filtered against credentials and secrets.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            type="button"
            onClick={fetchMemories}
            className="p-2.5 rounded-xl bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white transition-colors cursor-pointer"
            title="Refresh Memories"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          </button>
          <button
            type="button"
            onClick={handlePurgeMentorNoise}
            disabled={purging}
            className="px-3.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900/90 border border-rose-500/40 text-rose-300 font-semibold text-xs font-mono flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50"
            title="Purge all robotic mentor-generated directives from persistent memory core"
          >
            <Trash2 className={`w-3.5 h-3.5 ${purging ? "animate-spin text-rose-400" : "text-rose-400"}`} />
            <span>{purging ? "Purging..." : "Purge Mentor Noise"}</span>
          </button>
          <button
            type="button"
            onClick={handleSyncFromLessons}
            disabled={syncing}
            className="px-3.5 py-2 rounded-xl bg-purple-950/80 hover:bg-purple-900 border border-purple-500/40 text-purple-300 font-semibold text-xs font-mono flex items-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
            title="Synchronize all learned lessons into memory cards"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin text-purple-400" : ""}`} />
            <span>Sync All Lessons</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-cyber-950 font-semibold text-xs font-mono flex items-center space-x-2 shadow-glow-cyan transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Remember New Fact</span>
          </button>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="max-w-6xl w-full mx-auto p-3.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-300 text-xs font-mono flex items-center justify-between animate-fade-in">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-rose-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {success && (
        <div className="max-w-6xl w-full mx-auto p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 text-xs font-mono flex items-center space-x-2 animate-fade-in">
          <CheckCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <div className="max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Memory List & Filters (2 cols) */}
        <div className="lg:col-span-2 space-y-4">
          {/* Search & Category Filter Toolbar */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search memories by keyword, preference, or tag..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-200 text-xs focus:outline-none focus:border-cyan-400 font-mono transition-colors"
              />
            </div>

            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 sm:pb-0">
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                  selectedCategory === "all"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                    : "bg-cyber-900 text-slate-400 border border-cyber-border hover:text-white"
                }`}
              >
                All ({memories.length})
              </button>
              {uniqueCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono capitalize transition-colors cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-purple-500/20 text-purple-300 border border-purple-500/40"
                      : "bg-cyber-900 text-slate-400 border border-cyber-border hover:text-white"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Cards Grid */}
          {loading ? (
            <div className="p-12 text-center text-xs font-mono text-slate-500 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
              <span>Scanning D1 Persistent Memory Stores...</span>
            </div>
          ) : filteredMemories.length === 0 ? (
            <div className="glass-panel p-10 text-center rounded-2xl border border-cyber-border text-slate-400 text-xs font-mono space-y-2">
              <Brain className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-slate-300 font-semibold">No memories recorded yet</p>
              <p className="text-slate-500 max-w-sm mx-auto">
                Ask Steve in chat (e.g. &quot;Remember that I prefer TypeScript&quot;) or click &quot;Remember New Fact&quot; above to store persistent facts.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMemories.map((mem) => (
                <div
                  key={mem.id}
                  className="glass-panel p-4 rounded-xl border border-cyber-border hover:border-cyan-500/40 transition-all flex flex-col sm:flex-row sm:items-start justify-between gap-3 group"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center space-x-2">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950/70 border border-purple-500/40 text-purple-300 capitalize flex items-center space-x-1">
                        <Tag className="w-2.5 h-2.5" />
                        <span>{mem.category || "general"}</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">ID: {mem.id}</span>
                    </div>

                    <p className="text-sm text-slate-200 font-sans leading-relaxed break-words">
                      {mem.fact}
                    </p>

                    <div className="flex items-center space-x-3 text-[11px] font-mono text-slate-500">
                      <span className="flex items-center space-x-1">
                        <Clock className="w-3 h-3 text-slate-600" />
                        <span>{new Date(mem.created_at).toLocaleDateString()}</span>
                      </span>
                      <span>Source: {mem.source || "user"}</span>
                    </div>
                  </div>

                  <div className="flex items-center space-x-1 sm:opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(mem)}
                      className="p-1.5 rounded-lg bg-cyber-900 hover:bg-cyber-850 text-slate-400 hover:text-cyan-300 border border-cyber-border transition-colors cursor-pointer"
                      title="Edit Memory"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(mem.id)}
                      className="p-1.5 rounded-lg bg-cyber-900 hover:bg-rose-950/70 text-slate-400 hover:text-rose-400 border border-cyber-border transition-colors cursor-pointer"
                      title="Forget Memory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Semantic Recall Simulator & Security Guard */}
        <div className="space-y-6">
          {/* Recall Simulator Widget */}
          <div className="glass-panel p-5 rounded-2xl border border-cyan-500/30 space-y-4">
            <div className="flex items-center space-x-2 text-cyan-300">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider">
                Context Recall Test
              </h3>
            </div>
            <p className="text-[11px] text-slate-400">
              Test how Steve matches queries against memories at the start of each task.
            </p>

            <form onSubmit={handleRunRecallTest} className="space-y-2.5">
              <input
                type="text"
                placeholder="e.g. 'what language do I prefer?'"
                value={recallQuery}
                onChange={(e) => setRecallQuery(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-200 text-xs focus:outline-none focus:border-cyan-400 font-mono"
              />
              <button
                type="submit"
                disabled={recalling || !recallQuery.trim()}
                className="w-full py-2 rounded-xl bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 text-xs font-mono font-semibold transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center space-x-1.5"
              >
                {recalling ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Brain className="w-3.5 h-3.5" />
                )}
                <span>Run Recall Query</span>
              </button>
            </form>

            {recalledList !== null && (
              <div className="pt-2 border-t border-cyber-border space-y-2">
                <div className="text-[10px] font-mono text-slate-400 flex items-center justify-between">
                  <span>Top Injected Memories:</span>
                  <span className="text-cyan-400">{recalledList.length} returned</span>
                </div>
                {recalledList.length === 0 ? (
                  <p className="text-[11px] font-mono text-slate-500 italic">No semantic match found.</p>
                ) : (
                  <div className="space-y-1.5">
                    {recalledList.map((m, idx) => (
                      <div
                        key={m.id}
                        className="p-2 rounded-lg bg-cyber-900/90 border border-cyan-500/20 text-[11px] font-mono"
                      >
                        <span className="text-cyan-400 font-semibold">{idx + 1}. </span>
                        <span className="text-purple-300">[{m.category}] </span>
                        <span className="text-slate-300">{m.fact}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Credential Filter Security Shield */}
          <div className="glass-panel p-5 rounded-2xl border border-rose-500/20 space-y-3">
            <div className="flex items-center space-x-2 text-rose-400">
              <ShieldAlert className="w-4 h-4" />
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider">
                Credential Zero-Trust Guard
              </h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Steve enforces strict zero-trust credential hygiene:
            </p>
            <ul className="text-[11px] font-mono text-slate-500 space-y-1 list-disc list-inside">
              <li>API Keys (OpenAI, Google, AWS, GitHub)</li>
              <li>JWT tokens, passwords & bearer headers</li>
              <li>Cryptographic private keys & certificates</li>
            </ul>
            <p className="text-[10px] text-slate-500">
              Any attempt to commit sensitive tokens is immediately rejected with a 400 Security Filter error.
            </p>
          </div>
        </div>
      </div>

      {/* Add / Edit Memory Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
          <div className="glass-panel w-full max-w-lg rounded-2xl border border-cyber-border shadow-2xl overflow-hidden">
            <div className="bg-cyber-900/90 px-6 py-4 border-b border-cyber-border flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Brain className="w-5 h-5 text-cyan-400" />
                <h2 className="text-sm font-bold text-white font-mono">
                  {editingMemory ? "Edit Memory Fact" : "Commit New Memory"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-mono text-slate-400 mb-1">
                  Fact / Information
                </label>
                <textarea
                  rows={3}
                  value={factInput}
                  onChange={(e) => handleFactChange(e.target.value)}
                  placeholder="e.g. 'User prefers TypeScript for all frontend and backend services.'"
                  required
                  className="w-full p-3 rounded-xl bg-cyber-900 border border-cyber-border text-slate-100 text-xs font-mono focus:outline-none focus:border-cyan-400 resize-none"
                />
                {sensitiveWarning && (
                  <div className="mt-2 p-2 rounded-lg bg-rose-950/80 border border-rose-500/50 text-rose-300 text-[11px] font-mono flex items-start space-x-1.5">
                    <ShieldAlert className="w-4 h-4 flex-shrink-0 text-rose-400 mt-0.5" />
                    <span>{sensitiveWarning}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-mono text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-cyber-900 border border-cyber-border text-slate-100 text-xs font-mono focus:outline-none focus:border-cyan-400 cursor-pointer"
                >
                  <option value="preference">Preference</option>
                  <option value="general">General</option>
                  <option value="project">Project / Architecture</option>
                  <option value="security">Security Guideline</option>
                  <option value="identity">Identity Fact</option>
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-400 text-xs font-mono hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !factInput.trim() || Boolean(sensitiveWarning)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-cyber-950 font-semibold text-xs font-mono shadow-glow-cyan transition-all disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Saving..." : editingMemory ? "Update Memory" : "Save to Memory"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
