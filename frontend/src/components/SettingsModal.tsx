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
  Mail,
  Lock,
  Trash2,
  Plus,
  KeyRound,
} from "lucide-react";
import { api, describeBrainRuntimeMode, DEFAULT_DRIVE_VAULT_URL } from "../lib/api";
import type {
  HealthResponse,
  User,
  DriveVaultStatusResponse,
  GoogleSlotPublicStatus,
  DriveQuotaResponse,
  LiveBrainStatusResponse,
  VaultNoteItem,
} from "../lib/api";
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
  // ── Active tab (fresh per mount; unmount handles cleanup) ────────
  const [activeTab, setActiveTab] = useState<TabId>((initialTab as TabId) || "brain");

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

  // ── Brain endpoints state (synced live from Worker KV/D1) ─────────
  const [colabUrl, setColabUrl] = useState<string>("");
  const [engineUrl, setEngineUrl] = useState<string>("");
  const [brainTelemetry, setBrainTelemetry] = useState<LiveBrainStatusResponse | null>(null);
  const [refreshingBrains, setRefreshingBrains] = useState<boolean>(false);

  // ── GitHub, Cloudflare, Telegram & Isolated Dual Google OAuth Vault ────
  const [githubPat, setGithubPat] = useState<string>("");
  const [cfApiToken, setCfApiToken] = useState<string>("");
  const [cfAccountId, setCfAccountId] = useState<string>("");
  const [telegramBotToken, setTelegramBotToken] = useState<string>("");
  const [gmailRequireConfirm, setGmailRequireConfirm] = useState<boolean>(true);
  const [secretStatus, setSecretStatus] = useState<{
    hasGithubToken: boolean;
    githubMasked?: string;
    hasCfToken: boolean;
    cfTokenMasked?: string;
    hasTelegramToken?: boolean;
    telegramMasked?: string;
    hasDriveToken: boolean;
  }>({
    hasGithubToken: false,
    hasCfToken: false,
    hasTelegramToken: false,
    hasDriveToken: false,
  });
  const [gmailAccount, setGmailAccount] = useState<GoogleSlotPublicStatus | null>(null);
  const [driveAccount, setDriveAccount] = useState<GoogleSlotPublicStatus | null>(null);
  const [driveQuota, setDriveQuota] = useState<DriveQuotaResponse | null>(null);
  const [gmailClientId, setGmailClientId] = useState<string>("");
  const [gmailClientSecret, setGmailClientSecret] = useState<string>("");
  const [gmailAccessToken, setGmailAccessToken] = useState<string>("");
  const [connectingGmail, setConnectingGmail] = useState<boolean>(false);
  const [driveClientId, setDriveClientId] = useState<string>("");
  const [driveClientSecret, setDriveClientSecret] = useState<string>("");
  const [driveAccessToken, setDriveAccessToken] = useState<string>("");
  const [connectingDrive, setConnectingDrive] = useState<boolean>(false);
  const [oauthFeedback, setOauthFeedback] = useState<string | null>(null);
  const [vaultNotes, setVaultNotes] = useState<VaultNoteItem[]>([]);
  const [newNoteTitle, setNewNoteTitle] = useState<string>("");
  const [newNoteContent, setNewNoteContent] = useState<string>("");
  const [savingNote, setSavingNote] = useState<boolean>(false);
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

  // ── Sync states asynchronously on open (zero synchronous setState in effect) ──
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const loadModalTelemetry = async () => {
      const active = getActiveApiKeys();
      if (cancelled) return;
      setGeminiKey(active.gemini);
      setClaudeKey(active.claude);
      setOpenAiKey(active.openai);
      setDeepseekKey(active.deepseek);
      setLocalPrompt(systemPrompt);
      setBrainSaveSuccess(null);
      setBrainSaveError(null);
      setTestResult1(null);
      setTestResult2(null);
      setDriveFeedback(null);
      setDriveSyncResult(null);

      await Promise.all([
        api.getHealth().then((res) => { if (!cancelled) setHealthData(res); }).catch(() => null),
        api.getEngineConfig(true).then((cfg) => {
          if (cancelled) return;
          if (cfg.colabApiUrl !== undefined) setColabUrl(cfg.colabApiUrl || "");
          if (cfg.engineUrl || cfg.tunnelUrl) setEngineUrl(cfg.engineUrl || cfg.tunnelUrl || "");
        }).catch(() => {}),
        api.getLiveBrainStatus(true).then((live) => {
          if (cancelled) return;
          setBrainTelemetry(live);
          if (live.primaryBrain?.url) setColabUrl((prev) => live.primaryBrain.url || prev);
          if (live.secondaryBrain?.url) setEngineUrl((prev) => live.secondaryBrain.url || prev);
        }).catch(() => {}),
        api.getDriveVaultStatus().then((data) => {
          if (cancelled) return;
          setDriveStatus(data);
          const urlToUse = data.webhookUrl || localStorage.getItem("steve_drive_webhook_url") || DEFAULT_DRIVE_VAULT_URL;
          setDriveWebhookUrl(urlToUse);
          localStorage.setItem("steve_drive_webhook_url", urlToUse);
        }).catch(() => {
          if (cancelled) return;
          const fallback = localStorage.getItem("steve_drive_webhook_url") || DEFAULT_DRIVE_VAULT_URL;
          setDriveWebhookUrl(fallback);
        }),
        api.getDriveTemplate().then((code) => { if (!cancelled) setDriveTemplateCode(code); }).catch(() => {}),
        api.getIntegrationSecrets().then((sec) => {
          if (cancelled) return;
          setSecretStatus({
            hasGithubToken: sec.hasGithubToken,
            githubMasked: sec.githubMasked,
            hasCfToken: sec.hasCfToken,
            cfTokenMasked: sec.cfTokenMasked,
            hasTelegramToken: sec.hasTelegramToken,
            telegramMasked: sec.telegramMasked,
            hasDriveToken: sec.hasDriveToken,
          });
          if (sec.cfAccountId) setCfAccountId(sec.cfAccountId);
          if (typeof sec.gmailRequireConfirm === "boolean") setGmailRequireConfirm(sec.gmailRequireConfirm);
          if (sec.driveAccount?.clientId) setDriveClientId(sec.driveAccount.clientId);
          else if (sec.driveClientId) setDriveClientId(sec.driveClientId);
          if (sec.gmailAccount?.clientId) setGmailClientId(sec.gmailAccount.clientId);
        }).catch(() => {}),
        api.getGoogleAccounts().then((res) => {
          if (cancelled) return;
          setGmailAccount(res.gmail);
          setDriveAccount(res.drive);
          setDriveQuota(res.quota);
          if (res.gmail?.clientId) setGmailClientId((prev) => prev || res.gmail.clientId);
          if (res.drive?.clientId) setDriveClientId((prev) => prev || res.drive.clientId);
        }).catch(() => {}),
        api.getVaultNotes().then((res) => {
          if (!cancelled && Array.isArray(res.notes)) setVaultNotes(res.notes);
        }).catch(() => {}),
      ]);
    };

    void loadModalTelemetry();
    return () => {
      cancelled = true;
      stopSteveReferenceAudio();
    };
  }, [isOpen, systemPrompt]);

  if (!isOpen) return null;

  // ── Brain endpoint handlers ──────────────────────────────────────
  const formatBrain1Reason = (rawReason?: string | null): string => {
    const raw = String(rawReason || "").trim();
    if (!raw) return "Not reachable";
    if (/530|tunnel|cloudflare/i.test(raw)) {
      return "Colab T4 session stopped or tunnel expired — re-run your Colab launcher cell";
    }
    return raw;
  };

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
      const freshLive = await api.getLiveBrainStatus(true).catch(() => null);
      if (freshLive) setBrainTelemetry(freshLive);
      setBrainSaveSuccess("Brain endpoints saved & activated in KV + D1 telemetry!");
      setTimeout(() => setBrainSaveSuccess(null), 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setBrainSaveError(`Failed to save endpoints: ${msg}`);
    } finally {
      setBrainSaving(false);
    }
  };

  const handleRefreshBrainTelemetry = async () => {
    setRefreshingBrains(true);
    try {
      const [cfg, live] = await Promise.all([
        api.getEngineConfig(true).catch(() => null),
        api.getLiveBrainStatus(true).catch(() => null),
      ]);
      if (cfg?.colabApiUrl) setColabUrl(cfg.colabApiUrl);
      if (cfg?.engineUrl || cfg?.tunnelUrl) setEngineUrl(cfg.engineUrl || cfg.tunnelUrl || "");
      if (live) {
        setBrainTelemetry(live);
        window.dispatchEvent(new CustomEvent("steve:brain-endpoints-updated"));
      }
    } finally {
      setRefreshingBrains(false);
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

  // ── Isolated Dual-Account Google OAuth & Encrypted Vault Handlers ──
  const refreshGoogleAccounts = async () => {
    try {
      const res = await api.getGoogleAccounts();
      setGmailAccount(res.gmail);
      setDriveAccount(res.drive);
      setDriveQuota(res.quota);
      setSecretStatus((s) => ({ ...s, hasDriveToken: Boolean(res.drive?.connected) }));
    } catch {}
  };

  const launchGoogleSlotOAuth = (slot: "gmail_primary" | "drive_5tb_vault") => {
    const clientId = (slot === "gmail_primary" ? gmailClientId : driveClientId).trim();
    const clientSecret = (slot === "gmail_primary" ? gmailClientSecret : driveClientSecret).trim();
    if (!clientId) {
      setOauthFeedback(
        slot === "gmail_primary"
          ? "Enter your Gmail OAuth Client ID before opening Google Account A sign-in."
          : "Enter your 5TB Drive OAuth Client ID before opening Google Account B sign-in."
      );
      return;
    }

    const redirectUri = window.location.origin;
    const scope =
      slot === "gmail_primary"
        ? "https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile"
        : "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.metadata.readonly https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile";
    const useCodeFlow = Boolean(clientSecret);
    const stateParam = `slot:${slot}`;
    const authUrl =
      `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&response_type=${useCodeFlow ? "code" : "token"}` +
      (useCodeFlow ? "&access_type=offline&include_granted_scopes=true" : "") +
      `&scope=${encodeURIComponent(scope)}` +
      `&state=${encodeURIComponent(stateParam)}` +
      `&prompt=${encodeURIComponent("select_account consent")}`;

    if (slot === "gmail_primary") setConnectingGmail(true);
    else setConnectingDrive(true);
    setOauthFeedback(null);

    const popup = window.open(authUrl, `steve_${slot}_oauth`, "width=540,height=660");
    const onMsg = async (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const isUnified = ev.data?.type === "steve:google-oauth-callback" && ev.data?.slot === slot;
      const isLegacyDrive = ev.data?.type === "steve:gdrive-oauth-token" && slot === "drive_5tb_vault";
      if (!isUnified && !isLegacyDrive) return;

      window.removeEventListener("message", onMsg);
      try {
        const res = await api.connectGoogleOAuthSlot({
          slot,
          accessToken: ev.data.accessToken || undefined,
          code: ev.data.code || undefined,
          clientId,
          clientSecret: clientSecret || undefined,
          redirectUri,
          scopes: scope,
        });
        if (res.success && res.account) {
          await refreshGoogleAccounts();
          setOauthFeedback(
            slot === "gmail_primary"
              ? `Account A (Gmail) connected as ${res.account.email} (AES-256-GCM encrypted).`
              : `Account B (5TB Drive Vault) connected as ${res.account.email} (AES-256-GCM encrypted).`
          );
        } else {
          setOauthFeedback(`OAuth failed: ${res.error || "Check Client ID / Redirect URI"}`);
        }
      } catch (err: any) {
        setOauthFeedback(`OAuth failed: ${err?.message || "error"}`);
      } finally {
        if (slot === "gmail_primary") setConnectingGmail(false);
        else setConnectingDrive(false);
        try {
          popup?.close();
        } catch {}
      }
    };
    window.addEventListener("message", onMsg);
  };

  const handleSaveManualGoogleToken = async (slot: "gmail_primary" | "drive_5tb_vault") => {
    const token = (slot === "gmail_primary" ? gmailAccessToken : driveAccessToken).trim();
    const clientId = (slot === "gmail_primary" ? gmailClientId : driveClientId).trim();
    const clientSecret = (slot === "gmail_primary" ? gmailClientSecret : driveClientSecret).trim();
    if (!token) return;
    if (slot === "gmail_primary") setConnectingGmail(true);
    else setConnectingDrive(true);
    setOauthFeedback(null);
    try {
      const res = await api.connectGoogleOAuthSlot({
        slot,
        accessToken: token,
        clientId: clientId || undefined,
        clientSecret: clientSecret || undefined,
      });
      if (res.success) {
        if (slot === "gmail_primary") setGmailAccessToken("");
        else setDriveAccessToken("");
        await refreshGoogleAccounts();
        setOauthFeedback(`Saved & encrypted ${slot === "gmail_primary" ? "Gmail (Account A)" : "5TB Drive Vault (Account B)"} token.`);
      } else {
        setOauthFeedback(res.error || "Failed to validate token");
      }
    } catch (err: any) {
      setOauthFeedback(`Save failed: ${err?.message || "error"}`);
    } finally {
      if (slot === "gmail_primary") setConnectingGmail(false);
      else setConnectingDrive(false);
    }
  };

  const handleDisconnectGoogleSlot = async (slot: "gmail_primary" | "drive_5tb_vault") => {
    try {
      await api.disconnectGoogleOAuthSlot(slot);
      await refreshGoogleAccounts();
      setOauthFeedback(
        slot === "gmail_primary"
          ? "Disconnected Google Account A (Gmail). Account B (5TB Drive) remained untouched."
          : "Disconnected Google Account B (5TB Drive Vault). Account A (Gmail) remained untouched."
      );
    } catch (err: any) {
      setOauthFeedback(`Disconnect failed: ${err?.message || "error"}`);
    }
  };

  const handleSaveVaultNote = async () => {
    if (!newNoteContent.trim()) return;
    setSavingNote(true);
    try {
      await api.saveVaultNote({
        title: newNoteTitle.trim() || "Encrypted Secret Note",
        content: newNoteContent.trim(),
        tags: "vault,aes-256-gcm",
      });
      setNewNoteTitle("");
      setNewNoteContent("");
      const refreshed = await api.getVaultNotes();
      if (Array.isArray(refreshed.notes)) setVaultNotes(refreshed.notes);
    } catch {}
    finally {
      setSavingNote(false);
    }
  };

  const handleDeleteVaultNote = async (id: string) => {
    try {
      await api.deleteVaultNote(id);
      setVaultNotes((prev) => prev.filter((n) => n.id !== id));
    } catch {}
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
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center space-x-2.5">
                  <div className="p-2 rounded-xl bg-purple-950/80 border border-purple-500/50 text-purple-300 shadow-glow-purple">
                    <Brain className="w-5 h-5 text-purple-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white font-mono flex items-center space-x-2">
                      <span>Brain Endpoint Manager</span>
                      <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
                        Live Auto-Sync
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400">
                      Real-time status, heartbeat telemetry &amp; override controls for Brain 1 + Brain 2.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleRefreshBrainTelemetry}
                  disabled={refreshingBrains}
                  className="px-3 py-1.5 rounded-xl bg-cyan-950/70 hover:bg-cyan-900/80 border border-cyan-500/40 text-cyan-200 font-mono text-[11px] font-semibold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  {refreshingBrains ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                  <span>{refreshingBrains ? "Checking..." : "Refresh Live Status"}</span>
                </button>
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
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center space-x-2">
                    <Brain className="w-4 h-4 text-purple-400" />
                    <span className="text-xs font-bold text-purple-200 uppercase tracking-wider font-mono">
                      Brain 1: Primary ({brainTelemetry?.primaryBrain?.model || "empero-ai/Qwythos-9B-v2"})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {brainTelemetry?.primaryBrain && (
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full border flex items-center gap-1.5 ${
                          brainTelemetry.primaryBrain.online
                            ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-300"
                            : "bg-rose-950/80 border-rose-500/50 text-rose-300"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            brainTelemetry.primaryBrain.online ? "bg-emerald-400" : "bg-rose-500"
                          }`}
                        />
                        <span>
                          {brainTelemetry.primaryBrain.online
                            ? `ONLINE • ${brainTelemetry.primaryBrain.latencyMs ?? 0}ms`
                            : "OFFLINE"}
                        </span>
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950/70 border border-purple-500/30 text-purple-300">
                      Colab T4 GPU · 16k Output
                    </span>
                  </div>
                </div>

                {brainTelemetry?.primaryBrain && (
                  <div className="text-[11px] font-mono px-2.5 py-2 rounded-lg bg-black/35 border border-white/10 text-slate-300 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {brainTelemetry.primaryBrain.online
                          ? `Model: ${brainTelemetry.primaryBrain.model || "empero-ai/Qwythos-9B-v2"}${
                              brainTelemetry.primaryBrain.gitCommit ? ` • commit ${brainTelemetry.primaryBrain.gitCommit}` : ""
                            }`
                          : formatBrain1Reason(brainTelemetry.primaryBrain.reason || brainTelemetry.primaryBrain.error)}
                      </span>
                      <span className="text-[10px] text-cyan-300">
                        Last heartbeat:{" "}
                        {brainTelemetry.primaryBrain.lastHeartbeat
                          ? new Date(brainTelemetry.primaryBrain.lastHeartbeat).toLocaleTimeString()
                          : "No heartbeat recorded"}
                      </span>
                    </div>
                    {!brainTelemetry.primaryBrain.online && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={handleTestBrain1}
                          disabled={testingBrain1 || !colabUrl.trim()}
                          className="px-2 py-1 rounded-md bg-purple-900/70 hover:bg-purple-800 border border-purple-500/40 text-purple-200 text-[10px] font-mono cursor-pointer disabled:opacity-50"
                        >
                          {testingBrain1 ? "Testing..." : "Test Now"}
                        </button>
                        <button
                          type="button"
                          onClick={handleRefreshBrainTelemetry}
                          disabled={refreshingBrains}
                          className="px-2 py-1 rounded-md bg-slate-800/80 hover:bg-slate-700 border border-white/15 text-slate-200 text-[10px] font-mono cursor-pointer disabled:opacity-50"
                        >
                          {refreshingBrains ? "Refreshing..." : "Refresh Live Status"}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Auto-synced from Google Colab 45s heartbeat (overrides stale env vars) or paste a manual Quick Tunnel URL:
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
                          : formatBrain1Reason(testResult1.error || "Connection timed out")}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Brain 2: Local Qwen2.5-Coder-7B */}
              <div className="glass-panel p-4 rounded-xl border border-emerald-500/40 space-y-3 bg-[#0d1424]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center space-x-2">
                    <Cpu className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-bold text-emerald-200 uppercase tracking-wider font-mono">
                      Brain 2: Local ({brainTelemetry?.secondaryBrain?.model || "Qwen2.5-Coder-7B"})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {brainTelemetry?.secondaryBrain && (
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full border flex items-center gap-1.5 ${
                          brainTelemetry.secondaryBrain.online
                            ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-300"
                            : "bg-rose-950/80 border-rose-500/50 text-rose-300"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            brainTelemetry.secondaryBrain.online ? "bg-emerald-400" : "bg-rose-500"
                          }`}
                        />
                        <span>
                          {brainTelemetry.secondaryBrain.online
                            ? `ONLINE • ${brainTelemetry.secondaryBrain.latencyMs ?? 0}ms`
                            : "OFFLINE"}
                        </span>
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/30 text-emerald-300">
                      Hardware Bridge (ADB/USB/WSL)
                    </span>
                  </div>
                </div>

                {brainTelemetry?.secondaryBrain && (() => {
                  const rtInfo = describeBrainRuntimeMode(brainTelemetry.secondaryBrain);
                  return (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-mono px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/10 text-slate-300 flex flex-wrap items-center justify-between gap-2">
                        <span className="flex flex-wrap items-center gap-2">
                          <span>
                            {brainTelemetry.secondaryBrain.online
                              ? `Model: ${brainTelemetry.secondaryBrain.model || "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M"}${
                                  brainTelemetry.secondaryBrain.gitCommit
                                    ? ` • commit ${brainTelemetry.secondaryBrain.gitCommit}`
                                    : ""
                                }`
                              : `Reason: ${
                                  brainTelemetry.secondaryBrain.reason ||
                                  brainTelemetry.secondaryBrain.error ||
                                  "Wake daemon offline"
                                }`}
                          </span>
                          {brainTelemetry.secondaryBrain.online && rtInfo.mode === "real_llm" && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/45 text-emerald-300 text-[10px]">
                              {rtInfo.badgeText}
                            </span>
                          )}
                        </span>
                        {brainTelemetry.secondaryBrain.lastHeartbeat ? (
                          <span className="text-[10px] text-cyan-300">
                            Heartbeat: {new Date(brainTelemetry.secondaryBrain.lastHeartbeat).toLocaleTimeString()}
                          </span>
                        ) : null}
                      </div>
                      {rtInfo.noticeText && (
                        <div className="text-[11px] font-mono px-2.5 py-2 rounded-lg bg-amber-950/60 border border-amber-500/45 text-amber-200 leading-relaxed">
                          {rtInfo.noticeText}
                        </div>
                      )}
                    </div>
                  );
                })()}

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Laptop daemon (<code>wake_gemma_brain2.py</code>) auto-registers on boot &amp; heartbeats every 45s:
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
                          ? `Connected — ${brainTelemetry?.secondaryBrain?.model || "Qwen2.5-Coder-7B"} (${testResult2.latencyMs ?? 0}ms)`
                          : `Unreachable: ${testResult2.error || "Verify E:\\Ollama + engine/app.py tunnel is running"}`}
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
                              When local engine is running, answers directly via Qwen2.5-Coder-7B (Ollama). Seamlessly uses Google Gemini when offline.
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
                        <span>{healthData?.model || "Qwen2.5-Coder-7B (Ollama)"}</span>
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
          {/* TAB 4: ☁️ Vault, Dual Google Accounts & Telegram       */}
          {/* ────────────────────────────────────────────────────── */}
          {activeTab === "vault" && (
            <div className="p-4 sm:p-5 space-y-5">
              {/* Security Status Banner */}
              <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex items-center space-x-2 text-emerald-300">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span className="font-bold">AES-256-GCM Zero-Trust Vault Active</span>
                </div>
                <span className="text-[10px] text-slate-300">
                  Isolated Account A (Gmail) &amp; Account B (5TB Drive) • Never returns raw secrets
                </span>
              </div>

              {oauthFeedback && (
                <div className="p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/40 text-cyan-200 text-xs font-mono flex items-center justify-between gap-2">
                  <span>{oauthFeedback}</span>
                  <button type="button" onClick={() => setOauthFeedback(null)} className="text-slate-400 hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* ── CARD A: Isolated Google Account A — Gmail ────── */}
              <div className="glass-panel p-4 rounded-xl border border-rose-500/35 space-y-3 bg-[#0d1424]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2.5">
                    <div className="p-2 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-300">
                      <Mail className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white font-mono flex flex-wrap items-center gap-2">
                        <span>Google Account A — Primary Gmail</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border ${
                            gmailAccount?.connected
                              ? "bg-emerald-950/80 border-emerald-500/40 text-emerald-300"
                              : "bg-slate-900 border-slate-700 text-slate-400"
                          }`}
                        >
                          {gmailAccount?.connected ? `✓ ${gmailAccount.email || "Connected"}` : "Not Connected"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Isolated slot <code>gmail_primary</code> — used strictly for reading, searching, drafting, and replying to emails.
                      </p>
                    </div>
                  </div>
                  {gmailAccount?.connected && (
                    <button
                      type="button"
                      onClick={() => handleDisconnectGoogleSlot("gmail_primary")}
                      className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-[11px] font-mono cursor-pointer"
                    >
                      Disconnect Account A
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                  <div>
                    <label className="text-slate-300 mb-1 block text-[11px]">Gmail OAuth Client ID</label>
                    <input
                      type="text"
                      value={gmailClientId}
                      onChange={(e) => setGmailClientId(e.target.value)}
                      placeholder="12345-gmail.apps.googleusercontent.com"
                      className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                    />
                  </div>
                  <div>
                    <label className="text-slate-300 mb-1 block text-[11px]">Client Secret (Optional Offline Refresh)</label>
                    <input
                      type="password"
                      value={gmailClientSecret}
                      onChange={(e) => setGmailClientSecret(e.target.value)}
                      placeholder="GOCSPX-... (enables auto-refresh)"
                      className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={connectingGmail || !gmailClientId.trim()}
                    onClick={() => launchGoogleSlotOAuth("gmail_primary")}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/20 border border-rose-500/40 hover:bg-rose-600/30 text-rose-200 text-xs font-mono font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {connectingGmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
                    <span>Connect Gmail Account (Account A)</span>
                  </button>

                  <label className="flex items-center space-x-2 text-[11px] font-mono text-slate-300 cursor-pointer ml-auto">
                    <input
                      type="checkbox"
                      checked={gmailRequireConfirm}
                      onChange={async (e) => {
                        const checked = e.target.checked;
                        setGmailRequireConfirm(checked);
                        await api.saveIntegrationSecrets({ gmailRequireConfirm: checked }).catch(() => {});
                      }}
                      className="w-4 h-4 rounded border-rose-500/40 cursor-pointer"
                    />
                    <span>Require confirmation before sending emails</span>
                  </label>
                </div>

                <div className="flex items-center gap-2 text-xs font-mono">
                  <input
                    type="password"
                    value={gmailAccessToken}
                    onChange={(e) => setGmailAccessToken(e.target.value)}
                    placeholder="Or paste Account A Gmail OAuth ya29... token"
                    className="glass-input flex-1 p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                  />
                  <button
                    type="button"
                    disabled={connectingGmail || !gmailAccessToken.trim()}
                    onClick={() => handleSaveManualGoogleToken("gmail_primary")}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 text-[11px] font-bold cursor-pointer disabled:opacity-40"
                  >
                    Save Token
                  </button>
                </div>
              </div>

              {/* ── CARD B: Isolated Google Account B — 5TB Drive Vault ── */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2.5">
                    <div className="p-2 rounded-xl bg-cyan-950/80 border border-cyan-500/50 text-cyan-300">
                      <Cloud className="w-5 h-5 text-cyan-400" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white font-mono flex flex-wrap items-center gap-2">
                        <span>Google Account B — 5TB Drive Vault</span>
                        <span
                          className={`text-[10px] font-sans px-2 py-0.5 rounded-full border ${
                            driveAccount?.connected || driveStatus?.linked
                              ? "bg-emerald-950/80 border-emerald-500/40 text-emerald-300"
                              : "bg-slate-900 border-slate-700 text-slate-400"
                          }`}
                        >
                          {driveAccount?.connected
                            ? `🟢 OAuth (${driveAccount.email || "Account B"})`
                            : driveStatus?.linked
                            ? "🟢 Apps Script 5.0 TB Active"
                            : "⚪ Not Linked"}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-400">
                        Isolated slot <code>drive_5tb_vault</code> — stores projects &amp; archives and purges D1 only after verified upload.
                      </p>
                    </div>
                  </div>
                  {driveAccount?.connected && (
                    <button
                      type="button"
                      onClick={() => handleDisconnectGoogleSlot("drive_5tb_vault")}
                      className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-[11px] font-mono cursor-pointer"
                    >
                      Disconnect Account B
                    </button>
                  )}
                </div>

                {/* Quick Stats + Live Quota Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#0d1424] border border-cyber-border space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 uppercase">
                      <span>5TB Vault Quota</span>
                      <span>{driveQuota?.connected ? `${driveQuota.percentUsed}%` : "Ready"}</span>
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-cyan-300 font-mono block">
                      {driveQuota?.connected
                        ? `${driveQuota.usageFormatted} / ${driveQuota.limitFormatted}`
                        : "5.0 TB Cloud"}
                    </span>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                        style={{ width: `${Math.min(100, Math.max(2, driveQuota?.percentUsed || 2))}%` }}
                      />
                    </div>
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

                {/* Isolated 5TB Drive OAuth Popup Controls */}
                <div className="glass-panel p-4 rounded-xl border border-emerald-500/35 space-y-2.5 bg-[#0d1424]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-300 font-mono">
                      Direct Google Drive API OAuth (Resumable Uploads + Quota)
                    </span>
                    {driveAccount?.hasRefreshToken && (
                      <span className="text-[10px] font-mono text-emerald-400">✓ Offline Refresh Active</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                    <input
                      type="text"
                      value={driveClientId}
                      onChange={(e) => setDriveClientId(e.target.value)}
                      placeholder="5TB Account Client ID (.apps.googleusercontent.com)"
                      className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                    />
                    <input
                      type="password"
                      value={driveClientSecret}
                      onChange={(e) => setDriveClientSecret(e.target.value)}
                      placeholder="Client Secret (optional for Refresh Token)"
                      className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={connectingDrive || !driveClientId.trim()}
                      onClick={() => launchGoogleSlotOAuth("drive_5tb_vault")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 hover:bg-emerald-600/30 text-emerald-300 text-xs font-mono font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {connectingDrive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
                      <span>Connect 5TB Google Drive Vault (Account B)</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <input
                      type="password"
                      value={driveAccessToken}
                      onChange={(e) => setDriveAccessToken(e.target.value)}
                      placeholder="Or paste Account B 5TB Drive OAuth ya29... token"
                      className="glass-input flex-1 p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                    />
                    <button
                      type="button"
                      disabled={connectingDrive || !driveAccessToken.trim()}
                      onClick={() => handleSaveManualGoogleToken("drive_5tb_vault")}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 text-[11px] font-bold cursor-pointer disabled:opacity-40"
                    >
                      Save Token
                    </button>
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

                {/* Apps Script Webhook Bridge (Legacy/Backup) */}
                <div className="glass-panel p-4 rounded-xl border border-cyan-500/40 space-y-3 bg-[#0d1424]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-cyan-200 uppercase tracking-wider font-mono">
                      Google Apps Script Web App Bridge
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      AES-256-GCM Encrypted URL
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="flex-1 flex items-center bg-[#060a14] border border-[#1e2d44] focus-within:border-cyan-500/70 rounded-xl px-3 py-2 shadow-inner">
                      <Cloud className="w-4 h-4 text-cyan-400 mr-2 shrink-0" />
                      <input
                        type="text"
                        value={driveWebhookUrl}
                        onChange={(e) => setDriveWebhookUrl(e.target.value)}
                        placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                        className="w-full bg-transparent text-base sm:text-xs text-cyan-200 placeholder-slate-600 outline-none font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleDriveTestAndSave}
                      disabled={driveSaving || !driveWebhookUrl.trim()}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 hover:brightness-110 text-white font-bold text-xs font-mono flex items-center justify-center space-x-1.5 transition-all shadow-glow-cyan cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {driveSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                      <span>{driveSaving ? "Testing..." : "Test & Link Vault"}</span>
                    </button>
                  </div>

                  {(driveStatus?.linked || Boolean(driveWebhookUrl.trim())) && (
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#1a273e]">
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

                {/* Apps Script Code Collapse */}
                <div className="glass-panel p-4 rounded-xl border border-cyber-border space-y-2 bg-[#0d1424]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300 font-mono">
                      Apps Script Backup Guide (5TB Account B)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowDriveTemplate(!showDriveTemplate)}
                      className="text-[11px] font-mono text-cyan-400 hover:underline cursor-pointer"
                    >
                      {showDriveTemplate ? "Hide Script Code" : "View Google Apps Script Code"}
                    </button>
                  </div>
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

              {/* ── GitHub, Cloudflare & Telegram AES-256-GCM Credentials ─── */}
              <div className="glass-panel p-4 rounded-xl border border-purple-500/40 space-y-3 bg-[#0d1424]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-purple-200 uppercase tracking-wider font-mono flex items-center space-x-1.5">
                    <KeyRound className="w-4 h-4 text-purple-400" />
                    <span>AES-256-GCM Deploy &amp; Bot Secrets</span>
                  </span>
                  <span className="text-[10px] font-mono text-emerald-300">
                    Encrypted in D1 • Masked Readback
                  </span>
                </div>

                <div className="space-y-2.5 text-xs font-mono">
                  <div>
                    <label className="flex items-center justify-between text-slate-300 mb-1 text-[11px]">
                      <span>GitHub Personal Access Token (PAT):</span>
                      <span className={secretStatus.hasGithubToken ? "text-emerald-400" : "text-slate-500"}>
                        {secretStatus.hasGithubToken ? `✓ Saved (${secretStatus.githubMasked || "••••"})` : "Not configured"}
                      </span>
                    </label>
                    <input
                      type="password"
                      value={githubPat}
                      onChange={(e) => setGithubPat(e.target.value)}
                      placeholder="ghp_... (repo + workflow scope)"
                      className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="flex items-center justify-between text-slate-300 mb-1 text-[11px]">
                        <span>Cloudflare API Token:</span>
                        <span className={secretStatus.hasCfToken ? "text-emerald-400" : "text-slate-500"}>
                          {secretStatus.hasCfToken ? `✓ (${secretStatus.cfTokenMasked || "••••"})` : "Not set"}
                        </span>
                      </label>
                      <input
                        type="password"
                        value={cfApiToken}
                        onChange={(e) => setCfApiToken(e.target.value)}
                        placeholder="Cloudflare Pages/Workers Token"
                        className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                      />
                    </div>
                    <div>
                      <label className="text-slate-300 mb-1 block text-[11px]">Cloudflare Account ID:</label>
                      <input
                        type="text"
                        value={cfAccountId}
                        onChange={(e) => setCfAccountId(e.target.value)}
                        placeholder="32-char Cloudflare Account ID"
                        className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="flex items-center justify-between text-slate-300 mb-1 text-[11px]">
                      <span>Telegram Bot Token (Encrypted Vault):</span>
                      <span className={secretStatus.hasTelegramToken ? "text-emerald-400" : "text-slate-500"}>
                        {secretStatus.hasTelegramToken ? `✓ Saved (${secretStatus.telegramMasked || "••••"})` : "Optional / Env"}
                      </span>
                    </label>
                    <input
                      type="password"
                      value={telegramBotToken}
                      onChange={(e) => setTelegramBotToken(e.target.value)}
                      placeholder="123456:ABC-DEF... (stored AES-256-GCM encrypted in D1)"
                      className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={savingSecrets}
                    onClick={async () => {
                      setSavingSecrets(true);
                      setSecretsSavedMsg(null);
                      try {
                        const sec = await api.saveIntegrationSecrets({
                          githubToken: githubPat.trim() || undefined,
                          cfApiToken: cfApiToken.trim() || undefined,
                          cfAccountId: cfAccountId.trim() || undefined,
                          telegramBotToken: telegramBotToken.trim() || undefined,
                          gmailRequireConfirm,
                        });
                        setSecretStatus({
                          hasGithubToken: sec.hasGithubToken,
                          githubMasked: sec.githubMasked,
                          hasCfToken: sec.hasCfToken,
                          cfTokenMasked: sec.cfTokenMasked,
                          hasTelegramToken: sec.hasTelegramToken,
                          telegramMasked: sec.telegramMasked,
                          hasDriveToken: sec.hasDriveToken,
                        });
                        setGithubPat("");
                        setCfApiToken("");
                        setTelegramBotToken("");
                        setSecretsSavedMsg("Credentials AES-256-GCM encrypted & stored in D1!");
                        setTimeout(() => setSecretsSavedMsg(null), 3500);
                      } catch (err: any) {
                        setSecretsSavedMsg(`Failed: ${err?.message || "error"}`);
                      } finally {
                        setSavingSecrets(false);
                      }
                    }}
                    className="w-full px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:brightness-110 text-white font-bold text-xs flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingSecrets ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>Encrypt &amp; Save Secrets to D1</span>
                  </button>

                  {secretsSavedMsg && (
                    <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[11px]">
                      {secretsSavedMsg}
                    </div>
                  )}
                </div>
              </div>

              {/* ── AES-256-GCM Encrypted Vault Notes ─────────────── */}
              <div className="glass-panel p-4 rounded-xl border border-white/10 space-y-3 bg-[#0d1424]">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="font-bold text-white flex items-center space-x-1.5">
                    <Lock className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Encrypted D1 Vault Notes ({vaultNotes.length})</span>
                  </span>
                </div>
                <div className="space-y-2 text-xs font-mono">
                  <input
                    type="text"
                    value={newNoteTitle}
                    onChange={(e) => setNewNoteTitle(e.target.value)}
                    placeholder="Note Title (e.g. Staging API Keys / Bug Bounty Scope)"
                    className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600"
                  />
                  <textarea
                    rows={2}
                    value={newNoteContent}
                    onChange={(e) => setNewNoteContent(e.target.value)}
                    placeholder="Sensitive note content (encrypted via AES-256-GCM before D1 insert)..."
                    className="glass-input w-full p-2 rounded-xl text-base sm:text-xs text-slate-200 placeholder-slate-600 resize-none"
                  />
                  <button
                    type="button"
                    disabled={savingNote || !newNoteContent.trim()}
                    onClick={handleSaveVaultNote}
                    className="px-3 py-1.5 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{savingNote ? "Encrypting..." : "Save Encrypted Note"}</span>
                  </button>
                </div>
                {vaultNotes.length > 0 && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {vaultNotes.map((n) => (
                      <div key={n.id} className="p-2 rounded-lg bg-[#070c18] border border-white/10 text-xs font-mono flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-cyan-300 truncate">{n.title}</div>
                          <div className="text-[11px] text-slate-300 whitespace-pre-wrap break-words">{n.content}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteVaultNote(n.id)}
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                          title="Delete Encrypted Note"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ── Divider ─────────────────────────────────────── */}
              <div className="flex items-center space-x-3">
                <div className="flex-1 border-t border-cyber-border" />
                <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Telegram Bot</span>
                <div className="flex-1 border-t border-cyber-border" />
              </div>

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
