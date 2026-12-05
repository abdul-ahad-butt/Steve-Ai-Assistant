import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  Sparkles,
  Wrench,
  Plus,
  Trash2,
  Play,
  Check,
  AlertCircle,
  Loader2,
  Shield,
  Code2,
  Smartphone,
  Cpu,
  BarChart3,
  Layers,
  Globe,
  ExternalLink,
} from "lucide-react";
import {
  api,
  type SteveSkillItem,
  type SteveCustomToolItem,
  type SteveBuiltinToolItem,
  type ToolExecutionItem,
} from "../lib/api";

interface SkillsToolsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAppBuilder?: () => void;
}

export const SkillsToolsModal: React.FC<SkillsToolsModalProps> = ({
  isOpen,
  onClose,
  onOpenAppBuilder,
}) => {
  const [activeTab, setActiveTab] = useState<"skills" | "tools">("skills");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Skills state
  const [skills, setSkills] = useState<SteveSkillItem[]>([]);
  const [skillCategoryFilter, setSkillCategoryFilter] = useState<string>("all");
  const [showAddSkill, setShowAddSkill] = useState(false);
  const [showMentorUpgrade, setShowMentorUpgrade] = useState(false);
  const [mentorTopic, setMentorTopic] = useState("");
  const [mentorUpgrading, setMentorUpgrading] = useState(false);
  const [showSelfEvolve, setShowSelfEvolve] = useState(false);
  const [selfTopic, setSelfTopic] = useState("");
  const [selfEvolving, setSelfEvolving] = useState(false);
  const [newSkill, setNewSkill] = useState({
    name: "",
    category: "engineering" as const,
    description: "",
    promptPayload: "",
  });

  // Tools state
  const [builtinTools, setBuiltinTools] = useState<SteveBuiltinToolItem[]>([]);
  const [customTools, setCustomTools] = useState<SteveCustomToolItem[]>([]);
  const [showAddTool, setShowAddTool] = useState(false);
  const [testingTool, setTestingTool] = useState(false);
  const [testResult, setTestResult] = useState<ToolExecutionItem | null>(null);
  const [upgradingToolId, setUpgradingToolId] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState("");
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [runningToolId, setRunningToolId] = useState<string | null>(null);
  const [newTool, setNewTool] = useState({
    name: "",
    slug: "",
    description: "",
    endpointUrl: "",
    method: "POST" as const,
    headersJson: "{}",
    schemaJson: "{}",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [skillsRes, toolsRes] = await Promise.all([
        api.getSkills().catch(() => ({ skills: [] })),
        api.getCustomTools().catch(() => ({ builtinTools: [], customTools: [] })),
      ]);
      setSkills(skillsRes.skills || []);
      setBuiltinTools(toolsRes.builtinTools || []);
      setCustomTools(toolsRes.customTools || []);
    } catch (err: any) {
      setFeedback({ type: "error", text: `Failed to load registry: ${err.message}` });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      void loadData();
      setFeedback(null);
      setTestResult(null);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen, loadData]);

  const handleToggleSkill = async (skill: SteveSkillItem) => {
    const nextState = !skill.isEnabled;
    setSkills((prev) =>
      prev.map((s) => (s.id === skill.id ? { ...s, isEnabled: nextState } : s))
    );

    try {
      await api.updateSkill(skill.id, { isEnabled: nextState });
      setFeedback({
        type: "success",
        text: `Skill "${skill.name}" ${nextState ? "activated" : "deactivated"} across both Brains.`,
      });
      setTimeout(() => setFeedback(null), 3000);
    } catch {
      // Revert on failure
      setSkills((prev) =>
        prev.map((s) => (s.id === skill.id ? { ...s, isEnabled: !nextState } : s))
      );
    }
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkill.name.trim() || !newSkill.promptPayload.trim()) {
      setFeedback({ type: "error", text: "Skill Name and Playbook Payload are required." });
      return;
    }

    try {
      const res = await api.createSkill(newSkill);
      if (res.skill) {
        setSkills((prev) => [res.skill, ...prev]);
        setShowAddSkill(false);
        setNewSkill({ name: "", category: "engineering", description: "", promptPayload: "" });
        setFeedback({
          type: "success",
          text: `Custom skill "${res.skill.name}" registered and synced to Brain 1 & 2!`,
        });
        setTimeout(() => setFeedback(null), 3500);
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: `Failed to register skill: ${err.message}` });
    }
  };

  const handleDeleteSkill = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete custom skill "${name}"?`)) return;
    try {
      await api.deleteSkill(id);
      setSkills((prev) => prev.filter((s) => s.id !== id));
      setFeedback({ type: "success", text: `Skill "${name}" removed.` });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setFeedback({ type: "error", text: `Failed to delete skill: ${err.message}` });
    }
  };

  const handleMentorUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    const topic = mentorTopic.trim();
    if (!topic) {
      setFeedback({ type: "error", text: "Please enter a competency domain or topic." });
      return;
    }
    setMentorUpgrading(true);
    setFeedback(null);
    try {
      const res = await api.mentorUpgradeSkill(topic);
      if (res.skill) {
        setSkills((prev) => [res.skill, ...prev]);
        setShowMentorUpgrade(false);
        setMentorTopic("");
        setFeedback({
          type: "success",
          text: `Master Skill "${res.skill.name}" synthesized via AI Mentor (${res.providerUsed || 'Gemini'}) and synced to Brain 1 & 2!`,
        });
        setTimeout(() => setFeedback(null), 4000);
      } else {
        setFeedback({ type: "error", text: "Mentor model did not return a valid playbook." });
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: `Mentor upgrade failed: ${err.message}` });
    } finally {
      setMentorUpgrading(false);
    }
  };

  const handleSelfEvolve = async (e: React.FormEvent) => {
    e.preventDefault();
    const topic = selfTopic.trim();
    if (!topic) {
      setFeedback({ type: "error", text: "Enter a skill domain for Steve's active brains to synthesize." });
      return;
    }
    setSelfEvolving(true);
    setFeedback(null);
    try {
      const res = await api.selfEvolveSkill(topic);
      if (res.skill) {
        setSkills((prev) => [res.skill!, ...prev]);
        setShowSelfEvolve(false);
        setSelfTopic("");
        setFeedback({
          type: "success",
          text: `Skill "${res.skill.name}" self-authored by ${res.brainUsed || "Active Brain"} and persisted to D1!`,
        });
        setTimeout(() => setFeedback(null), 4000);
      } else {
        setFeedback({ type: "error", text: res.error || "Active brain did not return a valid skill." });
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: `Self-evolution failed: ${err?.message || "error"}` });
    } finally {
      setSelfEvolving(false);
    }
  };

  const handleCreateTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTool.name.trim() || !newTool.endpointUrl.trim()) {
      setFeedback({ type: "error", text: "Tool Name and Endpoint URL are required." });
      return;
    }

    try {
      const res = await api.createCustomTool(newTool);
      if (res.tool) {
        setCustomTools((prev) => [res.tool, ...prev]);
        setShowAddTool(false);
        setNewTool({
          name: "",
          slug: "",
          description: "",
          endpointUrl: "",
          method: "POST",
          headersJson: "{}",
          schemaJson: "{}",
        });
        setFeedback({
          type: "success",
          text: `Tool "${res.tool.name}" registered! Both brains can now execute it.`,
        });
        setTimeout(() => setFeedback(null), 3500);
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: `Failed to create tool: ${err.message}` });
    }
  };

  const handleDeleteTool = async (id: string, name: string) => {
    if (!confirm(`Remove custom tool "${name}"?`)) return;
    try {
      await api.deleteCustomTool(id);
      setCustomTools((prev) => prev.filter((t) => t.id !== id));
      setFeedback({ type: "success", text: `Tool "${name}" removed.` });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setFeedback({ type: "error", text: `Failed to delete tool: ${err.message}` });
    }
  };

  const handleRunSavedTool = async (tool: SteveCustomToolItem) => {
    setRunningToolId(tool.id);
    setFeedback(null);
    try {
      if (tool.sourceFiles && Object.keys(tool.sourceFiles).length > 0 && (!tool.endpointUrl || tool.endpointUrl.startsWith("internal:") || tool.endpointUrl.startsWith("studio:"))) {
        handleOpenToolInStudio(tool);
        return;
      }
      const res = await api.executeTool(tool.slug, {});
      setTestResult(res);
      setFeedback({
        type: res.status === "success" ? "success" : "error",
        text: `Executed "${tool.name}" (v${tool.version || "1.0.0"}): ${res.formattedSummary || res.status}`,
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: `Run failed: ${err?.message || "Unknown error"}` });
    } finally {
      setRunningToolId(null);
    }
  };

  const handleOpenToolInStudio = (tool: SteveCustomToolItem) => {
    if (tool.sourceFiles && Object.keys(tool.sourceFiles).length > 0) {
      window.dispatchEvent(
        new CustomEvent("steve:load-app-builder-project", {
          detail: {
            projectId: tool.projectId || undefined,
            name: tool.name,
            files: tool.sourceFiles,
            framework: tool.category === "security" ? "cybersecurity" : "pwa",
          },
        })
      );
    } else if (tool.projectId) {
      window.dispatchEvent(new CustomEvent("steve:load-project-by-id", { detail: { projectId: tool.projectId } }));
    }
    onClose();
    onOpenAppBuilder?.();
  };

  const handleUpgradeSavedTool = async (e: React.FormEvent, tool: SteveCustomToolItem) => {
    e.preventDefault();
    const instructions = upgradePrompt.trim();
    if (!instructions) return;
    setUpgradeBusy(true);
    setFeedback(null);
    try {
      const res = await api.upgradeCustomTool(tool.id, instructions);
      if (res.success && res.tool) {
        setCustomTools((prev) => prev.map((t) => (t.id === tool.id || t.slug === res.tool.slug ? res.tool : t)));
        setUpgradingToolId(null);
        setUpgradePrompt("");
        setFeedback({
          type: "success",
          text: `Upgraded "${res.tool.name}" to v${res.tool.version || "1.1.0"} via ${res.providerUsed || "Active Brain"} and synced to D1 + Studio!`,
        });
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: `Upgrade failed: ${err?.message || "Brain offline or request failed"}` });
    } finally {
      setUpgradeBusy(false);
    }
  };

  const handleTestTool = async () => {
    if (!newTool.endpointUrl.trim()) {
      setFeedback({ type: "error", text: "Enter an endpoint URL to test." });
      return;
    }
    setTestingTool(true);
    setTestResult(null);
    try {
      const res = await api.executeTool("http_api_tester", {
        url: newTool.endpointUrl,
        method: newTool.method,
      });
      setTestResult(res);
      setFeedback({
        type: res.status === "success" ? "success" : "error",
        text: `Test executed: HTTP ${res.output?.statusCode || res.status} (${res.latencyMs}ms)`,
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: `Test failed: ${err.message}` });
    } finally {
      setTestingTool(false);
    }
  };

  if (!isOpen) return null;

  const filteredSkills = skills.filter((s) => {
    if (skillCategoryFilter === "all") return true;
    if (skillCategoryFilter === "custom") return !s.isBuiltin;
    return s.category === skillCategoryFilter;
  });

  const getCategoryIcon = (cat: string) => {
    switch (cat) {
      case "security":
        return <Shield className="w-3.5 h-3.5 text-emerald-400" />;
      case "mobile_3d":
        return <Smartphone className="w-3.5 h-3.5 text-purple-400" />;
      case "automation":
        return <Cpu className="w-3.5 h-3.5 text-amber-400" />;
      case "business":
        return <BarChart3 className="w-3.5 h-3.5 text-sky-400" />;
      default:
        return <Code2 className="w-3.5 h-3.5 text-cyan-400" />;
    }
  };

  const getSourceBadge = (skill: SteveSkillItem) => {
    if (skill.isBuiltin) {
      return (
        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-500/30">
          Core System
        </span>
      );
    }
    if (skill.source === "mentor" || skill.tags.includes("Mentor-Upgraded")) {
      return (
        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950 text-purple-300 border border-purple-500/30">
          Mentor-Upgraded
        </span>
      );
    }
    if (skill.source === "self_brain" || skill.tags.includes("Self-Evolved")) {
      return (
        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950 text-cyan-300 border border-cyan-500/40">
          Self-Evolved (Active Brain)
        </span>
      );
    }
    if (skill.source === "self" || skill.tags.includes("Self-Learned")) {
      return (
        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-500/30">
          Self-Learned
        </span>
      );
    }
    return (
      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-500/30">
        Custom D1
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#040711]/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#070c18] border border-white/10 shadow-2xl overflow-hidden font-sans text-slate-100">
        {/* Top Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#091022]/90">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-500/30 text-cyan-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-sm sm:text-base font-bold text-white font-mono tracking-wide">
                  Skills & Tools Hub
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950/80 text-cyan-300 border border-cyan-500/30">
                  Dual-Brain Sync
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Manage universal competencies & autonomous executable tools for Brain 1 & 2.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center justify-between px-5 py-2.5 bg-[#0a1226] border-b border-white/5">
          <div className="flex items-center space-x-1.5 bg-[#060a14] p-1 rounded-xl border border-white/5 font-mono text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("skills")}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === "skills"
                  ? "bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold shadow-glow-cyan"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Universal Skills ({skills.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("tools")}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === "tools"
                  ? "bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold shadow-glow-cyan"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Tools & Webhooks ({builtinTools.length + customTools.length})</span>
            </button>
          </div>

          <div>
            {activeTab === "skills" ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowSelfEvolve(!showSelfEvolve);
                    setShowMentorUpgrade(false);
                    setShowAddSkill(false);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-900/60 to-emerald-900/60 border border-emerald-500/40 hover:border-emerald-400 text-emerald-200 font-mono text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
                  title="Self-author a new skill directly with Brain 1 / Brain 2 (no external mentor)"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">Self-Evolve (Active Brains)</span>
                  <span className="sm:hidden">Self-Evolve</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMentorUpgrade(!showMentorUpgrade);
                    setShowSelfEvolve(false);
                    setShowAddSkill(false);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-gradient-to-r from-purple-900/60 to-indigo-900/60 border border-purple-500/40 hover:border-purple-400 text-purple-200 font-mono text-xs flex items-center space-x-1.5 transition-all cursor-pointer shadow-glow-purple"
                  title="Async offline capability upgrade via Gemini/Claude teacher models"
                >
                  <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                  <span className="hidden sm:inline">Auto-Improve with Mentor</span>
                  <span className="sm:hidden">Mentor</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddSkill(!showAddSkill);
                    setShowMentorUpgrade(false);
                    setShowSelfEvolve(false);
                  }}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-cyber-900 border border-cyan-500/30 hover:border-cyan-400 text-cyan-300 font-mono text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showAddSkill ? "Close" : "Add Skill"}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddTool(!showAddTool)}
                className="px-3 py-1.5 rounded-lg bg-cyber-900 border border-emerald-500/30 hover:border-emerald-400 text-emerald-300 font-mono text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAddTool ? "Close Form" : "Connect Custom Tool"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div
            className={`mx-5 mt-3 p-2.5 rounded-xl border text-xs font-mono flex items-center space-x-2 animate-fade-in ${
              feedback.type === "success"
                ? "bg-emerald-950/80 border-emerald-500/40 text-emerald-300"
                : "bg-rose-950/80 border-rose-500/40 text-rose-300"
            }`}
          >
            {feedback.type === "success" ? (
              <Check className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center space-y-2 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
              <span className="text-xs font-mono">Syncing Dual-Brain Registry...</span>
            </div>
          ) : activeTab === "skills" ? (
            /* ═══════════════════════════════════════════════════════════════════════
               SKILLS TAB
               ═══════════════════════════════════════════════════════════════════════ */
            <div className="space-y-4">
              {/* Category Filter Pills */}
              <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-[11px] font-mono">
                {[
                  { id: "all", label: "All Skills" },
                  { id: "engineering", label: "Full-Stack" },
                  { id: "security", label: "Cybersecurity" },
                  { id: "mobile_3d", label: "Mobile & 3D" },
                  { id: "automation", label: "Automation" },
                  { id: "business", label: "Polymath Strategy" },
                  { id: "custom", label: "Custom D1" },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSkillCategoryFilter(cat.id)}
                    className={`px-2.5 py-1 rounded-lg border whitespace-nowrap cursor-pointer transition-colors ${
                      skillCategoryFilter === cat.id
                        ? "bg-cyan-950 border-cyan-500/50 text-cyan-300 font-bold"
                        : "bg-[#060a14] border-white/5 text-slate-400 hover:text-white"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Self-Evolve with Active Brains Form */}
              {showSelfEvolve && (
                <form
                  onSubmit={handleSelfEvolve}
                  className="p-4 rounded-xl bg-[#07181d] border border-emerald-500/50 space-y-3 animate-fade-in font-mono text-xs"
                >
                  <div className="flex items-center space-x-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <span className="font-bold text-white text-xs block">
                      Self-Evolve New Skill Directly via Steve&apos;s Active Brains
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 font-sans">
                    Uses Brain 1 (Qwythos-9B) and/or Brain 2 (Gemma-12B) directly—zero external mentor hijacking—to synthesize a reusable playbook and persist it into D1.
                  </p>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      placeholder="e.g. Playwright DOM & Console QA Auditing or OWASP API Authorization"
                      value={selfTopic}
                      onChange={(e) => setSelfTopic(e.target.value)}
                      disabled={selfEvolving}
                      className="flex-1 px-3 py-2 rounded-lg bg-[#060a14] border border-emerald-500/30 text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                    />
                    <button
                      type="submit"
                      disabled={selfEvolving || !selfTopic.trim()}
                      className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold hover:brightness-110 cursor-pointer disabled:opacity-50 flex items-center space-x-1.5 shrink-0"
                    >
                      {selfEvolving ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Evolving...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Self-Evolve</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Mentor Upgrade Form */}
              {showMentorUpgrade && (
                <form
                  onSubmit={handleMentorUpgrade}
                  className="p-4 rounded-xl bg-[#0d091e] border border-purple-500/50 space-y-3 animate-fade-in font-mono text-xs"
                >
                  <div className="flex items-center space-x-2">
                    <Sparkles className="w-4 h-4 text-purple-400" />
                    <span className="font-bold text-white text-xs block">
                      Auto-Improve Steve's Dual Brains with AI Mentor
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 font-sans">
                    Prompts an external mentor model (Gemini / Claude) to synthesize an enterprise-grade architectural playbook. The synthesized skill is persisted to D1 and immediately injected into Steve's Brain 1 & 2 directives.
                  </p>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      placeholder="e.g. Real-Time WebRTC Media Streaming or Smart Contract DeFi Security"
                      value={mentorTopic}
                      onChange={(e) => setMentorTopic(e.target.value)}
                      disabled={mentorUpgrading}
                      className="flex-1 px-3 py-2 rounded-lg bg-[#060a14] border border-purple-500/30 text-white placeholder-slate-500 outline-none focus:border-purple-400"
                    />
                    <button
                      type="submit"
                      disabled={mentorUpgrading || !mentorTopic.trim()}
                      className="px-4 py-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold hover:brightness-110 cursor-pointer disabled:opacity-50 flex items-center space-x-1.5 shadow-glow-purple shrink-0"
                    >
                      {mentorUpgrading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Synthesizing...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Synthesize & Inject</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Add Custom Skill Form */}
              {showAddSkill && (
                <form
                  onSubmit={handleCreateSkill}
                  className="p-4 rounded-xl bg-[#091022] border border-cyan-500/40 space-y-3 animate-fade-in font-mono text-xs"
                >
                  <span className="font-bold text-white text-xs block">
                    Register New Custom Skill (Saved to D1 & Brain Prompts)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Skill Title (e.g. Reverse Engineering & Binary Triage)"
                      value={newSkill.name}
                      onChange={(e) => setNewSkill({ ...newSkill, name: e.target.value })}
                      className="px-3 py-2 rounded-lg bg-[#060a14] border border-white/10 text-white placeholder-slate-500 outline-none focus:border-cyan-500"
                    />
                    <select
                      value={newSkill.category}
                      onChange={(e) => setNewSkill({ ...newSkill, category: e.target.value as any })}
                      className="px-3 py-2 rounded-lg bg-[#060a14] border border-white/10 text-white outline-none focus:border-cyan-500"
                    >
                      <option value="engineering">Engineering & Architecture</option>
                      <option value="security">Cybersecurity & AppSec</option>
                      <option value="mobile_3d">Mobile & 3D Design</option>
                      <option value="automation">Automation & Toolsmith</option>
                      <option value="business">Business & Polymath Strategy</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    placeholder="Short description of capabilities..."
                    value={newSkill.description}
                    onChange={(e) => setNewSkill({ ...newSkill, description: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#060a14] border border-white/10 text-white placeholder-slate-500 outline-none focus:border-cyan-500"
                  />
                  <textarea
                    rows={4}
                    placeholder="Playbook prompt rules and architectural invariants injected into Brain 1 & 2..."
                    value={newSkill.promptPayload}
                    onChange={(e) => setNewSkill({ ...newSkill, promptPayload: e.target.value })}
                    className="w-full p-3 rounded-lg bg-[#060a14] border border-white/10 text-white placeholder-slate-500 outline-none focus:border-cyan-500 font-mono text-[11px]"
                  />
                  <div className="flex justify-end space-x-2">
                    <button
                      type="button"
                      onClick={() => setShowAddSkill(false)}
                      className="px-3 py-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold hover:brightness-110 cursor-pointer shadow-glow-cyan"
                    >
                      Save to D1 & Sync Brains
                    </button>
                  </div>
                </form>
              )}

              {/* Skills Grid / Empty State */}
              {filteredSkills.length === 0 ? (
                <div className="p-8 rounded-xl bg-[#080e1c] border border-white/5 text-center space-y-3">
                  <Sparkles className="w-8 h-8 text-cyan-400 mx-auto opacity-40 animate-pulse" />
                  <div className="text-sm font-mono text-slate-300 font-bold">
                    No Skills Found in "{skillCategoryFilter}"
                  </div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    You can author a custom playbook manually or trigger an asynchronous AI Mentor upgrade to synthesize a complete competency module.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAddSkill(true)}
                      className="px-3 py-1.5 rounded-lg bg-cyber-900 border border-cyan-500/40 text-cyan-300 text-xs font-mono hover:bg-cyan-950 cursor-pointer"
                    >
                      + Add Custom Skill
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMentorUpgrade(true)}
                      className="px-3 py-1.5 rounded-lg bg-purple-950/80 border border-purple-500/40 text-purple-300 text-xs font-mono hover:bg-purple-900 cursor-pointer"
                    >
                      Auto-Improve with Mentor
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredSkills.map((skill) => (
                    <div
                      key={skill.id}
                      className={`p-3.5 rounded-xl border transition-all ${
                        skill.isEnabled
                          ? "bg-[#080e1c] border-white/10 hover:border-cyan-500/40"
                          : "bg-[#060a14]/60 border-white/5 opacity-60"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center space-x-2 min-w-0">
                          <div className="p-1.5 rounded-lg bg-[#0c162d] border border-white/10 shrink-0">
                            {getCategoryIcon(skill.category)}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-white truncate font-mono">
                              {skill.name}
                            </h4>
                            <span className="text-[10px] text-cyan-400 font-mono">
                              {skill.slug}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center space-x-2 shrink-0">
                          {!skill.isBuiltin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSkill(skill.id, skill.name)}
                              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                              title="Delete custom skill"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={skill.isEnabled}
                              onChange={() => handleToggleSkill(skill)}
                              className="sr-only peer"
                            />
                            <div className="w-8 h-4 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-500"></div>
                          </label>
                        </div>
                      </div>

                      <p className="text-xs text-slate-300 font-sans leading-relaxed mb-2.5">
                        {skill.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {getSourceBadge(skill)}
                        {skill.tags.map((tag, i) => (
                          <span
                            key={i}
                            className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/5 text-slate-400 border border-white/5"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* ═══════════════════════════════════════════════════════════════════════
               TOOLS & WEBHOOKS TAB
               ═══════════════════════════════════════════════════════════════════════ */
            <div className="space-y-4">
              {/* Add Custom Tool Form */}
              {showAddTool && (
                <form
                  onSubmit={handleCreateTool}
                  className="p-4 rounded-xl bg-[#091022] border border-emerald-500/40 space-y-3 animate-fade-in font-mono text-xs"
                >
                  <span className="font-bold text-white text-xs block">
                    Connect Custom Tool / Webhook (Cloudflare Edge Runner)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      placeholder="Tool Name (e.g. Jira Issue Tracker)"
                      value={newTool.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewTool({
                          ...newTool,
                          name: val,
                          slug: val.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
                        });
                      }}
                      className="px-3 py-2 rounded-lg bg-[#060a14] border border-white/10 text-white placeholder-slate-500 outline-none focus:border-emerald-500"
                    />
                    <input
                      type="text"
                      placeholder="slug (e.g. jira_issue_tracker)"
                      value={newTool.slug}
                      onChange={(e) => setNewTool({ ...newTool, slug: e.target.value })}
                      className="px-3 py-2 rounded-lg bg-[#060a14] border border-white/10 text-cyan-300 placeholder-slate-500 outline-none focus:border-emerald-500"
                    />
                    <select
                      value={newTool.method}
                      onChange={(e) => setNewTool({ ...newTool, method: e.target.value as any })}
                      className="px-3 py-2 rounded-lg bg-[#060a14] border border-white/10 text-white outline-none focus:border-emerald-500"
                    >
                      <option value="POST">HTTP POST</option>
                      <option value="GET">HTTP GET</option>
                      <option value="PUT">HTTP PUT</option>
                      <option value="DELETE">HTTP DELETE</option>
                    </select>
                  </div>

                  <div className="flex items-center space-x-2">
                    <input
                      type="url"
                      placeholder="Endpoint URL (e.g. https://api.yourdomain.com/v1/action)"
                      value={newTool.endpointUrl}
                      onChange={(e) => setNewTool({ ...newTool, endpointUrl: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg bg-[#060a14] border border-white/10 text-white placeholder-slate-500 outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={handleTestTool}
                      disabled={testingTool || !newTool.endpointUrl.trim()}
                      className="px-3 py-2 rounded-lg bg-emerald-950 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 font-bold flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                    >
                      {testingTool ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                      <span>Test</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder="Description of what this tool does (for LLM model context)..."
                    value={newTool.description}
                    onChange={(e) => setNewTool({ ...newTool, description: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#060a14] border border-white/10 text-white placeholder-slate-500 outline-none focus:border-emerald-500"
                  />

                  <div>
                    <label className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                      <span>Auth / Request Headers JSON</span>
                      <span className="text-emerald-400 font-semibold">🔒 Encrypted with AES-256-GCM at rest</span>
                    </label>
                    <input
                      type="text"
                      placeholder='{"Authorization": "Bearer ..."}'
                      value={newTool.headersJson}
                      onChange={(e) => setNewTool({ ...newTool, headersJson: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-[#060a14] border border-emerald-500/20 text-cyan-200 placeholder-slate-600 outline-none focus:border-emerald-500 font-mono text-[11px]"
                    />
                  </div>

                  {testResult && (
                    <div className="p-2.5 rounded-lg bg-[#050811] border border-white/10 text-[11px]">
                      <span className="text-slate-400 block mb-1">Live Test Output:</span>
                      <pre className="text-emerald-300 overflow-x-auto max-h-32">
                        {JSON.stringify(testResult.output, null, 2)}
                      </pre>
                    </div>
                  )}

                  <div className="flex justify-end space-x-2">
                    <button
                      type="button"
                      onClick={() => setShowAddTool(false)}
                      className="px-3 py-1.5 rounded-lg border border-white/10 text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold hover:brightness-110 cursor-pointer shadow-glow-cyan"
                    >
                      Save Custom Tool to D1
                    </button>
                  </div>
                </form>
              )}

              {/* Built-In Core Tools */}
              <div>
                <span className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider block mb-2">
                  Built-In Autonomous Tools (Active Out of the Box)
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {builtinTools.map((tool) => (
                    <div
                      key={tool.slug}
                      className="p-3.5 rounded-xl bg-[#080e1c] border border-white/10 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <Layers className="w-4 h-4 text-cyan-400" />
                          <span className="text-xs font-bold text-white font-mono">
                            {tool.name}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                          Built-In
                        </span>
                      </div>
                      <code className="text-[10px] text-cyan-400 font-mono block">
                        {tool.slug}
                      </code>
                      <p className="text-xs text-slate-300 font-sans leading-relaxed">
                        {tool.description}
                      </p>
                      {tool.slug === "send_to_app_builder" && onOpenAppBuilder && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAppBuilder();
                          }}
                          className="mt-2 text-[11px] font-mono text-cyan-400 hover:underline flex items-center space-x-1 cursor-pointer"
                        >
                          <span>Open App & Web Builder Workspace</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Custom Connected Tools */}
              <div>
                <span className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider block mb-2">
                  Custom Connected Tools ({customTools.length})
                </span>
                {customTools.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#060a14] border border-white/5 text-center text-slate-400 text-xs font-mono">
                    No custom external tools connected yet. Click "+ Connect Custom Tool" above to connect any webhook or API!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {customTools.map((tool) => (
                      <div
                        key={tool.id}
                        className="p-3.5 rounded-xl bg-[#080e1c] border border-white/10 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center space-x-2 min-w-0">
                            <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span className="text-xs font-bold text-white font-mono truncate">
                              {tool.name}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/30 shrink-0">
                              v{tool.version || "1.0.0"}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteTool(tool.id, tool.name)}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                            title="Delete saved tool"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center flex-wrap gap-1.5 text-[10px] font-mono">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                            {tool.category || tool.method}
                          </span>
                          {tool.sourceFiles && Object.keys(tool.sourceFiles).length > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-950/70 text-purple-300 border border-purple-500/30">
                              {Object.keys(tool.sourceFiles).length} files
                            </span>
                          )}
                          <span className="text-slate-400 truncate max-w-[200px]">{tool.endpointUrl}</span>
                        </div>

                        <p className="text-xs text-slate-300 font-sans leading-relaxed">
                          {tool.description}
                        </p>

                        <div className="flex items-center flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleRunSavedTool(tool)}
                            disabled={runningToolId === tool.id}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[11px] font-mono font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {runningToolId === tool.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                            <span>Run</span>
                          </button>

                          {(tool.sourceFiles && Object.keys(tool.sourceFiles).length > 0) || tool.projectId ? (
                            <button
                              type="button"
                              onClick={() => handleOpenToolInStudio(tool)}
                              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[11px] font-mono font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Code2 className="w-3 h-3" />
                              <span>Open in Studio</span>
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => {
                              setUpgradingToolId(upgradingToolId === tool.id ? null : tool.id);
                              setUpgradePrompt("");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/35 text-purple-200 text-[11px] font-mono font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Upgrade with Steve</span>
                          </button>
                        </div>

                        {upgradingToolId === tool.id && (
                          <form
                            onSubmit={(e) => void handleUpgradeSavedTool(e, tool)}
                            className="pt-2 border-t border-white/10 space-y-2 font-mono text-[11px]"
                          >
                            <input
                              type="text"
                              value={upgradePrompt}
                              onChange={(e) => setUpgradePrompt(e.target.value)}
                              placeholder="Describe upgrade (e.g. Add subdomain enumeration & PDF report)..."
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#050811] border border-purple-500/40 text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setUpgradingToolId(null)}
                                className="px-2.5 py-1 rounded-lg border border-white/10 text-slate-400 hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={upgradeBusy || !upgradePrompt.trim()}
                                className="px-3 py-1 rounded-lg bg-gradient-to-r from-purple-500 to-cyan-500 text-slate-950 font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1"
                              >
                                {upgradeBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>{upgradeBusy ? "Upgrading..." : "Apply Upgrade"}</span>
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
