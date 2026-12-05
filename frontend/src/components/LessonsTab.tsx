import React, { useState, useEffect } from "react";
import {
  BookOpen,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Clock,
  Sparkles,
  GraduationCap,
  Zap,
  Database,
  Brain,
  Code2,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Play,
  Terminal,
} from "lucide-react";
import { api } from "../lib/api";
import type { LessonItem, DistillResponse, TrainingSession, BrainTelemetryResponse, DomainMasteryItem } from "../lib/api";

export const CURRICULUM_PILLARS: Array<{
  domain: string;
  icon: string;
  description: string;
  sampleTopic: string;
}> = [
  {
    domain: "Full Stack Development",
    icon: "💻",
    description: "Modern React/Next.js State Architecture, Micro-Frontends & Edge SSR",
    sampleTopic: "Modern React/Next.js State Architecture, Micro-Frontends & Edge SSR",
  },
  {
    domain: "Cybersecurity",
    icon: "🛡️",
    description: "Zero-Trust Architecture, Penetration Testing & Exploit Mitigation",
    sampleTopic: "Zero-Trust Architecture, Penetration Testing & Exploit Mitigation",
  },
  {
    domain: "Problem-Solving & Troubleshooting",
    icon: "🔍",
    description: "Systematic Root Cause Analysis (5 Whys) & Distributed Debugging",
    sampleTopic: "Systematic Root Cause Analysis (5 Whys) & Distributed Systems Debugging",
  },
  {
    domain: "Operating Systems & Navigation",
    icon: "🐧",
    description: "Linux Kernel Internals, systemd, eBPF & Advanced Bash Navigation",
    sampleTopic: "Linux Kernel Internals, systemd, eBPF & Advanced Bash Navigation",
  },
  {
    domain: "Office Productivity Tools",
    icon: "📊",
    description: "Advanced Excel Financial Models, Array Formulas & Pivot Automation",
    sampleTopic: "Advanced Excel Financial Models, Array Formulas & Pivot Automation",
  },
  {
    domain: "Artificial Intelligence & Machine Learning",
    icon: "🤖",
    description: "LLM Architecture, RAG Pipelines, Vector DBs & Agentic Workflows",
    sampleTopic: "LLM Architecture, RAG Pipelines, Vector Databases & Agentic Workflows",
  },
  {
    domain: "DevOps",
    icon: "⚙️",
    description: "Docker, Kubernetes, CI/CD Actions, Terraform & SRE Observability",
    sampleTopic: "Docker Containerization, Kubernetes Orchestration & Zero-Downtime Deployments",
  },
  {
    domain: "Data Analysis",
    icon: "📈",
    description: "Advanced SQL Window Functions, Python Pandas/Polars & ETL",
    sampleTopic: "Advanced SQL Window Functions, Python Pandas/Polars & ETL Pipelines",
  },
  {
    domain: "Cloud Computing",
    icon: "☁️",
    description: "Cloudflare Pages/Workers/D1/R2 Edge Computing & Serverless Routing",
    sampleTopic: "Cloudflare Pages/Workers/D1/R2 Edge Computing & Global State Routing",
  },
  {
    domain: "Systems & Networks",
    icon: "🌐",
    description: "TCP/IP Stack, BGP Routing, DNSSEC, HTTP/3 QUIC & TLS 1.3",
    sampleTopic: "TCP/IP Stack, BGP Routing, DNSSEC, HTTP/3 QUIC & TLS 1.3",
  },
  {
    domain: "Programming & Scripting",
    icon: "📝",
    description: "Clean Architecture, SOLID Principles & Polyglot Mastery (TS, Rust, Go)",
    sampleTopic: "Clean Architecture, SOLID Principles & Polyglot Mastery (TS, Python, Rust, Go)",
  },
  {
    domain: "Business & Executive Strategy",
    icon: "💼",
    description: "SaaS Unit Economics (ARR, LTV/CAC), GTM & Proposal Writing",
    sampleTopic: "SaaS Unit Economics (ARR, LTV/CAC, Churn) & Go-To-Market Strategy",
  },
];

const PRESET_TOPICS = CURRICULUM_PILLARS.map((p) => p.sampleTopic);

export const LessonsTab: React.FC = () => {
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Autonomous Daily Training Engine State
  const [trainingSessions, setTrainingSessions] = useState<TrainingSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [autonomousRunning, setAutonomousRunning] = useState(false);
  const [autonomousStep, setAutonomousStep] = useState<string | null>(null);
  const [autonomousSuccess, setAutonomousSuccess] = useState<string | null>(null);
  const [autonomousError, setAutonomousError] = useState<string | null>(null);
  const [expandedSessionCode, setExpandedSessionCode] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  // Neural Brain Telemetry & Continuous Auto-Study Daemon State
  const [telemetry, setTelemetry] = useState<BrainTelemetryResponse | null>(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(true);
  const [autoStudyEnabled, setAutoStudyEnabled] = useState<boolean>(() => {
    return localStorage.getItem("steve_auto_study_daemon") !== "false";
  });
  const [countdown, setCountdown] = useState<number>(60);
  const [autoStudyLogs, setAutoStudyLogs] = useState<
    Array<{ id: string; time: string; text: string; type: "info" | "success" | "warn" }>
  >([
    {
      id: "init-log",
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      text: "Continuous Socratic Auto-Study Daemon online. Monitoring 12 core disciplines.",
      type: "info",
    },
  ]);

  const addLog = (text: string, type: "info" | "success" | "warn" = "info") => {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setAutoStudyLogs((prev) => [{ id: `log-${Date.now()}-${Math.random()}`, time, text, type }, ...prev].slice(0, 20));
  };

  // Mentor Keys Presence (live updated)
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean>(() => {
    return Boolean(
      (
        localStorage.getItem("steve_gemini_key") ||
        localStorage.getItem("steve_gemini_api_key") ||
        ""
      ).trim()
    );
  });
  const [hasClaudeKey, setHasClaudeKey] = useState<boolean>(() => {
    return Boolean(
      (
        localStorage.getItem("steve_claude_key") ||
        localStorage.getItem("steve_claude_api_key") ||
        localStorage.getItem("steve_anthropic_api_key") ||
        ""
      ).trim()
    );
  });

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
  const [activeDomainPill, setActiveDomainPill] = useState<string | null>(null);
  const [batchTraining, setBatchTraining] = useState(false);

  // Listen for settings modal key updates
  useEffect(() => {
    const handleKeysChanged = () => {
      setHasGeminiKey(
        Boolean(
          (
            localStorage.getItem("steve_gemini_key") ||
            localStorage.getItem("steve_gemini_api_key") ||
            ""
          ).trim()
        )
      );
      setHasClaudeKey(
        Boolean(
          (
            localStorage.getItem("steve_claude_key") ||
            localStorage.getItem("steve_claude_api_key") ||
            localStorage.getItem("steve_anthropic_api_key") ||
            ""
          ).trim()
        )
      );
    };
    window.addEventListener("steve:mentor-keys-changed", handleKeysChanged);
    return () => window.removeEventListener("steve:mentor-keys-changed", handleKeysChanged);
  }, []);

  // Listen for daemon toggle events from header or other components
  useEffect(() => {
    const handleDaemonToggled = (e: Event) => {
      const custom = e as CustomEvent<{ enabled: boolean }>;
      if (custom.detail && typeof custom.detail.enabled === "boolean") {
        setAutoStudyEnabled(custom.detail.enabled);
      }
    };
    window.addEventListener("steve:auto-study-toggled", handleDaemonToggled);
    return () => window.removeEventListener("steve:auto-study-toggled", handleDaemonToggled);
  }, []);

  const toggleAutoStudy = () => {
    const next = !autoStudyEnabled;
    setAutoStudyEnabled(next);
    localStorage.setItem("steve_auto_study_daemon", String(next));
    window.dispatchEvent(
      new CustomEvent("steve:auto-study-toggled", {
        detail: { enabled: next },
      })
    );
    if (next) {
      setCountdown(90);
      addLog("Continuous Auto-Study Daemon Activated. Next inquiry cycle in 90 seconds.", "info");
    } else {
      addLog("Continuous Auto-Study Daemon Paused by operator.", "warn");
    }
  };

  const fetchTrainingSessions = async () => {
    setLoadingSessions(true);
    try {
      const data = await api.getTrainingSessions();
      setTrainingSessions(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      console.warn("Could not load training sessions:", err);
    } finally {
      setLoadingSessions(false);
    }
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

  const fetchTelemetry = async () => {
    setLoadingTelemetry(true);
    try {
      const data = await api.getBrainTelemetry();
      setTelemetry(data);
    } catch (err: unknown) {
      console.warn("Could not load telemetry:", err);
    } finally {
      setLoadingTelemetry(false);
    }
  };

  useEffect(() => {
    fetchLessons();
    fetchTrainingSessions();
    fetchTelemetry();
  }, []);

  const executeAutonomousStudyTurn = async (triggerSource = "Continuous Daemon") => {
    if (autonomousRunning) return;
    setAutonomousRunning(true);
    setAutonomousError(null);
    setAutonomousSuccess(null);
    setAutonomousStep("[1/3] Interrogating Mentor AI on unmastered curriculum topic...");
    addLog(`[${triggerSource}] Steve interrogating Mentor AI across 12 disciplines...`, "info");

    const timer1 = setTimeout(() => {
      setAutonomousStep("[2/3] Socratic Dialogue: Extracting Core Axioms & Invariants...");
    }, 1500);

    const timer2 = setTimeout(() => {
      setAutonomousStep("[3/3] Committing Structured Knowledge & Blueprint to D1...");
    }, 3200);

    try {
      const res = await api.runAutonomousTraining();
      clearTimeout(timer1);
      clearTimeout(timer2);

      if (res.success) {
        const successMsg = `Steve successfully mastered "${res.topic}" with ${res.mentor}! Ingested axioms and production blueprint into D1.`;
        setAutonomousSuccess(successMsg);
        addLog(successMsg, "success");
        if (res.session) {
          setTrainingSessions((prev) => [res.session!, ...prev.filter((s) => s.id !== res.session!.id)]);
        }
        await Promise.all([fetchLessons(), fetchTrainingSessions(), fetchTelemetry()]);
      } else {
        throw new Error(res.error || "Study session did not complete successfully.");
      }
    } catch (err: unknown) {
      clearTimeout(timer1);
      clearTimeout(timer2);
      const msg = err instanceof Error ? err.message : String(err);
      setAutonomousError(`Autonomous study error: ${msg}`);
      addLog(`Study failed: ${msg}`, "warn");
    } finally {
      setAutonomousRunning(false);
      setAutonomousStep(null);
    }
  };

  // Continuous Auto-Study 60s Interval Daemon Loop
  useEffect(() => {
    if (!autoStudyEnabled) {
      setCountdown(60);
      return;
    }

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          executeAutonomousStudyTurn("Continuous Auto-Study Daemon");
          return 60;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [autoStudyEnabled, autonomousRunning]);

  const handleTriggerAutonomousStudy = async () => {
    await executeAutonomousStudyTurn("Manual Trigger");
  };

  const handleCopyCode = (id: string, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCodeId(id);
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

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
    setDistillStep(`[1/3] Calling ${teacherNames} API in background...`);

    try {
      const stepTimer1 = setTimeout(() => {
        setDistillStep("[2/3] Extracting Core Architectural Axioms & Invariants...");
      }, 1500);

      const stepTimer2 = setTimeout(() => {
        setDistillStep("[3/3] Committing Structured Lessons to Cloudflare D1 Memory...");
      }, 3200);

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
        setLessons((prev) => [res.lesson, ...prev.filter((l) => l.id !== res.lesson.id)]);
        fetchTelemetry();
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

  const handleTrainAllDomains = async () => {
    setBatchTraining(true);
    setDistillError(null);
    setDistillSuccess(null);
    setDistillStep("[1/3] Initiating 12-Domain Omniscient Curriculum Synthesis...");

    const timer1 = setTimeout(() => {
      setDistillStep("[2/3] Extracting Axioms across all 12 Technical & Business Disciplines...");
    }, 2000);

    const timer2 = setTimeout(() => {
      setDistillStep("[3/3] Committing 12 Masterclasses & Lessons directly into D1...");
    }, 4500);

    try {
      const res = await api.trainCurriculumBatch();
      clearTimeout(timer1);
      clearTimeout(timer2);

      if (res.success) {
        setDistillSuccess(
          `🎉 Successfully Mastered All 12 Domains! Synthesized and committed ${res.trainedCount} masterclasses into D1 lessons and long-term memory.`
        );
        await Promise.all([fetchTrainingSessions(), fetchLessons(), fetchTelemetry()]);
      } else {
        throw new Error(res.error || "Batch synthesis failed to complete.");
      }
    } catch (err: unknown) {
      clearTimeout(timer1);
      clearTimeout(timer2);
      const msg = err instanceof Error ? err.message : String(err);
      setDistillError(`Batch training interrupted: ${msg}`);
    } finally {
      setBatchTraining(false);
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
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 via-purple-500/20 to-emerald-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-glow-cyan">
                <Brain className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold font-mono tracking-wide text-white flex items-center gap-2">
                  AUTONOMOUS SELF-TRAINING & MENTOR ENGINE
                  <span className="text-xs font-mono font-normal px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300">
                    Socratic Distillation
                  </span>
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Steve runs daily autonomous study sessions via Cloudflare Cron Triggers, questioning configured Mentor AIs (Gemini & Claude) and ingesting axioms into D1 memory.
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={handleTriggerAutonomousStudy}
                disabled={autonomousRunning}
                className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-purple-950/60 border border-purple-500/40 text-xs font-mono text-purple-200 hover:text-white hover:border-purple-400 transition-colors cursor-pointer"
                title="Trigger immediate Socratic auto-study turn"
              >
                <Zap className="w-3.5 h-3.5 text-purple-400" />
                <span>Run Study Turn</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  fetchLessons();
                  fetchTrainingSessions();
                  fetchTelemetry();
                }}
                disabled={loading || loadingSessions || loadingTelemetry}
                className="inline-flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-xs font-mono text-slate-300 hover:text-white hover:border-cyan-500/40 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingSessions || loadingTelemetry ? "animate-spin text-cyan-400" : ""}`} />
                <span>Sync Telemetry & Lessons</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-cyber-border/60">
            <div className="bg-cyber-900/60 p-3.5 rounded-xl border border-cyber-border/80 flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">AUTONOMOUS SESSIONS</div>
                <div className="text-lg font-bold font-mono text-white">{telemetry?.totalSessions ?? trainingSessions.length}</div>
              </div>
            </div>

            <div className="bg-cyber-900/60 p-3.5 rounded-xl border border-cyber-border/80 flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">SCHEDULED CRON</div>
                <div className="text-sm font-bold font-mono text-emerald-300">Every 6h (0 */6 * * *)</div>
              </div>
            </div>

            <div className="bg-cyber-900/60 p-3.5 rounded-xl border border-cyber-border/80 flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">ACTIVE MENTORS</div>
                <div className="text-sm font-bold font-mono text-purple-300">
                  {hasGeminiKey && hasClaudeKey
                    ? "Gemini 2.0 + Claude"
                    : hasGeminiKey
                    ? "Google Gemini 2.0"
                    : hasClaudeKey
                    ? "Anthropic Claude 3.5"
                    : "Steve Active Brains"}
                </div>
              </div>
            </div>

            <div className="bg-cyber-900/60 p-3.5 rounded-xl border border-cyber-border/80 flex items-center space-x-3">
              <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400 font-mono">D1 REPOSITORY</div>
                <div className="text-sm font-bold font-mono text-cyan-300">
                  {telemetry?.totalLessons ?? lessons.length} Lessons • {telemetry?.totalMemories ?? 0} Mems
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* 12-DOMAIN COGNITIVE MASTERY MATRIX                                        */}
        {/* ========================================================================= */}
        <div className="glass-panel p-6 rounded-2xl border border-cyan-500/30 shadow-2xl relative overflow-hidden bg-gradient-to-br from-cyan-950/20 via-cyber-900/90 to-purple-950/20 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cyber-border/60 pb-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-purple-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-glow-cyan">
                <Brain className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h2 className="text-sm font-bold font-mono text-white uppercase tracking-wider">
                    12-Domain Cognitive Mastery Matrix
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-cyan-950 border border-cyan-500/40 text-cyan-300">
                    Telemetry Active
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Curriculum progression tracked across 48 core architectural competencies and D1 lesson cards.
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-4 bg-cyber-950/80 px-4 py-2 rounded-xl border border-cyber-border">
              <div className="text-right font-mono">
                <div className="text-[10px] text-slate-400 uppercase">Overall Brain Mastery</div>
                <div className="text-base font-bold text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-emerald-300">
                  {telemetry ? `${telemetry.overallMasteryPercent}%` : "Calculating..."}
                </div>
              </div>
              <div className="w-24 bg-cyber-900 rounded-full h-2.5 overflow-hidden border border-cyber-border">
                <div
                  className="bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 h-2.5 rounded-full transition-all duration-700"
                  style={{ width: `${telemetry?.overallMasteryPercent || 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* Grid of 12 Domains */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {telemetry?.masteryMatrix && telemetry.masteryMatrix.length > 0 ? (
              telemetry.masteryMatrix.map((domain: DomainMasteryItem) => {
                const getStatusBadge = (status: string) => {
                  switch (status) {
                    case "Mastered":
                      return "bg-emerald-950/70 border-emerald-500/50 text-emerald-300";
                    case "Proficient":
                      return "bg-cyan-950/70 border-cyan-500/50 text-cyan-300";
                    case "Developing":
                      return "bg-purple-950/70 border-purple-500/50 text-purple-300";
                    default:
                      return "bg-cyber-900 border-cyber-border text-slate-400";
                  }
                };

                return (
                  <div
                    key={domain.domain}
                    onClick={() => {
                      setActiveDomainPill(domain.domain);
                      setStudyTopic(domain.domain);
                    }}
                    className="glass-panel p-3.5 rounded-xl border border-cyber-border hover:border-cyan-500/50 hover:bg-cyber-900/60 transition-all cursor-pointer space-y-2 group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start space-x-2 min-w-0 flex-1">
                        <span className="text-lg shrink-0 mt-0.5">{domain.icon}</span>
                        <span className="text-xs font-bold font-mono text-white group-hover:text-cyan-300 transition-colors line-clamp-2 leading-tight">
                          {domain.domain}
                        </span>
                      </div>
                      <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border flex-shrink-0 ${getStatusBadge(domain.status)}`}>
                        {domain.status}
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex justify-between items-center text-[10px] font-mono text-slate-400">
                        <span>{domain.lessonCount} / {Math.max(domain.totalTopics || 4, domain.lessonCount)} Topics</span>
                        <span className="text-slate-300 font-bold">{domain.completionPercent}%</span>
                      </div>
                      <div className="w-full bg-cyber-950 rounded-full h-1.5 overflow-hidden">
                        <div
                          className={`h-1.5 rounded-full transition-all duration-500 ${
                            domain.completionPercent >= 100
                              ? "bg-emerald-400"
                              : domain.completionPercent >= 50
                              ? "bg-cyan-400"
                              : domain.completionPercent > 0
                              ? "bg-purple-400"
                              : "bg-slate-700"
                          }`}
                          style={{ width: `${domain.completionPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1 border-t border-cyber-border/40">
                      <span>{domain.lessonCount} Lessons Ingested</span>
                      <span className="text-cyan-400/80 group-hover:translate-x-0.5 transition-transform">Study →</span>
                    </div>
                  </div>
                );
              })
            ) : (
              CURRICULUM_PILLARS.map((pillar) => (
                <div
                  key={pillar.domain}
                  className="glass-panel p-3.5 rounded-xl border border-cyber-border space-y-2"
                >
                  <div className="flex items-center space-x-2">
                    <span className="text-lg">{pillar.icon}</span>
                    <span className="text-xs font-bold font-mono text-white truncate">{pillar.domain}</span>
                  </div>
                  <div className="w-full bg-cyber-950 rounded-full h-1.5 overflow-hidden">
                    <div className="bg-cyan-500/40 h-1.5 rounded-full w-1/4" />
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">Loading domain metrics...</div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* CONTINUOUS AUTO-STUDY DAEMON & AUTONOMOUS TRAINING CARD                   */}
        {/* ========================================================================= */}
        <div className="glass-panel p-6 rounded-2xl border border-purple-500/40 shadow-2xl relative overflow-hidden bg-gradient-to-br from-purple-950/25 via-cyber-900/90 to-cyan-950/25 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className={`w-2.5 h-2.5 rounded-full ${autoStudyEnabled ? "bg-purple-400 animate-ping" : "bg-slate-600"}`} />
                <h2 className="text-sm font-bold font-mono text-white uppercase tracking-wider flex items-center gap-2">
                  <span>Continuous Auto-Study Daemon (Socratic Loop)</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                    autoStudyEnabled
                      ? "bg-purple-500/20 border-purple-500/40 text-purple-300 shadow-glow-purple"
                      : "bg-cyber-900 border-cyber-border text-slate-400"
                  }`}>
                    {autoStudyEnabled ? "DAEMON ACTIVE (60s INTERVAL)" : "DAEMON PAUSED"}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px]">
                    🟢 Gemma-4-12b-it 17GB Core + M2M Auto-Q&A Active
                  </span>
                </h2>
              </div>
              <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                Steve continuously scans all 12 domains for unmastered topics. In continuous mode, he questions configured Mentor AIs (Gemini 2.5 / 2.0) across a computerized M2M Socratic Dialogue every 60 seconds while this dashboard is open, plus scheduled Cloudflare Crons every 6 hours.
              </p>
            </div>

            {/* Actions: Toggle Daemon & Manual Run */}
            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              <button
                type="button"
                onClick={toggleAutoStudy}
                className={`px-4 py-3 rounded-xl border text-xs font-mono font-bold flex items-center space-x-2 transition-all cursor-pointer ${
                  autoStudyEnabled
                    ? "bg-purple-950/80 border-purple-500 text-purple-200 shadow-glow-purple"
                    : "bg-cyber-900 border-cyber-border hover:border-purple-500/50 text-slate-300 hover:text-white"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${autoStudyEnabled ? "bg-purple-400 animate-pulse" : "bg-slate-500"}`} />
                <span>Continuous Auto-Study: <strong>{autoStudyEnabled ? "ON" : "OFF"}</strong></span>
              </button>

              <button
                type="button"
                onClick={() => executeAutonomousStudyTurn("Manual Trigger")}
                disabled={autonomousRunning}
                className="px-4 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 hover:from-cyan-400 hover:to-teal-300 disabled:opacity-50 text-cyber-950 font-bold text-xs font-mono shadow-glow-cyan transition-all flex items-center space-x-2 cursor-pointer"
              >
                {autonomousRunning ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-cyber-950" />
                    <span>Socratic Study in Progress...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-cyber-950" />
                    <span>Run Single Session Now</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Mentors Online Status Badges */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-cyber-border/70 text-xs font-mono">
            <span className="text-slate-400 text-[11px]">Configured Mentors:</span>

            <div
              className={`px-3 py-1 rounded-lg border flex items-center space-x-1.5 ${
                hasGeminiKey
                  ? "bg-cyan-950/60 border-cyan-500/50 text-cyan-300 shadow-glow-cyan"
                  : "bg-slate-900/60 border-slate-700 text-slate-400"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${hasGeminiKey ? "bg-cyan-400" : "bg-slate-500"}`} />
              <span className="font-semibold">Google Gemini 2.0</span>
              <span className="text-[10px] text-slate-400">
                {hasGeminiKey ? "(Primary Socratic Mentor)" : "(Key in Settings)"}
              </span>
            </div>

            <div
              className={`px-3 py-1 rounded-lg border flex items-center space-x-1.5 ${
                hasClaudeKey
                  ? "bg-purple-950/60 border-purple-500/50 text-purple-300 shadow-glow-purple"
                  : "bg-slate-900/60 border-slate-700 text-slate-400"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${hasClaudeKey ? "bg-purple-400" : "bg-slate-500"}`} />
              <span className="font-semibold">Anthropic Claude 3.5</span>
              <span className="text-[10px] text-slate-400">
                {hasClaudeKey ? "(Architectural Mentor)" : "(Key in Settings)"}
              </span>
            </div>

            <div className="ml-auto text-[11px] text-slate-400 flex items-center space-x-1.5 bg-cyber-950/80 px-3 py-1 rounded-lg border border-cyber-border">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>Cron Trigger: <strong className="text-white">Every 6 Hours (0 */6 * * *)</strong></span>
            </div>
          </div>

          {/* Countdown and Live Status Banner (if Daemon is ON) */}
          {autoStudyEnabled && (
            <div className="p-3.5 rounded-xl bg-purple-950/40 border border-purple-500/40 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <div className="flex items-center space-x-2 text-purple-300">
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
                  <span className="font-semibold">Next Autonomous Socratic Study Turn:</span>
                  <span className="px-2 py-0.5 rounded bg-purple-900/60 border border-purple-500/50 text-purple-200 font-bold">
                    {countdown}s remaining
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Autonomous Topic Selection • 12 Disciplines
                </span>
              </div>
              <div className="w-full bg-cyber-950 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-purple-400 via-cyan-400 to-emerald-400 h-1.5 rounded-full transition-all duration-1000"
                  style={{ width: `${(countdown / 90) * 100}%` }}
                />
              </div>
            </div>
          )}

          {/* Live Autonomous Progress Indicator */}
          {autonomousRunning && autonomousStep && (
            <div className="p-4 rounded-xl bg-cyber-950 border border-cyan-500/50 space-y-2 animate-pulse">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-cyan-300 flex items-center space-x-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{autonomousStep}</span>
                </span>
                <span className="text-slate-400 text-[11px]">2-Pass Socratic Dialogue in Progress</span>
              </div>
              <div className="w-full bg-cyber-900 rounded-full h-1.5 overflow-hidden">
                <div className="bg-gradient-to-r from-cyan-400 via-teal-300 to-purple-400 h-1.5 rounded-full animate-indeterminate" />
              </div>
            </div>
          )}

          {/* Autonomous Success Banner */}
          {autonomousSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono flex items-start space-x-2.5">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-400" />
              <div className="space-y-1">
                <p className="font-semibold leading-relaxed">{autonomousSuccess}</p>
                <p className="text-[11px] text-emerald-400/80">
                  Steve will now reference these architectural invariants and axioms during live conversation and technical code generation.
                </p>
              </div>
            </div>
          )}

          {/* Autonomous Error Banner */}
          {autonomousError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-mono flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 text-rose-400" />
              <span>{autonomousError}</span>
            </div>
          )}

          {/* Live Activity & Ingestion Audit Log */}
          <div className="bg-cyber-950/80 rounded-xl border border-cyber-border/80 p-3 space-y-1.5 font-mono text-[11px]">
            <div className="flex items-center justify-between text-slate-400 border-b border-cyber-border/50 pb-1">
              <span className="flex items-center space-x-1.5">
                <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                <span className="font-semibold text-slate-300">Live Auto-Study Stream & Telemetry Feed</span>
              </span>
              <span className="text-[10px] text-slate-500">Last {autoStudyLogs.length} events</span>
            </div>
            <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
              {autoStudyLogs.map((log) => (
                <div key={log.id} className="flex items-start space-x-2">
                  <span className="text-slate-500 shrink-0">[{log.time}]</span>
                  <span className={
                    log.type === "success"
                      ? "text-emerald-300"
                      : log.type === "warn"
                      ? "text-amber-300"
                      : "text-slate-300"
                  }>
                    {log.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* AUTONOMOUS DIALOGUE FEED (RECENT SOCRATIC SESSIONS)                        */}
        {/* ========================================================================= */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <div className="w-2 h-2 rounded-full bg-cyan-400" />
              <h2 className="text-sm font-bold font-mono text-white tracking-wide uppercase">
                Autonomous Dialogue Feed & Masterclasses
              </h2>
              <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-cyber-900 border border-cyber-border text-slate-400">
                {trainingSessions.length} recorded
              </span>
            </div>
            <button
              type="button"
              onClick={fetchTrainingSessions}
              disabled={loadingSessions}
              className="text-xs font-mono text-cyan-400 hover:text-cyan-300 flex items-center space-x-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loadingSessions ? "animate-spin" : ""}`} />
              <span>Refresh Feed</span>
            </button>
          </div>

          {loadingSessions && trainingSessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500 font-mono text-xs">
              <RefreshCw className="w-5 h-5 animate-spin text-cyan-400 mb-2" />
              <span>LOADING AUTONOMOUS STUDY ARCHIVE...</span>
            </div>
          ) : trainingSessions.length === 0 ? (
            <div className="glass-panel p-8 rounded-2xl border border-cyber-border text-center space-y-3">
              <GraduationCap className="w-10 h-10 text-slate-600 mx-auto" />
              <h3 className="text-sm font-mono font-bold text-slate-300">No autonomous study sessions recorded yet</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Steve runs his first study session at 03:00 UTC, or you can click <strong className="text-cyan-400">"Trigger Autonomous Study Now"</strong> above to launch one immediately.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {trainingSessions.map((session) => {
                const isExpanded = expandedSessionCode === session.id;
                const isCopied = copiedCodeId === session.id;

                return (
                  <div
                    key={session.id}
                    className="glass-panel p-5 rounded-2xl border border-cyber-border hover:border-cyan-500/40 transition-all space-y-4 relative group shadow-lg"
                  >
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cyber-border/60 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-semibold">
                          TOPIC
                        </span>
                        <h3 className="text-sm font-bold font-mono text-white">
                          {session.topic}
                        </h3>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-semibold flex items-center space-x-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span>M2M_SYNAPSE_V4</span>
                        </span>
                      </div>

                      <div className="flex items-center space-x-3 text-xs font-mono">
                        <span className="px-2.5 py-0.5 rounded-md bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[11px] font-semibold">
                          Mentor: {session.mentor_used}
                        </span>
                        <div className="flex items-center space-x-1 text-slate-500 text-[11px]">
                          <Clock className="w-3 h-3" />
                          <span>
                            {session.created_at ? new Date(session.created_at).toLocaleString() : "Recent"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Computerized M2M Telemetry Tensor Badge */}
                    <div className="flex items-center justify-between bg-cyber-950/90 px-3 py-1.5 rounded-lg border border-cyan-500/30 text-[11px] font-mono text-cyan-300">
                      <span className="flex items-center space-x-2">
                        <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                        <span>[TX_OP_CODE: DISTILL_AXIOM_TENSOR] Node: GEMMA_4_12B_IT_CORE</span>
                      </span>
                      <span className="text-[10px] text-slate-400">[RX_SYNAPSE_TENSOR: ACK_HEX]</span>
                    </div>

                    {/* Socratic Dialogue Summary */}
                    <div className="bg-cyber-900/60 p-4 rounded-xl border border-cyber-border/80 space-y-1.5">
                      <div className="flex items-center space-x-2 text-cyan-400 font-mono text-xs font-bold">
                        <Brain className="w-4 h-4 flex-shrink-0" />
                        <span>SOCRATIC TECHNICAL DIALOGUE & INQUIRY</span>
                      </div>
                      <p className="text-slate-300 text-xs leading-relaxed">
                        {session.dialogue_summary}
                      </p>
                    </div>

                    {/* Acquired Axioms & Invariants */}
                    <div className="bg-emerald-950/20 p-4 rounded-xl border border-emerald-500/30 space-y-1.5">
                      <div className="flex items-center space-x-2 text-emerald-400 font-mono text-xs font-bold">
                        <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                        <span>STEVE'S ACQUIRED AXIOMS & HARDENING INVARIANTS</span>
                      </div>
                      <div className="text-slate-200 text-xs font-mono leading-relaxed whitespace-pre-line bg-cyber-950/70 p-3 rounded-lg border border-emerald-500/20">
                        {session.key_axioms}
                      </div>
                    </div>

                    {/* Production Code Blueprint (if present) */}
                    {session.code_pattern && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => setExpandedSessionCode(isExpanded ? null : session.id)}
                            className="flex items-center space-x-2 text-xs font-mono text-purple-400 hover:text-purple-300 cursor-pointer"
                          >
                            <Code2 className="w-4 h-4" />
                            <span className="font-semibold">Production Reference Implementation Blueprint</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>

                          {isExpanded && (
                            <button
                              type="button"
                              onClick={() => handleCopyCode(session.id, session.code_pattern || "")}
                              className="inline-flex items-center space-x-1.5 text-[11px] font-mono text-slate-400 hover:text-white px-2.5 py-1 rounded-md bg-cyber-900 border border-cyber-border cursor-pointer"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  <span className="text-emerald-400">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy Blueprint</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        {isExpanded && (
                          <pre className="p-4 rounded-xl bg-cyber-950 border border-purple-500/30 text-slate-300 text-[11px] font-mono overflow-x-auto leading-relaxed">
                            <code>{session.code_pattern}</code>
                          </pre>
                        )}
                      </div>
                    )}

                    {/* Failure Modes & Edge Cases (if present) */}
                    {session.failure_modes && (
                      <div className="bg-rose-950/20 p-3.5 rounded-xl border border-rose-500/20 space-y-1">
                        <div className="flex items-center space-x-1.5 text-rose-400 font-mono text-[11px] font-bold">
                          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                          <span>CATASTROPHIC FAILURE MODES & ATTACK VECTORS AVERTED</span>
                        </div>
                        <p className="text-slate-300 text-xs font-mono leading-relaxed whitespace-pre-line">
                          {session.failure_modes}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* MANUAL TOPIC DISTILLATION STUDIO                                          */}
        {/* ========================================================================= */}
        {/* ========================================================================= */}
        {/* MANUAL TOPIC DISTILLATION STUDIO & 12-DOMAIN CURRICULUM                   */}
        {/* ========================================================================= */}
        <div className="glass-panel p-6 rounded-2xl border border-purple-500/30 shadow-2xl relative overflow-hidden bg-gradient-to-br from-purple-950/20 via-cyber-900/90 to-cyan-950/20 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-300">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold font-mono text-white uppercase tracking-wider flex items-center gap-2">
                  <span>12-Domain Knowledge Distillation & Training Studio</span>
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-300 text-[10px]">
                    Interactive Studio
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Target any of the 12 technical and business pillars to distill consensus wisdom from frontier mentors into D1 memory.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={handleTrainAllDomains}
                disabled={batchTraining || distilling}
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 via-teal-400 to-purple-500 hover:brightness-110 disabled:opacity-50 text-cyber-950 font-bold font-mono text-xs flex items-center gap-1.5 shadow-glow-cyan transition-all cursor-pointer"
              >
                {batchTraining ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Training 12 Domains...</span>
                  </>
                ) : (
                  <>
                    <GraduationCap className="w-4 h-4" />
                    <span>Train Steve on All 12 Core Skills</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={selectAllTeachers}
                className="text-[11px] font-mono text-cyan-400 hover:text-cyan-300 underline cursor-pointer ml-1"
              >
                Select All Mentors
              </button>
            </div>
          </div>

          {/* 12-Domain Interactive Matrix Grid */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-cyan-300 font-semibold uppercase tracking-wider flex items-center gap-1.5">
                <span>📚 12-Domain Omniscient Curriculum Matrix</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-cyan-400">
                  Select Domain to Train
                </span>
              </span>
              {activeDomainPill && (
                <span className="text-[11px] font-mono text-purple-300">
                  Active Domain: <strong>{activeDomainPill}</strong>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {CURRICULUM_PILLARS.map((pillar) => {
                const isSelected = activeDomainPill === pillar.domain || studyTopic === pillar.sampleTopic;
                return (
                  <button
                    key={pillar.domain}
                    type="button"
                    onClick={() => {
                      setActiveDomainPill(pillar.domain);
                      setStudyTopic(pillar.sampleTopic);
                    }}
                    disabled={distilling || batchTraining}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? "bg-cyan-950/80 border-cyan-400 text-white shadow-glow-cyan"
                        : "bg-cyber-900/60 border-cyber-border hover:border-cyan-500/40 text-slate-300 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center space-x-1.5 mb-1">
                      <span className="text-base">{pillar.icon}</span>
                      <span className="text-[11px] font-mono font-bold truncate leading-tight">
                        {pillar.domain}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 line-clamp-2 leading-tight">
                      {pillar.description}
                    </span>
                  </button>
                );
              })}
            </div>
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
                disabled={distilling || batchTraining}
                placeholder="Enter domain or topic to learn (e.g. 'Advanced Excel Financial Models', 'Kubernetes Zero-Downtime Deployments')..."
                className="w-full px-4 py-3 rounded-xl bg-cyber-950 border border-purple-500/30 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>

            <button
              type="button"
              onClick={() => handleStartDistillation()}
              disabled={distilling || batchTraining || !studyTopic.trim()}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-purple-500 to-cyan-500 hover:from-purple-400 hover:to-cyan-400 disabled:opacity-50 text-cyber-950 font-bold text-xs font-mono shadow-glow-cyan transition-all flex items-center justify-center space-x-2 cursor-pointer"
            >
              {distilling ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-cyber-950" />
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
              <span>Selected Topics:</span>
            </span>
            {PRESET_TOPICS.slice(0, 6).map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  setStudyTopic(topic);
                  handleStartDistillation(topic);
                }}
                disabled={distilling || batchTraining}
                className="px-2.5 py-1 rounded-lg bg-cyber-900 hover:bg-cyber-800 border border-cyber-border hover:border-purple-500/40 text-[11px] font-mono text-slate-300 hover:text-white transition-all cursor-pointer truncate max-w-xs"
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

        {/* ========================================================================= */}
        {/* D1 REFLECTION LESSONS & AUDITED MEMORY CARDS                               */}
        {/* ========================================================================= */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <BookOpen className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-bold font-mono text-white tracking-wide uppercase">
                D1 Relational Lessons & Task Directives ({lessons.length})
              </h2>
            </div>

            {/* Search Bar */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 transform -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lessons & directives..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/60 font-mono"
              />
            </div>
          </div>

          {/* Lessons List */}
          {loading && lessons.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500 font-mono text-xs">
              <RefreshCw className="w-5 h-5 animate-spin text-cyan-400 mb-2" />
              <span>RETRIEVING AUDITED REFLECTIONS...</span>
            </div>
          ) : filteredLessons.length === 0 ? (
            <div className="glass-panel p-8 rounded-2xl border border-cyber-border text-center space-y-3">
              <BookOpen className="w-10 h-10 text-slate-600 mx-auto" />
              <h3 className="text-sm font-mono font-bold text-slate-300">No reflection lessons found</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {search
                  ? "No lessons match your active search filter."
                  : "Steve records lessons automatically after autonomous study sessions and complex task executions."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLessons.map((lesson) => (
                <div
                  key={lesson.id}
                  className="glass-panel p-4 sm:p-5 rounded-2xl border border-cyber-border hover:border-cyan-500/40 transition-all space-y-3 relative group"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
                        DIRECTIVE
                      </span>
                      <h3 className="text-sm font-semibold font-mono text-white">
                        "{lesson.task_query || lesson.directive}"
                      </h3>
                    </div>
                    <div className="flex items-center space-x-1.5 text-[11px] font-mono text-slate-500">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(lesson.created_at).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 text-xs">
                    {/* What Worked / Insight */}
                    <div className="bg-emerald-950/20 p-3 rounded-xl border border-emerald-500/20 space-y-1">
                      <div className="flex items-center space-x-1.5 text-emerald-400 font-mono text-[11px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>INSIGHT / WHAT WORKED</span>
                      </div>
                      <p className="text-slate-300 leading-relaxed text-[11px]">
                        {lesson.insight || lesson.what_worked || "No specific highlights recorded."}
                      </p>
                    </div>

                    {/* What Failed / Pitfall */}
                    <div className="bg-rose-950/20 p-3 rounded-xl border border-rose-500/20 space-y-1">
                      <div className="flex items-center space-x-1.5 text-rose-400 font-mono text-[11px] font-bold">
                        <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>FAILURE MODES / PITFALLS</span>
                      </div>
                      <p className="text-slate-300 leading-relaxed text-[11px]">
                        {lesson.what_failed || "None recorded. Zero runtime divergence detected."}
                      </p>
                    </div>

                    {/* What To Do Differently / Success Pattern */}
                    <div className="bg-cyan-950/20 p-3 rounded-xl border border-cyan-500/20 space-y-1">
                      <div className="flex items-center space-x-1.5 text-cyan-400 font-mono text-[11px] font-bold">
                        <TrendingUp className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>PRODUCTION SUCCESS PATTERN</span>
                      </div>
                      <p className="text-slate-300 leading-relaxed text-[11px] font-mono">
                        {lesson.success_pattern || lesson.what_to_do_differently || "Maintain current tool execution order."}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
