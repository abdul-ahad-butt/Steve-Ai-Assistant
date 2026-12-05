import { useState, useEffect } from "react";
import {
  X,
  Shield,
  Cpu,
  Key,
  LogOut,
  CheckCircle,
  Server,
  Activity,
  Globe,
  GraduationCap,
  Volume2,
  Play,
  Square,
  Brain,
  Check,
  AlertCircle,
  Loader2,
  Zap,
  HardDrive,
  Cloud,
  Copy,
  RefreshCw,
  BookOpen,
  ExternalLink,
} from "lucide-react";
import { api, DEFAULT_DRIVE_VAULT_URL } from "../lib/api";
import type { HealthResponse, User, DriveVaultStatusResponse } from "../lib/api";
import { speakAsSteve, playSteveReferenceAudio, stopSteveReferenceAudio, type VoiceProfile } from "../hooks/useVoice";
import { getActiveApiKeys, saveApiKeys } from "../lib/storage";
import { MemoryTab } from "./MemoryTab";
import { LessonsTab } from "./LessonsTab";
import { TelegramSettings } from "./TelegramSettings";

// ─── Tab Definitions ────────────────────────────────────────────────
type TabId = "brain" | "memory" | "lessons" | "vault";

const TABS: { id: TabId; emoji: string; label: string }[] = [
  { id: "brain", emoji: "🧠", label: "Brain Endpoints" },
  { id: "memory", emoji: "🗄️", label: "Memory Core" },
  { id: "lessons", emoji: "📚", label: "Lessons & Auto-Study" },
  { id: "vault", emoji: "☁️", label: "Vault & Telegram" },
];

// ─── Props ──────────────────────────────────────────────────────────
interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onLogout: () => void;
  systemPrompt: string;
  onSaveSystemPrompt: (prompt: string) => void;
  autoStudyEnabled: boolean;
  onToggleAutoStudy: () => void;
  initialTab?: string; // "brain" | "memory" | "lessons" | "vault"
}

// ─── Component ──────────────────────────────────────────────────────
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onLogout,
  systemPrompt,
  onSaveSystemPrompt,
  autoStudyEnabled,
  onToggleAutoStudy,
  initialTab = "brain",
}) => {
  // ── Active tab ───────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<TabId>((initialTab as TabId) || "brain");

  // Reset to requested tab each time drawer opens
  useEffect(() => {
    if (isOpen) {
      setActiveTab((initialTab as TabId) || "brain");
    }
  }, [isOpen, initialTab]);

  // ── General settings state (preserved from original) ─────────────
  const [localPrompt, setLocalPrompt] = useState(systemPrompt);
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [saved, setSaved] = useState(false);
  const [webAccess, setWebAccess] = useState<boolean>(() => {
    const stored = localStorage.getItem("steve_web_access");
    return stored !== null ? stored === "true" : true;
  });
  const voiceProfile: VoiceProfile = "steve_signature_male";
  const [isPlayingReference, setIsPlayingReference] = useState(false);

  // AI Mentor & Knowledge Distillation
  const [mentorDistillEnabled, setMentorDistillEnabled] = useState<boolean>(() => {
    const stored = localStorage.getItem("steve_mentor_distill_enabled");
    return stored !== null ? stored === "true" : true;
  });
  const [distillOnlyLocal, setDistillOnlyLocal] = useState<boolean>(() => {
    return localStorage.getItem("steve_distill_only_local") === "true";
  });
  const [geminiKey, setGeminiKey] = useState<string>(() => getActiveApiKeys().gemini);
  const [claudeKey, setClaudeKey] = useState<string>(() => getActiveApiKeys().claude);
  const [openAiKey, setOpenAiKey] = useState<string>(() => getActiveApiKeys().openai);
  const [deepseekKey, setDeepseekKey] = useState<string>(() => getActiveApiKeys().deepseek);
  const [apiUrl, setApiUrlState] = useState<string>(() => api.getApiUrl());

  // ── Brain endpoints state (from BrainConfigModal) ────────────────
  const [colabUrl, setColabUrl] = useState<string>("https://supplemental-admit-rough-downloads.trycloudflare.com");
  const [engineUrl, setEngineUrl] = useState<string>("");

  // ── GitHub, Cloudflare & Google Drive Integration Credentials ────
  const [githubPat, setGithubPat] = useState<string>("");
  const [cfApiToken, setCfApiToken] = useState<string>("");
  const [cfAccountId, setCfAccountId] = useState<string>("");
  const [driveClientId, setDriveClientId] = useState<string>("");
  const [driveAccessToken, setDriveAccessToken] = useState<string>("");
  const [secretStatus, setSecretStatus] = useState<{ hasGithubToken: boolean; hasCfToken: boolean; hasDriveToken: boolean }>({
    hasGithubToken: false,
    hasCfToken: false,
    hasDriveToken: false,
  });
  const [savingSecrets, setSavingSecrets] = useState(false);
  const [secretsSavedMsg, setSecretsSavedMsg] = useState<string | null>(null);
  const [testingBrain1, setTestingBrain1] = useState(false);
  const [testResult1, setTestResult1] = useState<{ online: boolean; latencyMs?: number; error?: string } | null>(null);
  const [testingBrain2, setTestingBrain2] = useState(false);
  const [testResult2, setTestResult2] = useState<{ online: boolean; latencyMs?: number; error?: string } | null>(null);
  const [brainSaving, setBrainSaving] = useState(false);
  const [brainSaveSuccess, setBrainSaveSuccess] = useState<string | null>(null);
  const [brainSaveError, setBrainSaveError] = useState<string | null>(null);

  // ── Drive Vault state (inlined from DriveVaultModal) ─────────────
  const [driveWebhookUrl, setDriveWebhookUrl] = useState<string>(() => {
    return localStorage.getItem("steve_drive_webhook_url") || DEFAULT_DRIVE_VAULT_URL;
  });
  const [driveStatus, setDriveStatus] = useState<DriveVaultStatusResponse | null>(null);
  const [driveSaving, setDriveSaving] = useState(false);
  const [driveSyncingAll, setDriveSyncingAll] = useState(false);
  const [driveSyncResult, setDriveSyncResult] = useState<string | null>(null);
  const [driveFeedback, setDriveFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [driveTemplateCode, setDriveTemplateCode] = useState<string>("");
  const [showDriveTemplate, setShowDriveTemplate] = useState(false);
  const [driveCopied, setDriveCopied] = useState(false);

  // ── Sync states on open ──────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) {
      stopSteveReferenceAudio();
      setIsPlayingReference(false);
      return;
    }

    // General settings refresh
    const active = getActiveApiKeys();
    setGeminiKey(active.gemini);
    setClaudeKey(active.claude);
    setOpenAiKey(active.openai);
    setDeepseekKey(active.deepseek);
    setLocalPrompt(systemPrompt);
    api.getHealth().then((res) => setHealthData(res)).catch(() => null);

    // Brain endpoints refresh
    setBrainSaveSuccess(null);
    setBrainSaveError(null);
    setTestResult1(null);
    setTestResult2(null);
    api.getEngineConfig().then((cfg) => {
      if (cfg.colabApiUrl) setColabUrl(cfg.colabApiUrl);
      if (cfg.engineUrl || cfg.tunnelUrl) setEngineUrl(cfg.engineUrl || cfg.tunnelUrl);
    }).catch(() => {});

    // Drive vault refresh
    setDriveFeedback(null);
    setDriveSyncResult(null);
    api.getDriveVaultStatus().then((data) => {
      setDriveStatus(data);
      const urlToUse = data.webhookUrl || localStorage.getItem("steve_drive_webhook_url") || DEFAULT_DRIVE_VAULT_URL;
      setDriveWebhookUrl(urlToUse);
      localStorage.setItem("steve_drive_webhook_url", urlToUse);
    }).catch(() => {
      const fallback = localStorage.getItem("steve_drive_webhook_url") || DEFAULT_DRIVE_VAULT_URL;
      setDriveWebhookUrl(fallback);
    });
    api.getDriveTemplate().then((code) => setDriveTemplateCode(code)).catch(() => {});
    api.getIntegrationSecrets().then((sec) => {
      setSecretStatus({
        hasGithubToken: sec.hasGithubToken,
        hasCfToken: sec.hasCfToken,
        hasDriveToken: sec.hasDriveToken,
      });
      if (sec.cfAccountId) setCfAccountId(sec.cfAccountId);
      if (sec.driveClientId) setDriveClientId(sec.driveClientId);
    }).catch(() => {});
  }, [isOpen, systemPrompt]);

  if (!isOpen) return null;

  // ── Brain endpoint handlers ──────────────────────────────────────
  const handleTestBrain1 = async () => {
    const trimmed = colabUrl.trim();
    if (!trimmed) return;
    setTestingBrain1(true);
    setTestResult1(null);
    try {
      const res = await api.testBrainEndpoint(trimmed);
      setTestResult1(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestResult1({ online: false, error: msg });
    } finally {
      setTestingBrain1(false);
    }
  };

  const handleTestBrain2 = async () => {
    const trimmed = engineUrl.trim();
    if (!trimmed) return;
    setTestingBrain2(true);
    setTestResult2(null);
    try {
      if (trimmed.includes("127.0.0.1") || trimmed.includes("localhost")) {
        setTestResult2({
          online: false,
          error: "Paste your Cloudflare Tunnel URL (https://xxxx.trycloudflare.com); laptop engine auto-registers on startup.",
        });
      } else {
        const res = await api.testBrainEndpoint(trimmed);
        setTestResult2(res);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestResult2({ online: false, error: msg });
    } finally {
      setTestingBrain2(false);
    }
  };

  const handleSaveBrains = async () => {
    setBrainSaving(true);
    setBrainSaveSuccess(null);
    setBrainSaveError(null);
    try {
      await api.updateBrainEndpoints({
        colabApiUrl: colabUrl.trim(),
        engineApiUrl: engineUrl.trim(),
      });
      setBrainSaveSuccess("Brain endpoints saved & activated globally across D1 and Edge cache!");
      setTimeout(() => setBrainSaveSuccess(null), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setBrainSaveError(`Failed to save endpoints: ${msg}`);
    } finally {
      setBrainSaving(false);
    }
  };

  // ── Drive vault handlers ─────────────────────────────────────────
  const handleDriveTestAndSave = async () => {
    const trimmed = driveWebhookUrl.trim() || DEFAULT_DRIVE_VAULT_URL;
    setDriveSaving(true);
    setDriveFeedback(null);
    try {
      localStorage.setItem("steve_drive_webhook_url", trimmed);
      const res = await api.updateDriveConfig(trimmed);
      if (res.linked || res.success) {
        setDriveFeedback({ type: "success", text: `Connected to 5TB Google Drive Vault (${res.latencyMs || 0}ms)!` });
      } else {
        setDriveFeedback({ type: "error", text: res.error || "Could not reach Google Drive. Verify Apps Script deployment." });
      }
      const refreshed = await api.getDriveVaultStatus();
      setDriveStatus(refreshed);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setDriveFeedback({ type: "error", text: `Failed to configure: ${msg}` });
    } finally {
      setDriveSaving(false);
    }
  };

  const handleDriveSyncAll = async () => {
    setDriveSyncingAll(true);
    setDriveSyncResult(null);
    try {
      const res = await api.syncAllToDrive();
      setDriveSyncResult(`Synced ${res.syncedProjects} projects and ${res.syncedSkills} skills to Google Drive Vault!`);
      const refreshed = await api.getDriveVaultStatus();
      setDriveStatus(refreshed);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setDriveSyncResult(`Sync error: ${msg}`);
    } finally {
      setDriveSyncingAll(false);
    }
  };

  const handleCopyDriveTemplate = () => {
    navigator.clipboard.writeText(driveTemplateCode);
    setDriveCopied(true);
    setTimeout(() => setDriveCopied(false), 2000);
  };

  // ── General settings save ────────────────────────────────────────
  const handleSaveGeneral = () => {
    onSaveSystemPrompt(localPrompt);
    api.setApiUrl(apiUrl.trim());

    saveApiKeys({
      gemini: geminiKey,
      claude: claudeKey,
      openai: openAiKey,
      deepseek: deepseekKey,
    });

    api.setMentorKeys({
      geminiApiKey: geminiKey,
      claudeApiKey: claudeKey,
      openAiApiKey: openAiKey,
      deepseekApiKey: deepseekKey,
    });
    localStorage.setItem("steve_mentor_distill_enabled", String(mentorDistillEnabled));
    localStorage.setItem("steve_distill_only_local", String(distillOnlyLocal));
    localStorage.setItem("steve_voice_profile", voiceProfile);

    window.dispatchEvent(
      new CustomEvent("steve:voice-profile-changed", {
        detail: voiceProfile,
      })
    );

    window.dispatchEvent(
      new CustomEvent("steve:mentor-keys-changed", {
        detail: {
          geminiApiKey: geminiKey.trim(),
          claudeApiKey: claudeKey.trim(),
          openAiApiKey: openAiKey.trim(),
          deepseekApiKey: deepseekKey.trim(),
          distillOnlyLocal,
        },
      })
    );
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  // ═════════════════════════════════════════════════════════════════
  // ██  RENDER
  // ═════════════════════════════════════════════════════════════════
  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm animate-fade-in"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* ── Sliding Drawer ──────────────────────────────────────── */}
      <div
        className="fixed top-0 right-0 h-full w-full max-w-xl bg-[#090e1a] border-l border-cyan-500/30 shadow-[0_0_60px_rgba(0,240,255,0.12)] flex flex-col animate-slide-in-right"
        style={{ animation: "slideInRight 0.3s ease-out forwards" }}
      >
        {/* ── Header ────────────────────────────────────────────── */}
        <div className="bg-[#0b1324]/90 px-5 py-3.5 border-b border-cyber-border flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2.5">
            <Shield className="w-5 h-5 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Steve Command Center</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-cyber-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Tab Bar ───────────────────────────────────────────── */}
        <div className="flex border-b border-cyber-border bg-[#0b1324]/60 shrink-0 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 min-w-0 px-2 py-2.5 text-[11px] font-mono font-semibold tracking-wide flex items-center justify-center space-x-1.5 transition-all cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? "text-cyan-300 border-b-2 border-cyan-400 bg-cyan-950/30"
                  : "text-slate-400 hover:text-slate-200 hover:bg-[#0f1a2e] border-b-2 border-transparent"
              }`}
            >
              <span>{tab.emoji}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* ── Scrollable Content ────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto">
          {/* ────────────────────────────────────────────────────── */}
          {/* TAB 1: 🧠 Brain Endpoints                            */}
          {/* ────────────────────────────────────────────────────── */}
          {activeTab === "brain" && (
            <div className="p-5 space-y-5">
              {/* Title */}
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-xl bg-purple-950/80 border border-purple-500/50 text-purple-300 shadow-glow-purple">
                  <Brain className="w-5 h-5 text-purple-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white font-mono flex items-center space-x-2">
                    <span>Brain Endpoint Manager</span>
                    <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
                      Dual-Brain Live Sync
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Configure, test, and activate your frontier Colab GPU and local engine URLs.
                  </p>
                </div>
              </div>

              {/* Success / Error Banners */}
              {brainSaveSuccess && (
                <div className="p-3 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 text-xs font-mono flex items-center space-x-2 animate-fade-in">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{brainSaveSuccess}</span>
                </div>
              )}
              {brainSaveError && (
                <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-300 text-xs font-mono flex items-center space-x-2 animate-fade-in">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{brainSaveError}</span>
                </div>
              )}

              {/* Brain 1: Colab */}
              <div className="glass-panel p-4 rounded-xl border border-purple-500/40 space-y-3 bg-[#0d1424]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Brain className="w-4 h-4 text-purple-400" />
                    <span className="text-xs font-bold text-purple-200 uppercase tracking-wider font-mono">
                      Brain 1: Primary Frontier Mind (Colab Qwythos-9B)
                    </span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950/70 border border-purple-500/30 text-purple-300">
                    1M Context • 4-bit T4 GPU
                  </span>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Paste your active Google Colab Cloudflare tunnel URL. Auto-syncs via Colab webhook or update manually anytime:
                </p>

                <div className="space-y-2">
                  <div className="flex items-center space-x-2">
                    <div className="flex-1 flex items-center bg-[#060a14] border border-[#1e2d44] focus-within:border-purple-500/70 rounded-xl px-3 py-2 shadow-inner">
                      <Globe className="w-4 h-4 text-purple-400 mr-2 shrink-0" />
                      <input
                        type="text"
                        value={colabUrl}
                        onChange={(e) => setColabUrl(e.target.value)}
                        placeholder="https://xxxx.trycloudflare.com"
                        className="w-full bg-transparent text-xs text-purple-200 placeholder-slate-600 outline-none font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleTestBrain1}
                      disabled={testingBrain1 || !colabUrl.trim()}
                      className="px-3.5 py-2 rounded-xl bg-purple-950/80 hover:bg-purple-900 border border-purple-500/40 text-purple-300 font-semibold text-xs font-mono flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {testingBrain1 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                      <span>{testingBrain1 ? "Pinging..." : "Test"}</span>
                    </button>
                  </div>
                  {testResult1 && (
                    <div className={`p-2 rounded-lg text-[11px] font-mono flex items-center space-x-1.5 ${
                      testResult1.online
                        ? "bg-emerald-950/60 border border-emerald-500/40 text-emerald-300"
                        : "bg-rose-950/60 border border-rose-500/40 text-rose-300"
                    }`}>
                      <span className={`w-2 h-2 rounded-full ${testResult1.online ? "bg-emerald-400" : "bg-rose-500"}`} />
                      <span>
                        {testResult1.online
                          ? `Connected — Qwythos-9B-Claude-Mythos (${testResult1.latencyMs ?? 0}ms)`
                          : `Unreachable: ${testResult1.error || "Connection timed out"}`}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Brain 2: Local Gemma-12B */}
              <div className="glass-panel p-4 rounded-xl border border-emerald-500/40 space-y-3 bg-[#0d1424]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Cpu className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-bold text-emerald-200 uppercase tracking-wider font-mono">
                      Brain 2: Secondary Core (Local Gemma-4-12B)
                    </span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/30 text-emerald-300">
                    17GB Local Core • Private Network Access
                  </span>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Your laptop engine (<code>wake_gemma_brain2.py</code>) automatically registers its live Cloudflare Tunnel URL on startup, or paste it below:
                </p>

                <div className="space-y-2">
                  <div className="flex items-center space-x-2">
                    <div className="flex-1 flex items-center bg-[#060a14] border border-[#1e2d44] focus-within:border-emerald-500/70 rounded-xl px-3 py-2 shadow-inner">
                      <HardDrive className="w-4 h-4 text-emerald-400 mr-2 shrink-0" />
                      <input
                        type="text"
                        value={engineUrl}
                        onChange={(e) => setEngineUrl(e.target.value)}
                        placeholder="https://xxxx.trycloudflare.com"
                        className="w-full bg-transparent text-xs text-emerald-200 placeholder-slate-600 outline-none font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleTestBrain2}
                      disabled={testingBrain2 || !engineUrl.trim()}
                      className="px-3.5 py-2 rounded-xl bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 font-semibold text-xs font-mono flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {testingBrain2 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                      <span>{testingBrain2 ? "Pinging..." : "Test"}</span>
                    </button>
                  </div>

                  {testResult2 && (
                    <div className={`p-2 rounded-lg text-[11px] font-mono flex items-center space-x-1.5 ${
                      testResult2.online
                        ? "bg-emerald-950/60 border border-emerald-500/40 text-emerald-300"
                        : "bg-rose-950/60 border border-rose-500/40 text-rose-300"
                    }`}>
                      <span className={`w-2 h-2 rounded-full ${testResult2.online ? "bg-emerald-400" : "bg-rose-500"}`} />
                      <span>
                        {testResult2.online
                          ? `Connected — Gemma-4-12B (${testResult2.latencyMs ?? 0}ms)`
                          : `Unreachable: ${testResult2.error || "Verify engine/app.py or tunnel is running"}`}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Save Brain Endpoints */}
              <button
                type="button"
                onClick={handleSaveBrains}
                disabled={brainSaving}
                className="w-full px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-white text-xs font-mono font-bold flex items-center justify-center space-x-1.5 transition-all shadow-glow-purple cursor-pointer disabled:opacity-50"
              >
                {brainSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{brainSaving ? "Saving Globally..." : "Save & Activate Brain Endpoints"}</span>
              </button>

              <span className="block text-[11px] font-mono text-slate-500 text-center">
                Changes persist to Cloudflare D1 with instant global activation.
              </span>

              {/* ── Sub-Section: Platform, Telemetry & Directives ─────── */}
              <div className="pt-4 border-t border-cyber-border space-y-4">
                <div className="flex items-center space-x-2 text-xs font-mono font-bold text-cyan-300 uppercase tracking-wider">
                  <Shield className="w-4 h-4 text-cyan-400" />
                  <span>Platform, Telemetry & Directives</span>
                </div>

                {/* Active Session Info */}
                <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-cyan-950 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                      <Key className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-mono text-slate-400">Authenticated Session</div>
                      <div className="text-sm font-semibold text-white">
                        {currentUser?.username || "steve_admin"} ({currentUser?.role || "admin"})
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onLogout}
                    className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Terminate Session</span>
                  </button>
                </div>

                {/* Web Access Toggle */}
                <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                        webAccess ? "bg-cyan-950/80 border-cyan-500/40 text-cyan-400" : "bg-slate-900 border-slate-700 text-slate-500"
                      }`}
                    >
                      <Globe className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white flex items-center space-x-2">
                        <span>Web Access</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                            webAccess
                              ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                              : "bg-slate-800 text-slate-400 border-slate-700"
                          }`}
                        >
                          {webAccess ? "ACTIVE (SEARCH + READ)" : "DISABLED (OFFLINE)"}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400">
                        Enables Steve to search Google and fetch readable web documents with SSRF security guards.
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !webAccess;
                      setWebAccess(next);
                      localStorage.setItem("steve_web_access", String(next));
                      window.dispatchEvent(new CustomEvent("steve:web-access-changed", { detail: next }));
                    }}
                    className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                      webAccess ? "bg-cyan-500" : "bg-slate-700"
                    }`}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                        webAccess ? "translate-x-6" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {/* Steve Signature Male Voice */}
                <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center space-x-3">
                      <div className="w-10 h-10 rounded-xl bg-cyan-950/80 border border-cyan-500/40 text-cyan-400 flex items-center justify-center flex-shrink-0">
                        <Volume2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white flex items-center space-x-2">
                          <span>Steve Signature Male Voice</span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono border bg-emerald-500/10 text-emerald-300 border-emerald-500/40">
                            LOCKED • MULTILINGUAL ACTIVE
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Modeled on reference recording (<span className="text-cyan-300 font-mono">voice-preview.mp3</span>). Warm conversational baritone (~125 Hz) across English, Urdu, Punjabi, French, and Spanish.
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isPlayingReference) {
                            stopSteveReferenceAudio();
                            setIsPlayingReference(false);
                          } else {
                            setIsPlayingReference(true);
                            playSteveReferenceAudio(
                              () => setIsPlayingReference(true),
                              () => setIsPlayingReference(false)
                            );
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-mono flex items-center space-x-1.5 transition-all cursor-pointer ${
                          isPlayingReference
                            ? "bg-rose-950/80 border-rose-500/50 text-rose-300 shadow-lg"
                            : "bg-[#131e30] border-[#243859] text-slate-300 hover:text-white hover:border-cyan-500/50"
                        }`}
                        title="Play/Stop reference voice recording (voice-preview.mp3)"
                      >
                        {isPlayingReference ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-rose-400 text-rose-400 animate-pulse" />
                            <span>Stop Reference</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-cyan-400 text-cyan-400" />
                            <span>Play Reference MP3</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          speakAsSteve(
                            "Hello! Main Steve bol raha hoon. Multilingual neural core active, operating on calibrated male identity."
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
                        title="Test Steve's Spoken Speech Output"
                      >
                        <Play className="w-3.5 h-3.5 fill-cyan-400" />
                        <span>Test Voice</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-[#070d18] border border-[#1b2b46] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <div className="flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="text-slate-300 font-semibold">Identity:</span>
                      <span className="text-cyan-300">Steve Signature Male</span>
                    </div>
                    <div className="text-slate-400">
                      Pitch: <span className="text-white">0.96 (125 Hz baritone)</span> • Pace: <span className="text-white">0.98 (conversational)</span>
                    </div>
                    <div className="text-[11px] text-emerald-400">
                      ✓ All legacy female voices permanently disabled
                    </div>
                  </div>
                </div>

                {/* AI Teacher & Knowledge Ingestion Network */}
                <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                          mentorDistillEnabled
                            ? "bg-purple-950/80 border-purple-500/40 text-purple-400"
                            : "bg-slate-900 border-slate-700 text-slate-500"
                        }`}
                      >
                        <GraduationCap className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white flex items-center space-x-2">
                          <span>AI Teacher & Knowledge Ingestion Network</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                              mentorDistillEnabled
                                ? "bg-purple-500/10 text-purple-300 border-purple-500/30"
                                : "bg-slate-800 text-slate-400 border-slate-700"
                            }`}
                          >
                            {mentorDistillEnabled ? "TEACHER APIS ACTIVE" : "OFFLINE"}
                          </span>
                        </div>
                        <div className="text-xs text-purple-300/90 mt-0.5">
                          These models are used solely as mentors to research, synthesize, and train Steve. Steve answers all your chats using his own local engine.
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setMentorDistillEnabled(!mentorDistillEnabled)}
                      className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                        mentorDistillEnabled ? "bg-purple-500" : "bg-slate-700"
                      }`}
                    >
                      <div
                        className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                          mentorDistillEnabled ? "translate-x-6" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {mentorDistillEnabled && (
                    <div className="space-y-4 pt-2 border-t border-cyber-border/60 font-mono text-xs">
                      <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-500/30 flex items-center justify-between">
                        <div className="flex items-center space-x-2.5">
                          <Shield className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                          <div>
                            <div className="text-[11px] font-bold text-emerald-300">
                              Prioritize Local Engine (Auto-fallback to Gemini Edge)
                            </div>
                            <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                              When local engine is running, answers directly via Gemma-4-12b-it. Seamlessly uses Google Gemini when local engine is offline.
                            </div>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={distillOnlyLocal}
                          onChange={(e) => setDistillOnlyLocal(e.target.checked)}
                          className="w-4 h-4 rounded border-emerald-500/40 text-emerald-500 focus:ring-0 cursor-pointer"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="flex items-center justify-between text-slate-300 mb-1">
                            <span>Google Gemini API Key:</span>
                            <span className="text-[10px] text-slate-500 font-sans">gemini-2.0-flash</span>
                          </label>
                          <input
                            type="password"
                            value={geminiKey}
                            onChange={(e) => setGeminiKey(e.target.value)}
                            placeholder="AIzaSy..."
                            className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-400/60"
                          />
                        </div>

                        <div>
                          <label className="flex items-center justify-between text-slate-300 mb-1">
                            <span>Anthropic Claude API Key:</span>
                            <span className="text-[10px] text-slate-500 font-sans">claude-3-5-sonnet</span>
                          </label>
                          <input
                            type="password"
                            value={claudeKey}
                            onChange={(e) => setClaudeKey(e.target.value)}
                            placeholder="sk-ant-api03-..."
                            className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-400/60"
                          />
                        </div>

                        <div>
                          <label className="flex items-center justify-between text-slate-300 mb-1">
                            <span>OpenAI API Key:</span>
                            <span className="text-[10px] text-slate-500 font-sans">gpt-4o / 4o-mini</span>
                          </label>
                          <input
                            type="password"
                            value={openAiKey}
                            onChange={(e) => setOpenAiKey(e.target.value)}
                            placeholder="sk-proj-..."
                            className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-400/60"
                          />
                        </div>

                        <div>
                          <label className="flex items-center justify-between text-slate-300 mb-1">
                            <span>DeepSeek API Key:</span>
                            <span className="text-[10px] text-slate-500 font-sans">deepseek-chat / reasoner</span>
                          </label>
                          <input
                            type="password"
                            value={deepseekKey}
                            onChange={(e) => setDeepseekKey(e.target.value)}
                            placeholder="sk-..."
                            className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-400/60"
                          />
                        </div>
                      </div>

                      <div className="text-[11px] text-cyan-300 font-mono bg-cyan-950/40 p-2.5 rounded-lg border border-cyan-500/30 leading-relaxed flex items-start space-x-2">
                        <Shield className="w-3.5 h-3.5 text-cyan-400 mt-0.5 flex-shrink-0" />
                        <span>
                          <strong>Teacher Distillation Policy:</strong> These models are used solely as mentors to research, synthesize, and train Steve. Steve answers all your chats using his own local engine.
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Cloudflare Worker / API Endpoint Configuration */}
                <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border space-y-3">
                  <div className="flex items-center space-x-2.5">
                    <Server className="w-4 h-4 text-cyan-400" />
                    <div className="text-xs font-mono text-slate-300 uppercase tracking-wider font-bold">
                      Cloudflare Worker / Edge API Route
                    </div>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={apiUrl}
                      onChange={(e) => setApiUrlState(e.target.value)}
                      placeholder="Leave blank for relative /api or enter https://your-worker.workers.dev"
                      className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600"
                    />
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Leave empty to use automatic Cloudflare Pages proxy (/api), or specify your deployed Cloudflare Worker URL.
                    </p>
                  </div>
                </div>

                {/* Engine Telemetry */}
                <div className="space-y-3">
                  <h3 className="text-xs font-mono text-slate-300 uppercase tracking-wider flex items-center space-x-2">
                    <Server className="w-4 h-4 text-cyan-400" />
                    <span>Edge & Engine Telemetry</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                    <div className="p-3 rounded-xl bg-cyber-900/80 border border-cyber-border">
                      <span className="text-slate-500 block mb-1">Worker Service:</span>
                      <span className="text-emerald-400 flex items-center space-x-1.5">
                        <Activity className="w-3.5 h-3.5" />
                        <span>{healthData?.service || "Steve Edge Backend"}</span>
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-cyber-900/80 border border-cyber-border">
                      <span className="text-slate-500 block mb-1">Local Inference Gateway:</span>
                      <span className="text-cyan-300 break-all">
                        {healthData?.engineGateway || "Cloudflare Tunnel Gateway"}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-cyber-900/80 border border-cyber-border">
                      <span className="text-slate-500 block mb-1">Inference Engine:</span>
                      <span className="text-purple-400 flex items-center space-x-1.5">
                        <Cpu className="w-3.5 h-3.5" />
                        <span>{healthData?.model || "Gemma-4-12b-it"}</span>
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-cyber-900/80 border border-cyber-border">
                      <span className="text-slate-500 block mb-1">Security Standard:</span>
                      <span className="text-slate-300">Web Crypto PBKDF2 + HMAC</span>
                    </div>
                  </div>
                </div>

                {/* System Prompt Override */}
                <div className="space-y-2">
                  <label className="block text-xs font-mono text-slate-300 uppercase tracking-wider">
                    Steve Core Directive Override
                  </label>
                  <textarea
                    value={localPrompt}
                    onChange={(e) => setLocalPrompt(e.target.value)}
                    placeholder="Leave blank to use default directive..."
                    rows={4}
                    className="glass-input w-full p-3 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 resize-none"
                  />
                  <p className="text-[11px] text-slate-500">
                    Overrides Steve's operational instructions across both the Web Chat and Telegram Bot interfaces.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* ────────────────────────────────────────────────────── */}
          {/* TAB 2: 🗄️ Memory Core                                */}
          {/* ────────────────────────────────────────────────────── */}
          {activeTab === "memory" && (
            <div className="p-5">
              <MemoryTab />
            </div>
          )}

          {/* ────────────────────────────────────────────────────── */}
          {/* TAB 3: 📚 Lessons & Auto-Study                       */}
          {/* ────────────────────────────────────────────────────── */}
          {activeTab === "lessons" && (
            <div className="p-5 space-y-4">
              {/* Auto-Study Toggle */}
              <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                      autoStudyEnabled
                        ? "bg-emerald-950/80 border-emerald-500/40 text-emerald-400"
                        : "bg-slate-900 border-slate-700 text-slate-500"
                    }`}
                  >
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white flex items-center space-x-2">
                      <span>Auto-Study Mode</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                          autoStudyEnabled
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                            : "bg-slate-800 text-slate-400 border-slate-700"
                        }`}
                      >
                        {autoStudyEnabled ? "ACTIVE" : "OFF"}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400">
                      Steve automatically studies new lessons and reinforces memory during idle time.
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onToggleAutoStudy}
                  className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    autoStudyEnabled ? "bg-emerald-500" : "bg-slate-700"
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      autoStudyEnabled ? "translate-x-6" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* LessonsTab Component */}
              <LessonsTab />
            </div>
          )}

          {/* ────────────────────────────────────────────────────── */}
          {/* TAB 4: ☁️ Vault & Telegram                           */}
          {/* ────────────────────────────────────────────────────── */}
          {activeTab === "vault" && (
            <div className="p-5 space-y-6">
              {/* ── Inline Drive Vault ──────────────────────────── */}
              <div className="space-y-4">
                <div className="flex items-center space-x-2.5">
                  <div className="p-2 rounded-xl bg-cyan-950/80 border border-cyan-500/50 text-cyan-300">
                    <Cloud className="w-5 h-5 text-cyan-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white font-mono flex items-center space-x-2">
                      <span>5TB Google Drive Cloud Storage Vault</span>
                      <span className={`text-[10px] font-sans px-2 py-0.5 rounded-full border ${
                        driveStatus?.linked || driveWebhookUrl.includes("AKfycbyGE7DYYaylfz8AFmNHw2tbOsVx4EiH6qwKuflApX4coioUxhWTXvYztchlf5s2tUB8")
                          ? "bg-emerald-950/80 border-emerald-500/40 text-emerald-300"
                          : "bg-slate-900 border-slate-700 text-slate-400"
                      }`}>
                        {driveStatus?.linked || driveWebhookUrl.includes("AKfycbyGE7DYYaylfz8AFmNHw2tbOsVx4EiH6qwKuflApX4coioUxhWTXvYztchlf5s2tUB8")
                          ? "🟢 Linked — 5.0 TB Cloud Active"
                          : "⚪ Not Linked"}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400">
                      Offload all projects, skills, chat archives & tools into your 5TB Google Drive.
                    </p>
                  </div>
                </div>

                {driveFeedback && (
                  <div className={`p-3 rounded-xl border text-xs font-mono flex items-center space-x-2 animate-fade-in ${
                    driveFeedback.type === "success"
                      ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-300"
                      : "bg-rose-950/80 border-rose-500/50 text-rose-300"
                  }`}>
                    {driveFeedback.type === "success" ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
                    <span>{driveFeedback.text}</span>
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
                    <span className="text-sm font-bold text-emerald-300 font-mono">{driveStatus?.totalProjectsSynced || 0} Saved</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0d1424] border border-cyber-border">
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">Mastered Skills</span>
                    <span className="text-sm font-bold text-purple-300 font-mono">{driveStatus?.totalSkillsSynced || 0} Modules</span>
                  </div>
                </div>

                {/* Webhook Config */}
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
                        value={driveWebhookUrl}
                        onChange={(e) => setDriveWebhookUrl(e.target.value)}
                        placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                        className="w-full bg-transparent text-xs text-cyan-200 placeholder-slate-600 outline-none font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleDriveTestAndSave}
                      disabled={driveSaving || !driveWebhookUrl.trim()}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 hover:brightness-110 text-white font-bold text-xs font-mono flex items-center space-x-1.5 transition-all shadow-glow-cyan cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {driveSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                      <span>{driveSaving ? "Testing..." : "Test & Link Vault"}</span>
                    </button>
                  </div>

                  {/* Bulk Sync */}
                  {(driveStatus?.linked || Boolean(driveWebhookUrl.trim())) && (
                    <div className="pt-2 flex items-center justify-between border-t border-[#1a273e]">
                      <span className="text-[11px] font-mono text-slate-400">
                        Target: <code>Steve_AI_5TB_Vault/</code>
                      </span>
                      <button
                        type="button"
                        onClick={handleDriveSyncAll}
                        disabled={driveSyncingAll}
                        className="px-3 py-1.5 rounded-lg bg-[#14213d] hover:bg-[#1a2e57] border border-cyan-500/30 text-cyan-300 text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${driveSyncingAll ? "animate-spin" : ""}`} />
                        <span>{driveSyncingAll ? "Mirroring to Drive..." : "Sync / Mirror All to Drive"}</span>
                      </button>
                    </div>
                  )}

                  {driveSyncResult && (
                    <div className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 text-[11px] font-mono">
                      {driveSyncResult}
                    </div>
                  )}
                </div>

                {/* Setup Guide / Template */}
                <div className="glass-panel p-4 rounded-xl border border-cyber-border space-y-3 bg-[#0d1424]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300 font-mono">
                      1-Minute Setup Guide (No Coding Needed)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowDriveTemplate(!showDriveTemplate)}
                      className="text-[11px] font-mono text-cyan-400 hover:underline cursor-pointer"
                    >
                      {showDriveTemplate ? "Hide Script Code" : "View Google Apps Script Code"}
                    </button>
                  </div>

                  <ol className="text-[11px] text-slate-400 space-y-1.5 list-decimal pl-4 leading-relaxed font-sans">
                    <li>Open <a href="https://script.google.com" target="_blank" rel="noreferrer" className="text-cyan-400 underline">script.google.com</a> on your Google account with the 5TB Drive.</li>
                    <li>Click <strong>New Project</strong> and replace the code with the script below.</li>
                    <li>Click <strong>Deploy → New Deployment</strong> → Select <strong>Web App</strong>.</li>
                    <li>Set <em>Execute as:</em> <strong>Me</strong> and <em>Who has access:</em> <strong>Anyone</strong>.</li>
                    <li>Click <strong>Deploy</strong> and paste your Web App URL into the box above!</li>
                  </ol>

                  {showDriveTemplate && (
                    <div className="space-y-2 pt-2 animate-fade-in">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono text-slate-400">Code.gs:</span>
                        <button
                          type="button"
                          onClick={handleCopyDriveTemplate}
                          className="px-2 py-1 rounded bg-[#1e2d44] hover:bg-cyan-900 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono flex items-center space-x-1 cursor-pointer"
                        >
                          {driveCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{driveCopied ? "Copied!" : "Copy Code"}</span>
                        </button>
                      </div>
                      <pre className="p-3 rounded-lg bg-[#050811] border border-[#1b263b] text-[10px] font-mono text-slate-300 max-h-48 overflow-y-auto leading-tight">
                        {driveTemplateCode}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              {/* ── GitHub Auto-Push & Cloudflare Deploy Credentials ─── */}
              <div className="glass-panel p-4 rounded-xl border border-purple-500/40 space-y-3 bg-[#0d1424]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-200 uppercase tracking-wider font-mono">
                    🚀 Autonomous GitHub & Cloudflare Deploy Keys
                  </span>
                  <span className="text-[10px] font-mono text-emerald-300">
                    Stored in D1 Vault
                  </span>
                </div>

                <div className="space-y-2.5 text-xs font-mono">
                  <div>
                    <label className="flex items-center justify-between text-slate-300 mb-1 text-[11px]">
                      <span>GitHub Personal Access Token (PAT):</span>
                      <span className={secretStatus.hasGithubToken ? "text-emerald-400" : "text-slate-500"}>
                        {secretStatus.hasGithubToken ? "✓ Saved" : "Not configured"}
                      </span>
                    </label>
                    <input
                      type="password"
                      value={githubPat}
                      onChange={(e) => setGithubPat(e.target.value)}
                      placeholder="ghp_... (repo + workflow scope)"
                      className="glass-input w-full p-2 rounded-xl text-xs text-slate-200 placeholder-slate-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="flex items-center justify-between text-slate-300 mb-1 text-[11px]">
                        <span>Cloudflare API Token:</span>
                        <span className={secretStatus.hasCfToken ? "text-emerald-400" : "text-slate-500"}>
                          {secretStatus.hasCfToken ? "✓ Saved" : "Not set"}
                        </span>
                      </label>
                      <input
                        type="password"
                        value={cfApiToken}
                        onChange={(e) => setCfApiToken(e.target.value)}
                        placeholder="Cloudflare Pages/Workers Token"
                        className="glass-input w-full p-2 rounded-xl text-xs text-slate-200 placeholder-slate-600"
                      />
                    </div>
                    <div>
                      <label className="text-slate-300 mb-1 block text-[11px]">
                        Cloudflare Account ID:
                      </label>
                      <input
                        type="text"
                        value={cfAccountId}
                        onChange={(e) => setCfAccountId(e.target.value)}
                        placeholder="32-char Cloudflare Account ID"
                        className="glass-input w-full p-2 rounded-xl text-xs text-slate-200 placeholder-slate-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-slate-300 mb-1 block text-[11px]">
                          Google OAuth Client ID (for 1-Click Drive Auth):
                        </label>
                        <input
                          type="text"
                          value={driveClientId}
                          onChange={(e) => setDriveClientId(e.target.value)}
                          placeholder="12345-xxxx.apps.googleusercontent.com"
                          className="glass-input w-full p-2 rounded-xl text-xs text-slate-200 placeholder-slate-600"
                        />
                      </div>
                      <div>
                        <label className="flex items-center justify-between text-slate-300 mb-1 text-[11px]">
                          <span>Google Drive OAuth Access Token:</span>
                          <span className={secretStatus.hasDriveToken ? "text-emerald-400" : "text-slate-500"}>
                            {secretStatus.hasDriveToken ? "✓ OAuth Active" : "Optional / Apps Script"}
                          </span>
                        </label>
                        <input
                          type="password"
                          value={driveAccessToken}
                          onChange={(e) => setDriveAccessToken(e.target.value)}
                          placeholder="ya29.... (or click Authorize OAuth)"
                          className="glass-input w-full p-2 rounded-xl text-xs text-slate-200 placeholder-slate-600"
                        />
                      </div>
                    </div>

                    {driveClientId.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          const redirectUri = window.location.origin;
                          const authUrl =
                            `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(driveClientId.trim())}` +
                            `&redirect_uri=${encodeURIComponent(redirectUri)}` +
                            `&response_type=token&scope=${encodeURIComponent("https://www.googleapis.com/auth/drive.file")}&prompt=consent`;
                          const popup = window.open(authUrl, "steve_gdrive_oauth", "width=520,height=640");
                          const onMsg = async (ev: MessageEvent) => {
                            if (ev.origin !== window.location.origin || ev.data?.type !== "steve:gdrive-oauth-token") return;
                            window.removeEventListener("message", onMsg);
                            const token = String(ev.data.accessToken || "").trim();
                            if (token) {
                              setDriveAccessToken(token);
                              await api.saveIntegrationSecrets({
                                driveClientId: driveClientId.trim(),
                                driveAccessToken: token,
                              }).catch(() => {});
                              setSecretStatus((s) => ({ ...s, hasDriveToken: true }));
                              setSecretsSavedMsg("Google Drive OAuth authorized & token saved to D1!");
                              setTimeout(() => setSecretsSavedMsg(null), 4000);
                            }
                            try { popup?.close(); } catch {}
                          };
                          window.addEventListener("message", onMsg);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 hover:bg-emerald-600/30 text-emerald-300 text-[11px] font-bold flex items-center space-x-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Authorize Google Drive OAuth Popup</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={savingSecrets}
                    onClick={async () => {
                      setSavingSecrets(true);
                      setSecretsSavedMsg(null);
                      try {
                        await api.saveIntegrationSecrets({
                          githubToken: githubPat.trim() || undefined,
                          cfApiToken: cfApiToken.trim() || undefined,
                          cfAccountId: cfAccountId.trim() || undefined,
                          driveClientId: driveClientId.trim() || undefined,
                          driveAccessToken: driveAccessToken.trim() || undefined,
                        });
                        const sec = await api.getIntegrationSecrets();
                        setSecretStatus({
                          hasGithubToken: sec.hasGithubToken,
                          hasCfToken: sec.hasCfToken,
                          hasDriveToken: sec.hasDriveToken,
                        });
                        setGithubPat("");
                        setCfApiToken("");
                        setDriveAccessToken("");
                        setSecretsSavedMsg("Integration credentials saved to D1!");
                        setTimeout(() => setSecretsSavedMsg(null), 3000);
                      } catch (err: any) {
                        setSecretsSavedMsg(`Failed: ${err?.message || "error"}`);
                      } finally {
                        setSavingSecrets(false);
                      }
                    }}
                    className="w-full px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:brightness-110 text-white font-bold text-xs flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingSecrets ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Save Deploy & Drive Credentials</span>
                  </button>

                  {secretsSavedMsg && (
                    <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[11px]">
                      {secretsSavedMsg}
                    </div>
                  )}
                </div>
              </div>

              {/* ── Divider ─────────────────────────────────────── */}
              <div className="flex items-center space-x-3">
                <div className="flex-1 border-t border-cyber-border" />
                <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Telegram Bot</span>
                <div className="flex-1 border-t border-cyber-border" />
              </div>

              {/* ── Telegram Settings (rendered inline) ─────────── */}
              <TelegramSettings />
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* GENERAL SETTINGS (always below tabs)                   */}
          </div>

        {/* ── Sticky Footer ─────────────────────────────────────── */}
        <div className="bg-[#0b1324]/90 px-5 py-3 border-t border-cyber-border flex items-center justify-between shrink-0">
          <div className="text-xs text-slate-500 font-mono">
            {saved ? (
              <span className="text-emerald-400 flex items-center space-x-1">
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Directive Saved & Active</span>
              </span>
            ) : (
              <span>Session encrypted via signed JWT</span>
            )}
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-cyber-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSaveGeneral}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-cyber-950 font-medium text-xs shadow-glow-cyan transition-all cursor-pointer"
            >
              Apply Settings
            </button>
          </div>
        </div>
      </div>

      {/* ── Slide-in animation keyframes ────────────────────────── */}
      <style>{`
        @keyframes slideInRight {
          from { transform: translateX(100%); }
          to   { transform: translateX(0); }
        }
      `}</style>
    </div>
  );
};
