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
  GraduationCap,
  Zap,
  Database,
} from "lucide-react";
import { api } from "../lib/api";
import type { LessonItem, DistillResponse } from "../lib/api";

const PRESET_TOPICS = [
  "Zero-Trust Network Architecture",
  "Linux Kernel Privilege Escalation Defense",
  "TypeScript Edge Compute Optimization",
  "Cloudflare D1 SQLite Sharding & Indexing",
  "Prompt Injection & SSRF Multi-Tier Defense",
];

export const LessonsTab: React.FC = () => {
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  // AI Mentor Distillation Studio State
  const [studyTopic, setStudyTopic] = useState("");
  const [selectedTeachers, setSelectedTeachers] = useState<string[]>([
    "gemini",
    "claude",
    "deepseek",
    "openai",
  ]);
  const [distilling, setDistilling] = useState(false);
  const [distillStep, setDistillStep] = useState<string | null>(null);
  const [distillSuccess, setDistillSuccess] = useState<string | null>(null);
  const [distillError, setDistillError] = useState<string | null>(null);

  const toggleTeacher = (teacher: string) => {
    setSelectedTeachers((prev) => {
      if (prev.includes(teacher)) {
        if (prev.length === 1) return prev; // Keep at least one
        return prev.filter((t) => t !== teacher);
      } else {
        return [...prev, teacher];
      }
    });
  };

  const selectAllTeachers = () => {
    setSelectedTeachers(["gemini", "claude", "deepseek", "openai"]);
  };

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

  const handleStartDistillation = async (topicToUse?: string) => {
    const targetTopic = (topicToUse || studyTopic).trim();
    if (!targetTopic) {
      setDistillError("Please enter a technical topic to distill.");
      return;
    }
    if (selectedTeachers.length === 0) {
      setDistillError("Please select at least one AI teacher model.");
      return;
    }

    setDistilling(true);
    setDistillError(null);
    setDistillSuccess(null);
    const teacherNames = selectedTeachers.map((t) => t.toUpperCase()).join(", ");
    setDistillStep(`Consulting Mentor AI (${teacherNames})...`);

    try {
      const stepTimer1 = setTimeout(() => {
        setDistillStep("Distilling technical reasoning, axioms & code patterns...");
      }, 1200);

      const stepTimer2 = setTimeout(() => {
        setDistillStep("Storing in Cloudflare D1 Lessons & Steve's Memory...");
      }, 2500);

      const res: DistillResponse = await api.distillLesson(
        targetTopic,
        selectedTeachers.length === 4 ? "consensus" : selectedTeachers
      );

      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setDistillStep("Updating local training dataset (train_dataset.jsonl)...");

      if (res.success && res.lesson) {
        setDistillSuccess(
          `Mastery Distilled: "${res.topic}" committed to D1 (+${res.training_pairs_count} synthetic training pairs for local Gemma LoRA dataset)!`
        );
        setStudyTopic("");
        // Prepend new lesson directly to active list
        setLessons((prev) => [res.lesson, ...prev.filter((l) => l.id !== res.lesson.id)]);
      } else {
        throw new Error("Distillation did not return a valid lesson payload.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setDistillError(`Distillation interrupted: ${msg}`);
    } finally {
      setDistilling(false);
      setDistillStep(null);
    }
  };

  const filteredLessons = lessons.filter((l) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const query = (l.task_query || l.directive || "").toLowerCase();
    const worked = (l.what_worked || l.insight || "").toLowerCase();
    const failed = (l.what_failed || "").toLowerCase();
    const diff = (l.what_to_do_differently || l.success_pattern || "").toLowerCase();
    return query.includes(q) || worked.includes(q) || failed.includes(q) || diff.includes(q);
  });

  return (
    <div className="flex-1 flex flex-col h-full bg-cyber-950 p-4 sm:p-6 overflow-y-auto">
      <div className="max-w-6xl mx-auto w-full space-y-6">
        {/* Header Banner */}
        <div className="glass-panel p-6 rounded-2xl border border-cyber-border shadow-cyber-card relative overflow-hidden">
          <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl -z-10 pointer-events-none" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 to-purple-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-glow-cyan">
                <GraduationCap className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold font-mono tracking-wide text-white flex items-center gap-2">
                  AUTONOMOUS REFLECTION & AI MENTOR HUB
                  <span className="text-xs font-mono font-normal px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300">
                    Phase 9 Distillation
                  </span>
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Steve queries external frontier models in the background to distill elite reasoning into local D1 lessons and fine-tuning datasets.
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
              <div className="w-9 h-9 rounded-lg bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">AI MENTORS INTEGRATION</div>
                <div className="text-lg font-bold font-mono text-purple-300">Gemini, Claude, DeepSeek, OpenAI</div>
              </div>
            </div>

            <div className="bg-cyber-900/60 p-3.5 rounded-xl border border-cyber-border/80 flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">LOCAL TRAINING DATASET</div>
                <div className="text-lg font-bold font-mono text-emerald-300">train_dataset.jsonl (Active)</div>
              </div>
            </div>
          </div>
        </div>

        {/* AI Mentor Knowledge Distillation & Training Studio */}
        <div className="glass-panel p-6 rounded-2xl border border-purple-500/30 shadow-2xl relative overflow-hidden bg-gradient-to-br from-purple-950/20 via-cyber-900/90 to-cyan-950/20 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-300">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold font-mono text-white uppercase tracking-wider flex items-center gap-2">
                  <span>Train Steve on Topic</span>
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[10px]">
                    AI Mentor Distillation Engine
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Worker queries selected teacher models in the background to distill elite technical reasoning, axioms, and code patterns directly into Steve's local brain.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={selectAllTeachers}
              className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 underline cursor-pointer self-start sm:self-auto"
            >
              Select All Mentors (Consensus)
            </button>
          </div>

          {/* Teacher Selection Multi-Select Chips */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-mono text-slate-400 mr-1">Consult Teachers:</span>
            {[
              { id: "gemini", label: "Google Gemini", icon: "⚡" },
              { id: "claude", label: "Anthropic Claude", icon: "🧠" },
              { id: "openai", label: "OpenAI (ChatGPT)", icon: "🟢" },
              { id: "deepseek", label: "DeepSeek", icon: "🔮" },
            ].map((teacher) => {
              const active = selectedTeachers.includes(teacher.id);
              return (
                <button
                  key={teacher.id}
                  type="button"
                  onClick={() => toggleTeacher(teacher.id)}
                  disabled={distilling}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-mono transition-all flex items-center space-x-1.5 cursor-pointer ${
                    active
                      ? "bg-purple-950/60 border-purple-500/60 text-purple-200 shadow-glow-purple"
                      : "bg-cyber-950/60 border-cyber-border text-slate-400 hover:text-slate-300"
                  }`}
                >
                  <span>{teacher.icon}</span>
                  <span>{teacher.label}</span>
                  <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-purple-400" : "bg-slate-600"}`} />
                </button>
              );
            })}
          </div>

          {/* Action Control Panel */}
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <div className="flex-1 relative">
              <input
                type="text"
                value={studyTopic}
                onChange={(e) => setStudyTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !distilling) {
                    handleStartDistillation();
                  }
                }}
                disabled={distilling}
                placeholder="Enter domain or topic to learn (e.g. 'Advanced Zero-Day Exploit Analysis', 'Cloudflare Worker Edge Routing')..."
                className="w-full px-4 py-3 rounded-xl bg-cyber-950 border border-purple-500/30 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>

            <button
              type="button"
              onClick={() => handleStartDistillation()}
              disabled={distilling || !studyTopic.trim()}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-purple-500 to-cyan-500 hover:from-purple-400 hover:to-cyan-400 disabled:opacity-50 text-cyber-950 font-bold text-xs font-mono shadow-glow-cyan transition-all flex items-center justify-center space-x-2 cursor-pointer"
            >
              {distilling ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Distilling Knowledge...</span>
                </>
              ) : (
                <>
                  <GraduationCap className="w-4 h-4" />
                  <span>Start Knowledge Distillation</span>
                </>
              )}
            </button>
          </div>

          {/* Quick Preset Topics */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-[11px] font-mono text-slate-500 flex items-center space-x-1">
              <span>Suggested Domains:</span>
            </span>
            {PRESET_TOPICS.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  setStudyTopic(topic);
                  handleStartDistillation(topic);
                }}
                disabled={distilling}
                className="px-2.5 py-1 rounded-lg bg-cyber-900 hover:bg-cyber-800 border border-cyber-border hover:border-purple-500/40 text-[11px] font-mono text-slate-300 hover:text-white transition-all cursor-pointer"
              >
                + {topic}
              </button>
            ))}
          </div>

          {/* Live Distillation Stepper Status */}
          {distilling && distillStep && (
            <div className="p-4 rounded-xl bg-cyber-950 border border-cyan-500/40 space-y-2 animate-pulse">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-cyan-300 flex items-center space-x-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{distillStep}</span>
                </span>
                <span className="text-slate-500 text-[10px]">Processing in background</span>
              </div>
              <div className="w-full bg-cyber-900 rounded-full h-1.5 overflow-hidden">
                <div className="bg-gradient-to-r from-purple-500 to-cyan-400 h-1.5 rounded-full animate-indeterminate" />
              </div>
            </div>
          )}

          {/* Distillation Success Banner */}
          {distillSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{distillSuccess}</span>
            </div>
          )}

          {/* Distillation Error Banner */}
          {distillError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-mono flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{distillError}</span>
            </div>
          )}
        </div>

        {/* Global Error notification */}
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
