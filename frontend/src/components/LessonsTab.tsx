import React, { useState, useEffect } from "react";
import {
  BookOpen,
  Search,
  RefreshCw,
  Lightbulb,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Clock,
  Sparkles,
} from "lucide-react";
import { api } from "../lib/api";
import type { LessonItem } from "../lib/api";

export const LessonsTab: React.FC = () => {
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fetchLessons = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getLessons(100);
      setLessons(res.lessons || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Failed to retrieve lessons: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLessons();
  }, []);

  const filteredLessons = lessons.filter((l) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      l.task_query.toLowerCase().includes(q) ||
      l.what_worked.toLowerCase().includes(q) ||
      l.what_failed.toLowerCase().includes(q) ||
      l.what_to_do_differently.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 flex flex-col h-full bg-cyber-950 p-4 sm:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto w-full space-y-6">
        {/* Header Banner */}
        <div className="glass-panel p-6 rounded-2xl border border-cyber-border shadow-cyber-card relative overflow-hidden">
          <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl -z-10 pointer-events-none" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-glow-cyan">
                <BookOpen className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold font-mono tracking-wide text-white flex items-center gap-2">
                  AUTONOMOUS REFLECTION & LESSONS
                  <span className="text-xs font-mono font-normal px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300">
                    Phase 4 Self-Improvement
                  </span>
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Steve analyzes completed pipelines, captures operational insights, and applies them before complex tasks.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={fetchLessons}
              disabled={loading}
              className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-xs font-mono text-slate-300 hover:text-white hover:border-cyan-500/40 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
              <span>Refresh Lessons</span>
            </button>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6 pt-6 border-t border-cyber-border/60">
            <div className="bg-cyber-900/60 p-3.5 rounded-xl border border-cyber-border/80 flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Lightbulb className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">RECORDED LESSONS</div>
                <div className="text-lg font-bold font-mono text-white">{lessons.length}</div>
              </div>
            </div>

            <div className="bg-cyber-900/60 p-3.5 rounded-xl border border-cyber-border/80 flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">ACTIVE STUDY INTEGRATION</div>
                <div className="text-lg font-bold font-mono text-emerald-400">Enabled (study tool)</div>
              </div>
            </div>

            <div className="bg-cyber-900/60 p-3.5 rounded-xl border border-cyber-border/80 flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">PERSISTENCE STORAGE</div>
                <div className="text-lg font-bold font-mono text-cyan-300">Cloudflare D1 & SQLite</div>
              </div>
            </div>
          </div>
        </div>

        {/* Error notification */}
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-mono flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 transform -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reflections by task directive, success pattern, or refinement..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-cyber-900 border border-cyber-border text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/60 font-mono"
          />
        </div>

        {/* Lessons List */}
        {loading && lessons.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-slate-500 font-mono text-xs">
            <RefreshCw className="w-6 h-6 animate-spin text-cyan-400 mb-2" />
            <span>RETRIEVING AUDITED REFLECTIONS...</span>
          </div>
        ) : filteredLessons.length === 0 ? (
          <div className="glass-panel p-10 rounded-2xl border border-cyber-border text-center space-y-3">
            <BookOpen className="w-10 h-10 text-slate-600 mx-auto" />
            <h3 className="text-sm font-mono font-bold text-slate-300">No reflection lessons found</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {search
                ? "No lessons match your active search filter."
                : "Steve records lessons automatically after completing complex tasks and tool pipelines."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredLessons.map((lesson) => (
              <div
                key={lesson.id}
                className="glass-panel p-5 rounded-2xl border border-cyber-border hover:border-cyan-500/40 transition-all space-y-3 relative group"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
                      TASK QUERY
                    </span>
                    <h3 className="text-sm font-semibold font-mono text-white">
                      "{lesson.task_query}"
                    </h3>
                  </div>
                  <div className="flex items-center space-x-1.5 text-[11px] font-mono text-slate-500">
                    <Clock className="w-3 h-3" />
                    <span>{new Date(lesson.created_at).toLocaleString()}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
                  {/* What Worked */}
                  <div className="bg-emerald-950/20 p-3 rounded-xl border border-emerald-500/20 space-y-1">
                    <div className="flex items-center space-x-1.5 text-emerald-400 font-mono text-[11px] font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>WHAT WORKED</span>
                    </div>
                    <p className="text-slate-300 leading-relaxed text-[11px]">
                      {lesson.what_worked || "No specific highlights recorded."}
                    </p>
                  </div>

                  {/* What Failed */}
                  <div className="bg-rose-950/20 p-3 rounded-xl border border-rose-500/20 space-y-1">
                    <div className="flex items-center space-x-1.5 text-rose-400 font-mono text-[11px] font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>WHAT FAILED</span>
                    </div>
                    <p className="text-slate-300 leading-relaxed text-[11px]">
                      {lesson.what_failed || "None. Task converged without runtime faults."}
                    </p>
                  </div>

                  {/* What To Do Differently */}
                  <div className="bg-cyan-950/20 p-3 rounded-xl border border-cyan-500/20 space-y-1">
                    <div className="flex items-center space-x-1.5 text-cyan-400 font-mono text-[11px] font-bold">
                      <TrendingUp className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>STRATEGY REFINEMENT</span>
                    </div>
                    <p className="text-slate-300 leading-relaxed text-[11px]">
                      {lesson.what_to_do_differently || "Maintain current tool execution order."}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
