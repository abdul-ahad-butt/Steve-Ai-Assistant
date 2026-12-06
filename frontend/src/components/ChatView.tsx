import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Send,
  Trash2,
  Download,
  Copy,
  Check,
  Zap,
  Camera,
  ChevronDown,
  ChevronUp,
  BrainCircuit,
  Sparkles,
  StopCircle,
  Terminal,
  Globe,
  ExternalLink,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Loader2,
  Phone,
  Volume2,
  VolumeX,
  Mic,
  Code2,
  Wrench,
} from "lucide-react";
import { api } from "../lib/api";
import { downloadZip } from "../lib/zip";
import type { ChatMessage, ToolActivityItem, EscalationConfig, ToolExecutionItem, AttachmentItem } from "../lib/api";
import { AttachmentButtons, AttachmentPreviewList } from "./AttachmentBar";
import { extractClipboardAttachments, extractDropAttachments } from "../lib/attachments";
import { ToolExecutionCard } from "./ToolExecutionCard";
import { SteveAvatar } from "./SteveAvatar";
import type { AvatarStatus, SteveEmotion } from "./SteveAvatar";
import { VoiceRoomModal } from "./VoiceRoomModal";
import { VisionFeed } from "./VisionFeed";
import { useVoice, VOICE_LANGUAGES } from "../hooks/useVoice";
import { useCamera } from "../hooks/useCamera";
import { ChatHistoryDrawer } from "./ChatHistoryDrawer";
import { DeploymentActionCard } from "./DeploymentActionCard";
import type { ChatSessionItem, SavedProjectItem } from "../lib/api";

interface ChatViewProps {
  systemPromptOverride: string;
  onUpdateSystemPrompt: (prompt: string) => void;
}

interface DisplayMessage extends ChatMessage {
  id: string;
  timestamp: string;
  latencyMs?: number;
  thought?: string;
  finalContent: string;
  emotion?: SteveEmotion;
  isStreaming?: boolean;
  toolActivities?: ToolActivityItem[];
  toolExecutions?: ToolExecutionItem[];
  critique?: {
    score: number;
    feedback: string;
    rubric: Record<string, number>;
  };
  recalledLessons?: any[];
  recalledMemories?: any[];
  domains?: string[];
  brainProvider?: string;
  modelsUsed?: string[];
  deliberations?: Array<{
    brain: string;
    model?: string;
    phase?: string;
    status?: string;
    summary: string;
  }>;
}

// Helper: Split raw content into <thought>, final response, and extracted [EMOTION: <state>]
function parseCoTContent(raw: string): {
  thought: string;
  final: string;
  isStillThinking: boolean;
  emotion?: SteveEmotion;
} {
  let detectedEmotion: SteveEmotion | undefined;
  const emotionMatch = raw.match(/\[EMOTION:\s*(\w+)\]/i);
  if (emotionMatch) {
    const candidate = emotionMatch[1].toLowerCase() as SteveEmotion;
    if (["happy", "focused", "empathetic", "excited", "vigilant", "calm"].includes(candidate)) {
      detectedEmotion = candidate;
    }
  }

  // Strip emotion tag from user-facing text
  const cleanRaw = raw.replace(/\[EMOTION:\s*\w+\]\s*/gi, "");

  const thoughtMatch = cleanRaw.match(/<thought>([\s\S]*?)<\/thought>/i);
  if (thoughtMatch) {
    const thought = thoughtMatch[1].trim();
    const final = cleanRaw.replace(/<thought>[\s\S]*?<\/thought>/i, "").trim();
    return { thought, final, isStillThinking: false, emotion: detectedEmotion };
  }

  // Check if open <thought> tag is currently streaming without closing tag yet
  const openTagMatch = cleanRaw.match(/<thought>([\s\S]*)$/i);
  if (openTagMatch) {
    return { thought: openTagMatch[1].trim(), final: "", isStillThinking: true, emotion: detectedEmotion };
  }

  return { thought: "", final: cleanRaw, isStillThinking: false, emotion: detectedEmotion };
}

function getMoodBadge(emotion: SteveEmotion = "happy"): {
  text: string;
  badgeClass: string;
  icon: string;
  label: string;
  color: string;
  emoji: string;
} {
  switch (emotion) {
    case "excited":
      return {
        text: "Mood: Energized & Inspired",
        label: "Energized & Inspired",
        badgeClass: "bg-emerald-950/70 border-emerald-500/40 text-emerald-300",
        color: "bg-emerald-950/70 border-emerald-500/40 text-emerald-300",
        icon: "🚀",
        emoji: "🚀",
      };
    case "happy":
      return {
        text: "Mood: Enthusiastic & Ready",
        label: "Enthusiastic & Ready",
        badgeClass: "bg-cyan-950/70 border-cyan-500/40 text-cyan-300",
        color: "bg-cyan-950/70 border-cyan-500/40 text-cyan-300",
        icon: "😊",
        emoji: "😊",
      };
    case "empathetic":
      return {
        text: "Mood: Supportive & Attentive",
        label: "Supportive & Attentive",
        badgeClass: "bg-teal-950/70 border-teal-500/40 text-teal-300",
        color: "bg-teal-950/70 border-teal-500/40 text-teal-300",
        icon: "🤝",
        emoji: "🤝",
      };
    case "calm":
      return {
        text: "Mood: Reassuring & Grounded",
        label: "Reassuring & Grounded",
        badgeClass: "bg-emerald-950/60 border-emerald-600/40 text-emerald-300",
        color: "bg-emerald-950/60 border-emerald-600/40 text-emerald-300",
        icon: "🌿",
        emoji: "🌿",
      };
    case "focused":
      return {
        text: "Mood: Deep Focus & Analytical",
        label: "Deep Focus & Analytical",
        badgeClass: "bg-indigo-950/70 border-indigo-500/40 text-indigo-300",
        color: "bg-indigo-950/70 border-indigo-500/40 text-indigo-300",
        icon: "🎯",
        emoji: "🎯",
      };
    case "vigilant":
      return {
        text: "Mood: Vigilant & Thorough",
        label: "Vigilant & Thorough",
        badgeClass: "bg-purple-950/70 border-purple-500/40 text-purple-300",
        color: "bg-purple-950/70 border-purple-500/40 text-purple-300",
        icon: "🛡️",
        emoji: "🛡️",
      };
    default:
      return {
        text: "Mood: Ready to Assist",
        label: "Ready to Assist",
        badgeClass: "bg-cyan-950/70 border-cyan-500/40 text-cyan-300",
        color: "bg-cyan-950/70 border-cyan-500/40 text-cyan-300",
        icon: "😊",
        emoji: "😊",
      };
  }
}

interface ExtractedSource {
  title: string;
  url: string;
  domain: string;
}

function extractSources(content: string, toolActivities?: ToolActivityItem[]): ExtractedSource[] {
  const sources: ExtractedSource[] = [];
  const seenUrls = new Set<string>();

  const getDomain = (urlStr: string) => {
    try {
      const parsed = new URL(urlStr);
      return parsed.hostname.replace(/^www\./, "");
    } catch {
      return "external";
    }
  };

  // 1. Markdown links: [Title](https://...)
  const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let match;
  while ((match = mdLinkRegex.exec(content)) !== null) {
    const title = match[1].trim();
    const url = match[2].trim();
    if (!seenUrls.has(url)) {
      seenUrls.add(url);
      sources.push({ title, url, domain: getDomain(url) });
    }
  }

  // 2. Raw URLs (e.g. from plain sources lists)
  const rawUrlRegex = /(https?:\/\/[^\s)\]<>"']+)/g;
  while ((match = rawUrlRegex.exec(content)) !== null) {
    const url = match[1].trim().replace(/[.,;:]+$/, "");
    if (!seenUrls.has(url)) {
      seenUrls.add(url);
      sources.push({ title: getDomain(url), url, domain: getDomain(url) });
    }
  }

  // 3. Tool activities (fetch_web_page, web_search)
  if (toolActivities) {
    for (const act of toolActivities) {
      if (act.args && typeof act.args === "object") {
        const potentialUrl = (act.args as any).url;
        if (typeof potentialUrl === "string" && potentialUrl.startsWith("http") && !seenUrls.has(potentialUrl)) {
          seenUrls.add(potentialUrl);
          sources.push({
            title: `Live Fetch: ${getDomain(potentialUrl)}`,
            url: potentialUrl,
            domain: getDomain(potentialUrl),
          });
        }
      }
    }
  }

  return sources;
}

function extractApprovalIds(content: string, toolActivities?: ToolActivityItem[]): string[] {
  const ids = new Set<string>();
  const match = content.match(/appr-\d+-[a-z0-9]+/gi);
  if (match) {
    match.forEach((id) => ids.add(id));
  }
  if (toolActivities) {
    for (const act of toolActivities) {
      if (act.result && typeof act.result === "object") {
        const approval = (act.result as any).approval;
        if (approval && approval.id) {
          ids.add(approval.id);
        }
      }
    }
  }
  return Array.from(ids);
}

export const ChatView: React.FC<ChatViewProps> = ({
  systemPromptOverride,
  onUpdateSystemPrompt: _onUpdateSystemPrompt,
}) => {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [, setBrain1Online] = useState(false);
  const [, setBrain2Online] = useState(false);

  const [currentEmotion, setCurrentEmotion] = useState<SteveEmotion>("happy");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [temperature] = useState(0.7);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [approvalStates, setApprovalStates] = useState<
    Record<
      string,
      {
        status: "pending" | "authorizing" | "rejecting" | "approved" | "rejected";
        result?: string;
        error?: string;
      }
    >
  >({});

  const [escalationConfig, setEscalationConfig] = useState<EscalationConfig>(() => ({
    allowEscalation: localStorage.getItem("steve_escalation_enabled") === "true",
    anthropicApiKey: localStorage.getItem("steve_anthropic_api_key") || "",
    openaiApiKey: localStorage.getItem("steve_openai_api_key") || "",
  }));

  const [isVoiceRoomOpen, setIsVoiceRoomOpen] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => {
    try {
      const urlSid = new URLSearchParams(window.location.search).get("session");
      if (urlSid) return urlSid;
    } catch {}
    return localStorage.getItem("steve_active_session_id") || "";
  });
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeProject, setActiveProject] = useState<SavedProjectItem | null>(null);

  // Sync active sessionId cleanly into localStorage and URL ?session=<id>
  useEffect(() => {
    if (!currentSessionId) return;
    localStorage.setItem("steve_active_session_id", currentSessionId);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("session") !== currentSessionId) {
        url.searchParams.set("session", currentSessionId);
        window.history.replaceState({}, "", url.toString());
      }
    } catch {}
  }, [currentSessionId]);

  // Listen for history drawer toggle event from top navbar
  useEffect(() => {
    const handleToggle = () => setIsDrawerOpen((prev) => !prev);
    window.addEventListener("steve:toggle-history-drawer", handleToggle);
    return () => window.removeEventListener("steve:toggle-history-drawer", handleToggle);
  }, []);

  const updateVoiceLangRef = useRef<(lang: any) => void>(() => {});

  // Auto-restore previous chat session and project from Cloudflare D1 on page reload
  useEffect(() => {
    let cancelled = false;
    const initSession = async () => {
      try {
        const urlSid = new URLSearchParams(window.location.search).get("session");
        const stored = urlSid || localStorage.getItem("steve_active_session_id") || "";
        const res = await api.getChatSessions().catch(() => ({ sessions: [] as ChatSessionItem[] }));
        const existing = res.sessions || [];

        let targetId = stored && existing.some((s) => s.id === stored)
          ? stored
          : existing[0]?.id || stored;

        if (!targetId) {
          targetId = `session_${Date.now()}`;
        }

        if (cancelled) return;
        setCurrentSessionId(targetId);
        localStorage.setItem("steve_active_session_id", targetId);

        const data = await api.getChatSession(targetId).catch(() => null);
        if (cancelled) return;

        if (data?.messages && data.messages.length > 0) {
          const formatted: DisplayMessage[] = data.messages.map((m: any) => ({
            id: m.id || `msg-${Date.now()}`,
            role: m.role,
            content: m.content,
            thought: m.thought_process,
            finalContent: m.content,
            latencyMs: m.latency_ms,
            brainProvider: m.brain_used,
            toolExecutions: m.toolExecutions || [],
            timestamp: new Date(m.created_at || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          }));
          setMessages(formatted);
        }
        if (data?.session?.preferred_language) {
          const pl = String(data.session.preferred_language).toLowerCase();
          const mappedUi =
            pl === "ur" ? "ur-PK" : pl === "roman_ur" ? "roman-urdu" : pl === "hi" ? "hi-IN" : pl === "en" ? "en-US" : pl;
          updateVoiceLangRef.current(mappedUi as any);
        }
        if (data?.activeProject) {
          setActiveProject(data.activeProject);
        }
      } catch {
        if (!cancelled) {
          setCurrentSessionId((prev) => prev || `session_${Date.now()}`);
        }
      }
    };
    initSession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-detect Dual Brains (Brain 1 Colab & Brain 2 Tunnel) strictly via Edge Worker
  useEffect(() => {
    const checkBrains = async () => {
      try {
        const status = await api.getLiveBrainStatus();
        setBrain1Online(Boolean(status?.primaryBrain?.online));
        setBrain2Online(Boolean(status?.secondaryBrain?.online));
      } catch {}
    };

    checkBrains();
    const interval = setInterval(checkBrains, 10000);
    window.addEventListener("steve:brain-endpoints-updated", checkBrains);
    window.addEventListener("steve:colab-url-changed", checkBrains);
    return () => {
      clearInterval(interval);
      window.removeEventListener("steve:brain-endpoints-updated", checkBrains);
      window.removeEventListener("steve:colab-url-changed", checkBrains);
    };
  }, []);

  const handleSelectSession = async (session: ChatSessionItem) => {
    setCurrentSessionId(session.id);
    localStorage.setItem("steve_active_session_id", session.id);
    try {
      const data = await api.getChatSession(session.id);
      if (data?.messages && data.messages.length > 0) {
        const formatted: DisplayMessage[] = data.messages.map((m: any) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          thought: m.thought_process,
          finalContent: m.content,
          latencyMs: m.latency_ms,
          brainProvider: m.brain_used,
          toolExecutions: m.toolExecutions || [],
          timestamp: new Date(m.created_at || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        }));
        setMessages(formatted);
      } else {
        setMessages([]);
      }
      if (data?.session?.preferred_language) {
        const pl = String(data.session.preferred_language).toLowerCase();
        const mappedUi =
          pl === "ur" ? "ur-PK" : pl === "roman_ur" ? "roman-urdu" : pl === "hi" ? "hi-IN" : pl === "en" ? "en-US" : pl;
        updateVoiceLang(mappedUi as any);
      }
      if (data?.activeProject) {
        setActiveProject(data.activeProject);
      } else {
        setActiveProject(null);
      }
    } catch {}
  };

  const handleNewChat = () => {
    const newId = `session_${Date.now()}`;
    setCurrentSessionId(newId);
    localStorage.setItem("steve_active_session_id", newId);
    setActiveProject(null);
    setMessages([]);
    api.createChatSession({ id: newId, title: "New Conversation" }).then(() => {
      window.dispatchEvent(new CustomEvent("steve:sessions-updated"));
    }).catch(() => {});
  };

  const handleVoiceMessageLogged = (userText: string, assistantReply: string) => {
    const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const userMsg: DisplayMessage = {
      id: `usr-voice-${Date.now()}`,
      role: "user",
      content: userText,
      finalContent: userText,
      timestamp,
    };
    const asstMsg: DisplayMessage = {
      id: `asst-voice-${Date.now() + 1}`,
      role: "assistant",
      content: assistantReply,
      finalContent: assistantReply,
      timestamp,
    };
    setMessages((prev) => [...prev, userMsg, asstMsg]);
  };

  const handleInlineApprove = async (approvalId: string) => {
    setApprovalStates((prev) => ({
      ...prev,
      [approvalId]: { status: "authorizing" },
    }));
    try {
      const res = await api.approveWorkspaceAction(approvalId);
      if (res.success) {
        setApprovalStates((prev) => ({
          ...prev,
          [approvalId]: {
            status: "approved",
            result: res.result ? (typeof res.result === "string" ? res.result : JSON.stringify(res.result, null, 2)) : "Action executed successfully.",
          },
        }));
      } else {
        setApprovalStates((prev) => ({
          ...prev,
          [approvalId]: {
            status: "pending",
            error: res.error || "Approval execution failed.",
          },
        }));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setApprovalStates((prev) => ({
        ...prev,
        [approvalId]: {
          status: "pending",
          error: msg || "Approval execution error.",
        },
      }));
    }
  };

  const handleInlineReject = async (approvalId: string) => {
    setApprovalStates((prev) => ({
      ...prev,
      [approvalId]: { status: "rejecting" },
    }));
    try {
      const res = await api.rejectWorkspaceAction(approvalId, "Rejected by operator via chat interface.");
      if (res.success) {
        setApprovalStates((prev) => ({
          ...prev,
          [approvalId]: {
            status: "rejected",
            result: "Request rejected.",
          },
        }));
      } else {
        setApprovalStates((prev) => ({
          ...prev,
          [approvalId]: {
            status: "pending",
            error: res.error || "Rejection failed.",
          },
        }));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setApprovalStates((prev) => ({
        ...prev,
        [approvalId]: {
          status: "pending",
          error: msg || "Rejection error.",
        },
      }));
    }
  };

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === "boolean") {
        localStorage.setItem("steve_web_access", String(custom.detail));
      }
    };
    const escHandler = (e: Event) => {
      const custom = e as CustomEvent<EscalationConfig>;
      if (custom.detail) {
        setEscalationConfig(custom.detail);
      }
    };
    window.addEventListener("steve:web-access-changed", handler);
    window.addEventListener("steve:escalation-changed", escHandler);
    return () => {
      window.removeEventListener("steve:web-access-changed", handler);
      window.removeEventListener("steve:escalation-changed", escHandler);
    };
  }, []);

  const abortControllerRef = useRef<AbortController | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Hook integrations: Voice & Camera with VAD Auto-Submit
  const handleSendRef = useRef<(textToSend?: string) => void>(() => {});

  const {
    isListening,
    isSpeaking,
    vadState,
    audioLevel: voiceAudioLevel,
    autoRead,
    voiceLang,
    updateVoiceLang,
    toggleListening,
    speak: _speak,
    stopSpeaking,
    toggleAutoRead,
  } = useVoice(
    (incomingTranscript) => {
      setInput(incomingTranscript);
    },
    (finalTranscript) => {
      // Automatic 1,100ms VAD silence submission
      if (finalTranscript.trim()) {
        handleSendRef.current(finalTranscript.trim());
      }
    }
  );

  useEffect(() => {
    updateVoiceLangRef.current = updateVoiceLang;
  }, [updateVoiceLang]);

  const {
    isActive: isCameraActive,
    videoRef,
    error: cameraError,
    lastSnapshot,
    toggleCamera,
    captureSnapshot,
    clearSnapshot,
  } = useCamera();

  // Determine Steve's active humanoid avatar state
  const avatarStatus: AvatarStatus = useMemo(() => {
    if (isListening) return "listening";
    if (loading) return "thinking";
    if (isSpeaking) return "speaking";
    return "idle";
  }, [isListening, loading, isSpeaking]);

  useEffect(() => {
    if (messages.length === 0 && !loading) {
      if (messagesScrollRef.current) {
        messagesScrollRef.current.scrollTop = 0;
      }
      return;
    }
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Keep textarea height synchronized and auto-expand without clipping
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.max(42, Math.min(textareaRef.current.scrollHeight, 160))}px`;
    }
  }, [input]);

  const toggleThoughtAccordion = (id: string) => {
    setExpandedThoughts((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
  };

  const handleSend = async (textToSend?: string) => {
    const prompt = (textToSend || input).trim();
    if ((!prompt && !lastSnapshot && attachments.length === 0) || loading) return;

    stopSpeaking();

    const activeSessionId = currentSessionId || `session_${Date.now()}`;
    if (!currentSessionId) {
      setCurrentSessionId(activeSessionId);
      localStorage.setItem("steve_active_session_id", activeSessionId);
    }

    const currentAtts = [...attachments];
    const imageUrls: string[] = [];
    if (lastSnapshot) imageUrls.push(lastSnapshot);
    for (const a of currentAtts) {
      if (a.dataUrl) imageUrls.push(a.dataUrl);
      if (a.frames) imageUrls.push(...a.frames);
    }

    const attachmentNotice =
      currentAtts.length > 0
        ? `\n[Attachments: ${currentAtts.map((a) => a.relativePath || a.name).join(", ")}]`
        : "";

    const userMessageId = `msg-${Date.now()}-user`;
    const asstMessageId = `msg-${Date.now()}-asst`;

    const userMsg: DisplayMessage = {
      id: userMessageId,
      role: "user",
      content: (prompt || "Inspect attached files / media.") + attachmentNotice,
      finalContent: (prompt || "Inspect attached files / media.") + attachmentNotice,
      image: imageUrls[0],
      images: imageUrls,
      attachments: currentAtts,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const imageToSend = imageUrls[0];
    clearSnapshot();
    setAttachments([]);
    setInput("");

    // Prepare assistant placeholder for SSE streaming
    const asstPlaceholder: DisplayMessage = {
      id: asstMessageId,
      role: "assistant",
      content: "",
      finalContent: "",
      thought: "",
      isStreaming: true,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const newHistory = [...messages, userMsg];
    setMessages([...newHistory, asstPlaceholder]);
    setLoading(true);

    setExpandedThoughts((prev) => ({ ...prev, [asstMessageId]: true }));

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      const apiMessages: ChatMessage[] = newHistory.map((m, idx) => ({
        role: m.role,
        content: m.content,
        image: m.image,
        images: idx === newHistory.length - 1 ? imageUrls : m.images,
        attachments: idx === newHistory.length - 1 ? currentAtts : m.attachments,
      }));

      let accumulated = "";

      const { latencyMs, fullText } = await api.streamChatMessage(
        apiMessages,
        (delta) => {
          accumulated += delta;
          const { thought, final, emotion } = parseCoTContent(accumulated);

          if (emotion) {
            setCurrentEmotion(emotion);
          }

          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === asstMessageId
                ? {
                    ...msg,
                    content: accumulated,
                    thought: thought || msg.thought,
                    finalContent: final,
                    emotion: emotion || msg.emotion || currentEmotion,
                  }
                : msg
            )
          );
        },
        {
          sessionId: activeSessionId,
          systemOverride: systemPromptOverride,
          temperature,
          image: imageToSend,
          images: imageUrls,
          attachments: currentAtts,
          signal: abortController.signal,
          escalationConfig,
          language: voiceLang || (typeof window !== "undefined" ? (localStorage.getItem("steve_voice_lang") || "auto") : "auto"),
          onEvent: (event) => {
            if (event.type === "language_changed") {
              const langCode = String((event as any).language || "auto").toLowerCase();
              const uiMapped =
                langCode === "ur"
                  ? "ur-PK"
                  : langCode === "roman_ur" || langCode === "code_switch"
                  ? "roman-urdu"
                  : langCode === "hi"
                  ? "hi-IN"
                  : langCode === "en"
                  ? "en-US"
                  : langCode === "roman_pa"
                  ? "punjabi"
                  : langCode === "es"
                  ? "es-ES"
                  : langCode === "fr"
                  ? "fr-FR"
                  : langCode === "ar"
                  ? "ar-SA"
                  : "auto";
              updateVoiceLang(uiMapped as any);
            } else if (event.type === "recalled_context" || event.type === "brain_status") {
              const prov = (event as any).brainProvider || (event as any).provider;
              if (prov) {
                setMessages((prev) =>
                  prev.map((msg) =>
                    msg.id === asstMessageId
                      ? {
                          ...msg,
                          brainProvider: prov,
                        }
                      : msg
                  )
                );
              }
            } else if (event.type === "deliberation") {
              setMessages((prev) =>
                prev.map((msg) => {
                  if (msg.id !== asstMessageId) return msg;
                  const existing = [...(msg.deliberations || [])];
                  const nextItem = {
                    brain: event.brain,
                    model: event.model,
                    phase: event.phase,
                    status: event.status,
                    summary: event.summary || "",
                  };
                  const idx = existing.findIndex((d) => d.brain === event.brain && d.phase === event.phase);
                  if (idx >= 0) existing[idx] = nextItem;
                  else existing.push(nextItem);
                  return { ...msg, deliberations: existing };
                })
              );
            } else if (event.type === "thought") {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === asstMessageId
                    ? { ...msg, thought: event.content }
                    : msg
                )
              );
            } else if (event.type === "critique") {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === asstMessageId
                    ? {
                        ...msg,
                        critique: {
                          score: event.score,
                          feedback: event.feedback,
                          rubric: event.rubric,
                        },
                      }
                    : msg
                )
              );
            } else if (event.type === "tool_call") {
              const newAct: ToolActivityItem = {
                id: `act-${Date.now()}-${event.tool}`,
                tool: event.tool,
                args: event.args,
                status: "calling",
                timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
                step: event.step,
              };
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === asstMessageId
                    ? {
                        ...msg,
                        toolActivities: [...(msg.toolActivities || []), newAct],
                      }
                    : msg
                )
              );
            } else if (event.type === "tool_result") {
              const resObj = (event.result || {}) as any;
              if (event.tool.startsWith("browser_") && resObj && typeof resObj === "object") {
                window.dispatchEvent(new CustomEvent("steve:browser-updated", { detail: resObj }));
              }
              if (event.tool === "send_to_app_builder" && resObj?.files) {
                const projName = resObj.projectName || resObj.folderName || resObj.title || "steve-app";
                const projId = resObj.projectId;
                setActiveProject({
                  id: projId,
                  name: projName,
                  slug: projName,
                  framework: "pwa",
                  files: resObj.files,
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                });

                // Dispatch project files AND auto-switch UI into live App Builder tab
                window.dispatchEvent(
                  new CustomEvent("steve:load-app-builder-project", {
                    detail: {
                      files: resObj.files,
                      name: projName,
                      projectId: projId,
                      framework: "pwa",
                    },
                  })
                );
                setTimeout(() => {
                  window.dispatchEvent(new CustomEvent("steve:open-app-builder"));
                }, 120);
              }

              const newExecItem: ToolExecutionItem = {
                callId: `exec-${Date.now()}-${event.tool}`,
                tool: event.tool,
                args: {},
                status: event.success !== false ? "success" : "error",
                output: resObj,
                formattedSummary:
                  (event as any).formattedSummary ||
                  `Tool ${event.tool} completed.`,
                latencyMs: 0,
                executedAt: new Date().toISOString(),
              };

              setMessages((prev) =>
                prev.map((msg) => {
                  if (msg.id !== asstMessageId) return msg;
                  const currentActs = msg.toolActivities || [];
                  const updatedActs = currentActs.map((act) =>
                    act.tool === event.tool && act.status === "calling"
                      ? {
                          ...act,
                          result: event.result,
                          status: event.success !== false ? ("completed" as const) : ("error" as const),
                        }
                      : act
                  );
                  return {
                    ...msg,
                    toolActivities: updatedActs,
                    toolExecutions: [...(msg.toolExecutions || []), newExecItem],
                  };
                })
              );
            } else if (event.type === "error") {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === asstMessageId
                    ? {
                        ...msg,
                        finalContent: msg.finalContent
                          ? `${msg.finalContent}\n\n⚠️ ${event.message}`
                          : `### 🔌 Active Brains Offline\n\n${event.message}`,
                      }
                    : msg
                )
              );
            }
          },
        }
      );

      let fullContent = (fullText || accumulated).trim();
      if (!fullContent) {
        fullContent = "I received your transmission, but my reasoning stream was momentarily interrupted. Please repeat your query.";
      }

      const finalParsed = parseCoTContent(fullContent);
      const emotionToUse = finalParsed.emotion || currentEmotion;
      if (finalParsed.emotion) {
        setCurrentEmotion(finalParsed.emotion);
      }

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === asstMessageId
            ? {
                ...msg,
                content: fullContent,
                thought: finalParsed.thought || msg.thought,
                finalContent: finalParsed.final || fullContent,
                emotion: emotionToUse,
                latencyMs,
                isStreaming: false,
              }
            : msg
        )
      );

      // Notify history drawer of new turns
      window.dispatchEvent(new CustomEvent("steve:sessions-updated"));
    } catch (err: unknown) {
      if ((err as Error)?.name === "AbortError") {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === asstMessageId ? { ...msg, isStreaming: false } : msg
          )
        );
      } else {
        const errMsg = err instanceof Error ? err.message : "Stream error occurred.";
        const lowerErr = errMsg.toLowerCase();
        const isBrainsOffline = lowerErr.includes("brain 1") || lowerErr.includes("brain 2") || lowerErr.includes("offline");
        const isNetworkError =
          !isBrainsOffline &&
          (lowerErr.includes("network") ||
            lowerErr.includes("failed to fetch") ||
            lowerErr.includes("load failed") ||
            lowerErr.includes("unreachable") ||
            lowerErr.includes("cannot reach"));

        const diagnosticText = isBrainsOffline
          ? `### 🔌 Active Brains Offline\n\n${errMsg}\n\nTurn on your laptop (**Brain 2: Qwen2.5-Coder-7B / Ollama**) or Colab (**Brain 1: Qwythos-9B-v2**) to run live inference.`
          : isNetworkError
          ? "Neural link connection failed. Please check your network or refresh the session."
          : `### ❌ Request Error\n\n${errMsg}`;

        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === asstMessageId
              ? {
                  ...msg,
                  content: diagnosticText,
                  finalContent: diagnosticText,
                  isStreaming: false,
                }
              : msg
          )
        );
      }
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  };

  useEffect(() => {
    handleSendRef.current = handleSend;
  });

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClearHistory = () => {
    if (window.confirm("Start a fresh conversation? (Your saved sessions remain accessible in History)")) {
      stopSpeaking();
      handleNewChat();
    }
  };

  const handleExportChat = () => {
    const markdown = messages
      .map(
        (m) =>
          `### ${m.role === "assistant" ? "Steve" : "User"} (${m.timestamp})\n\n${
            m.thought ? `> **Thought Process:**\n> ${m.thought.replace(/\n/g, "\n> ")}\n\n` : ""
          }${m.finalContent}\n`
      )
      .join("\n---\n\n");

    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `steve_session_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Render markdown content
  const renderMessageContent = (content: string, msgId: string) => {
    // Strip <quick_options>, <tool_call>, and <tool_result> XML tags — UI cards handle tool state
    const cleanedContent = content
      .replace(/<quick_options>[\s\S]*?<\/quick_options>/gi, "")
      .replace(/<tool_result[\s\S]*?<\/tool_result>/gi, "")
      .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
      .replace(/<tool_call>[\s\S]*$/gi, "\n\n*Executing autonomous workspace action...*")
      .trim();
    const parts = cleanedContent.split(/(```[\s\S]*?```)/g);

    return parts.map((part, index) => {
      if (part.startsWith("```") && part.endsWith("```")) {
        const lines = part.slice(3, -3).trim().split("\n");
        const language = lines[0].match(/^[a-z0-9_-]+$/i) ? lines[0] : "text";
        const code = language === lines[0] ? lines.slice(1).join("\n") : lines.join("\n");
        const blockId = `${msgId}-code-${index}`;

        return (
          <div
            key={index}
            className="my-3 rounded-xl overflow-hidden border border-cyber-border bg-cyber-950 font-mono text-xs"
          >
            <div className="bg-cyber-900 px-4 py-2 flex items-center justify-between border-b border-cyber-border/80 text-slate-400">
              <span className="text-[11px] uppercase tracking-wider text-cyan-400 font-semibold">{language}</span>
              <button
                type="button"
                onClick={() => copyToClipboard(code, blockId)}
                className="flex items-center space-x-1.5 hover:text-white transition-colors cursor-pointer text-slate-400"
              >
                {copiedId === blockId ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 overflow-x-auto text-slate-200 leading-relaxed">
              <code>{code}</code>
            </pre>
          </div>
        );
      }

      const lines = part.split("\n");
      return (
        <div key={index} className="space-y-1.5 leading-relaxed text-sm">
          {lines.map((line, lIdx) => {
            if (line.startsWith("### ")) {
              return (
                <h3 key={lIdx} className="text-base font-semibold text-cyan-300 mt-2.5 mb-1">
                  {line.replace("### ", "")}
                </h3>
              );
            }
            if (line.startsWith("## ")) {
              return (
                <h2 key={lIdx} className="text-lg font-bold text-white mt-3 mb-1.5">
                  {line.replace("## ", "")}
                </h2>
              );
            }
            if (line.startsWith("- ") || line.startsWith("* ") || line.startsWith("• ")) {
              return (
                <div key={lIdx} className="flex items-start space-x-2 pl-2">
                  <span className="text-cyan-400 mt-1">•</span>
                  <span>{formatInlineMarkdown(line.slice(2))}</span>
                </div>
              );
            }
            if (/^\d+\.\s/.test(line)) {
              return (
                <div key={lIdx} className="flex items-start space-x-2 pl-2">
                  <span className="text-emerald-400 font-mono text-xs mt-0.5">{line.match(/^\d+\./)?.[0]}</span>
                  <span>{formatInlineMarkdown(line.replace(/^\d+\.\s/, ""))}</span>
                </div>
              );
            }
            if (!line.trim()) {
              return <div key={lIdx} className="h-1.5" />;
            }
            return <p key={lIdx}>{formatInlineMarkdown(line)}</p>;
          })}
        </div>
      );
    });
  };

  const formatInlineMarkdown = (text: string) => {
    const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g);
    return tokens.map((t, idx) => {
      if (t.startsWith("`") && t.endsWith("`")) {
        return (
          <code key={idx} className="bg-cyber-900 border border-cyber-border text-cyan-300 px-1.5 py-0.5 rounded text-xs font-mono">
            {t.slice(1, -1)}
          </code>
        );
      }
      if (t.startsWith("**") && t.endsWith("**")) {
        return (
          <strong key={idx} className="font-semibold text-white">
            {t.slice(2, -2)}
          </strong>
        );
      }
      const linkMatch = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        return (
          <a
            key={idx}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2 transition-colors font-medium"
          >
            {linkMatch[1]}
          </a>
        );
      }
      return t;
    });
  };

  const promptChips = [
    "Debug React / Full Stack Issue",
    "Write Advanced Excel Financial Formula",
    "SaaS Unit Economics & Pitch Strategy",
    "Linux Process & Port Locking Triage",
    "Review Zero-Trust Architecture",
    "Show Steve Camera Feed",
  ];

  return (
    <div className="flex flex-row h-full w-full overflow-hidden bg-cyber-950 relative">
      {/* Collapsible Session & Project History Drawer */}
      <ChatHistoryDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        currentSessionId={currentSessionId}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
      />

      <div className="flex flex-col flex-1 h-full min-w-0 overflow-hidden relative">
        {/* Clean Executive Minimal Action Strip (Only visible during active conversation) */}
        {messages.length > 0 && (
          <div className="px-3 sm:px-6 py-1.5 border-b border-cyber-border/40 bg-cyber-950/80 backdrop-blur-md flex-shrink-0 flex items-center justify-between">
            <div className="flex items-center space-x-2 text-xs font-mono text-slate-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-slate-300 font-medium text-xs">Steve Core</span>
              <span className="text-slate-600 hidden sm:inline">•</span>
              <span className="text-slate-500 text-[11px] hidden sm:inline">{messages.length} messages</span>
            </div>
            <div className="flex items-center space-x-1.5">
              {loading && (
                <button
                  type="button"
                  onClick={handleStopGeneration}
                  className="px-2 py-0.5 rounded-lg bg-rose-950/80 border border-rose-500/50 text-rose-300 hover:text-white text-xs font-mono flex items-center space-x-1 transition-colors cursor-pointer animate-pulse"
                >
                  <StopCircle className="w-3.5 h-3.5 text-rose-400" />
                  <span>Halt</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleAutoRead}
                className={`p-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer ${
                  autoRead
                    ? "bg-cyan-500/10 border-cyan-500/50 text-cyan-300"
                    : "bg-cyber-900 border-cyber-border text-slate-400 hover:text-white"
                }`}
                title={autoRead ? "Mute Voice Auto-Read" : "Enable Voice Auto-Read"}
              >
                {autoRead ? <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
              </button>
              <button
                type="button"
                onClick={handleExportChat}
                className="p-1.5 rounded-lg bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white transition-colors cursor-pointer"
                title="Export Session as Markdown"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleClearHistory}
                className="p-1.5 rounded-lg bg-cyber-900 border border-cyber-border text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                title="Clear Chat History"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* Outer ChatView Canvas Container */}
      <div className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 md:px-8 flex flex-col justify-between min-h-0">
        {/* Messages Scroll Area */}
        <div ref={messagesScrollRef} className="flex-1 w-full overflow-y-auto space-y-5 py-3 sm:py-5 pr-1 scanlines">
          {/* Active Project Card if associated with this session */}
          {activeProject && (
            <div className="mb-4">
              <DeploymentActionCard
                projectId={activeProject.id}
                projectName={activeProject.name}
                files={activeProject.files || {}}
                onFilesUpdated={(newFiles) => setActiveProject({ ...activeProject, files: newFiles })}
                onDownloadZip={() => downloadZip(activeProject.files || {}, `${activeProject.name}.zip`)}
              />
            </div>
          )}

          {/* Empty State 3D Humanoid Avatar Hero — Anchored cleanly from top so Steve's head never clips */}
          {messages.length === 0 && !loading && (
            <div className="w-full max-w-2xl mx-auto flex flex-col items-center justify-start pt-2 sm:pt-4 pb-3 px-2 sm:px-4 select-none animate-fade-in text-center shrink-0">
              {/* Interactive 3D Neural Canvas Avatar */}
              <div className="mb-2.5 relative flex flex-col items-center shrink-0">
                <SteveAvatar
                  status={avatarStatus}
                  size="md"
                  emotion={currentEmotion}
                  showMoodPill={false}
                  audioLevel={voiceAudioLevel}
                />
              </div>

              {/* 4 Upgraded Executive Quick Action Cards with Lucide Icons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full mt-1">
                {[
                  {
                    label: "Build Full-Stack App / Website",
                    desc: "Autonomous architecture, schema, frontend & edge deploy",
                    icon: Code2,
                    iconColor: "text-cyan-400",
                    borderColor: "hover:border-cyan-500/50",
                    prompt: "Build a full-stack web application with React and Cloudflare Worker: ",
                  },
                  {
                    label: "Cybersecurity & AppSec Audit",
                    desc: "OWASP Top 10, auth bypass, secret leaks & vulnerability triage",
                    icon: ShieldAlert,
                    iconColor: "text-emerald-400",
                    borderColor: "hover:border-emerald-500/50",
                    prompt: "Perform a zero-trust cybersecurity and appsec audit on: ",
                  },
                  {
                    label: "Create & Run Custom Tool",
                    desc: "Scaffold HTTP webhooks, APIs & dual-brain autonomous tools",
                    icon: Wrench,
                    iconColor: "text-amber-400",
                    borderColor: "hover:border-amber-500/50",
                    prompt: "Help me create and register a custom tool to: ",
                  },
                  {
                    label: "Debug & Refactor Anything",
                    desc: "Deep code analysis, runtime errors, race conditions & edge cases",
                    icon: Terminal,
                    iconColor: "text-purple-400",
                    borderColor: "hover:border-purple-500/50",
                    prompt: "Debug and refactor this code or runtime error: ",
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.label}
                      type="button"
                      onClick={() => setInput(card.prompt)}
                      className={`flex items-start space-x-3 p-3 rounded-xl bg-[#0b1320]/80 border border-[#1e2d42] ${card.borderColor} hover:bg-[#121d30] transition-all text-left cursor-pointer group shadow-sm`}
                    >
                      <div className="p-2 rounded-lg bg-[#060913] border border-white/10 shrink-0 group-hover:scale-105 transition-transform">
                        <Icon className={`w-4 h-4 ${card.iconColor}`} />
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-xs text-slate-200 group-hover:text-cyan-300 transition-colors truncate">
                          {card.label}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {card.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {messages.map((msg) => {
          const isSteve = msg.role === "assistant";
          const isThoughtExpanded = expandedThoughts[msg.id] ?? false;
          const sources = isSteve ? extractSources(msg.finalContent || msg.content, msg.toolActivities) : [];
          const approvalIds = isSteve ? extractApprovalIds(msg.finalContent || msg.content, msg.toolActivities) : [];

          return (
            <div
              key={msg.id}
              className={`w-full flex items-start gap-4 ${
                isSteve ? "justify-start" : "justify-end flex-row-reverse"
              }`}
            >
              {/* Avatar Icon */}
              <div className="flex-shrink-0 mt-1">
                {isSteve ? (
                  <SteveAvatar
                    status={msg.isStreaming ? "thinking" : avatarStatus}
                    size="sm"
                    emotion={msg.emotion || currentEmotion}
                  />
                ) : (
                  <div className="w-9 h-9 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 flex items-center justify-center font-mono text-xs">
                    YOU
                  </div>
                )}
              </div>

              {/* Message Bubble Container */}
              <div
                className={`rounded-2xl p-4 sm:p-5 border transition-all ${
                  isSteve
                    ? "glass-panel text-slate-100 w-full max-w-5xl mr-auto"
                    : "bg-cyber-800/90 border-emerald-500/30 text-white max-w-2xl ml-auto"
                }`}
              >
                {/* Message Header */}
                <div className="flex items-center justify-between mb-2 text-xs font-mono text-slate-400 border-b border-cyber-border/40 pb-1.5">
                  <div className="flex items-center space-x-2">
                    <span className="font-semibold text-slate-300">
                      {isSteve ? "Steve" : "You (Admin)"}
                    </span>
                    {isSteve && (
                      <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${getMoodBadge(msg.emotion || currentEmotion).color}`}>
                        {getMoodBadge(msg.emotion || currentEmotion).emoji} {getMoodBadge(msg.emotion || currentEmotion).label}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center space-x-2">
                    {isSteve && msg.latencyMs !== undefined && (
                      <span className="inline-flex items-center space-x-1 text-[11px] text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-500/20">
                        <Zap className="w-3 h-3 text-emerald-400" />
                        <span>{msg.latencyMs}ms</span>
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500">{msg.timestamp}</span>
                  </div>
                </div>

                {/* User Attachment Image Preview */}
                {msg.image && (
                  <div className="mb-3 rounded-xl overflow-hidden border border-cyber-border max-w-xs">
                    <img src={msg.image} alt="Vision Attachment" className="w-full object-cover" />
                  </div>
                )}

                {/* Dual-Brain Inter-Brain Deliberation Strip (Brain 1 <-> Brain 2 Collaboration) */}
                {isSteve && msg.deliberations && msg.deliberations.length > 0 && (
                  <div className="mb-3 rounded-xl border border-cyan-500/30 bg-[#071020]/90 overflow-hidden font-mono text-[11px]">
                    <div className="px-3 py-1.5 bg-cyan-950/40 border-b border-cyan-500/20 flex items-center justify-between text-cyan-300 font-bold">
                      <span>Dual-Brain Deliberation (Qwythos-9B-v2 ↔ Qwen2.5-Coder-7B)</span>
                      <span className="text-[10px] text-emerald-300">2-Stage Consensus</span>
                    </div>
                    <div className="p-2.5 space-y-2">
                      {msg.deliberations.map((d, dIdx) => (
                        <div key={`${d.brain}-${d.phase}-${dIdx}`} className="p-2 rounded-lg bg-black/35 border border-white/10">
                          <div className="flex items-center justify-between text-[10px] mb-1">
                            <span className={d.brain === "brain1" ? "text-purple-300 font-bold" : "text-emerald-300 font-bold"}>
                              {d.brain === "brain1" ? `Brain 1 Architect (${d.model || "Qwythos-9B-v2"})` : `Brain 2 Executor (${d.model || "Qwen2.5-Coder-7B"})`}
                            </span>
                            <span className="text-slate-400 uppercase">{d.status || "done"}</span>
                          </div>
                          <p className="text-slate-300 whitespace-pre-wrap leading-relaxed">{d.summary}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Chain-of-Thought (CoT) Accordion for Assistant Messages */}
                {isSteve && msg.thought && (
                  <div className="mb-3.5 rounded-xl border border-purple-500/30 bg-purple-950/20 overflow-hidden font-mono text-xs">
                    <button
                      type="button"
                      onClick={() => toggleThoughtAccordion(msg.id)}
                      className="w-full px-3.5 py-2 flex items-center justify-between bg-purple-950/40 hover:bg-purple-950/60 transition-colors text-purple-300 cursor-pointer"
                    >
                      <div className="flex items-center space-x-2">
                        <BrainCircuit className={`w-3.5 h-3.5 ${msg.isStreaming ? "animate-spin text-purple-400" : "text-purple-400"}`} />
                        <span className="font-semibold tracking-wide">
                          {msg.isStreaming ? "Steve is Reasoning..." : "Steve's Thought Process"}
                        </span>
                      </div>
                      {isThoughtExpanded ? (
                        <ChevronUp className="w-4 h-4 text-purple-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-purple-400" />
                      )}
                    </button>

                    {isThoughtExpanded && (
                      <div className="p-3.5 text-purple-200/90 leading-relaxed border-t border-purple-500/20 bg-cyber-950/60 whitespace-pre-wrap">
                        {msg.thought}
                      </div>
                    )}
                  </div>
                )}



                {/* Live Autonomous Tool Executions (Skills & Tools Hub) */}
                {isSteve && msg.toolExecutions && msg.toolExecutions.length > 0 && (
                  <div className="space-y-2 mb-3.5">
                    {msg.toolExecutions.map((exec, idx) => (
                      <ToolExecutionCard
                        key={exec.callId || exec.id || `${exec.tool}-${idx}`}
                        execution={exec}
                        onOpenAppBuilder={() => {
                          window.dispatchEvent(new CustomEvent("steve:open-app-builder"));
                        }}
                      />
                    ))}
                  </div>
                )}

                {/* Compact Tool Activity Timeline */}
                {isSteve && msg.toolActivities && msg.toolActivities.length > 0 && (
                  <div className="mb-3.5 rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-2.5 font-mono text-xs">
                    <div className="flex items-center space-x-2 text-cyan-300 mb-2 font-semibold tracking-wide">
                      <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Activity Timeline ({msg.toolActivities.length})</span>
                    </div>
                    <div className="space-y-1.5">
                      {msg.toolActivities.map((act) => (
                        <div
                          key={act.id}
                          className="flex items-center justify-between p-2 rounded-lg bg-cyber-900/80 border border-cyber-border text-[11px]"
                        >
                          <div className="flex items-center space-x-2 truncate min-w-0 pr-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 flex-shrink-0" />
                            <span className="text-cyan-300 font-semibold">{act.tool}</span>
                            {act.args && Object.keys(act.args).length > 0 && (
                              <span className="text-slate-400 truncate text-[10px]">
                                {JSON.stringify(act.args)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center space-x-1.5 flex-shrink-0">
                            {act.status === "calling" ? (
                              <span className="px-2 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/30 flex items-center space-x-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                                <span>calling...</span>
                              </span>
                            ) : act.status === "completed" ? (
                              <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 flex items-center space-x-1">
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span>completed</span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] bg-rose-500/10 text-rose-300 border border-rose-500/30">
                                failed
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Draft Critique & Quality Evaluation */}
                {isSteve && msg.critique && (
                  <div className="mb-3.5 rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-2.5 font-mono text-xs">
                    <div className="flex items-center justify-between text-indigo-300 mb-1.5 font-semibold tracking-wide">
                      <div className="flex items-center space-x-2">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Critique Evaluation</span>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        Score: {msg.critique.score.toFixed(1)} / 5.0
                      </span>
                    </div>
                    {msg.critique.feedback && (
                      <p className="text-[11px] text-slate-300 font-sans mb-1.5">{msg.critique.feedback}</p>
                    )}
                    {msg.critique.rubric && Object.keys(msg.critique.rubric).length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 border-t border-indigo-500/20">
                        {Object.entries(msg.critique.rubric).map(([k, v]) => (
                          <div key={k} className="flex justify-between items-center text-[10px] bg-cyber-900/60 px-2 py-1 rounded border border-cyber-border/40">
                            <span className="text-slate-400 capitalize">{k}</span>
                            <span className="text-indigo-300 font-bold">{v}/5</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Interactive Sources & Citations Drawer */}
                {isSteve && sources.length > 0 && (
                  <div className="mb-3.5 rounded-xl border border-cyan-500/30 bg-cyber-900/90 overflow-hidden font-mono text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSources((prev) => ({
                          ...prev,
                          [msg.id]: !prev[msg.id],
                        }))
                      }
                      className="w-full px-3.5 py-2 flex items-center justify-between bg-cyan-950/40 hover:bg-cyan-950/60 transition-colors text-cyan-300 cursor-pointer"
                    >
                      <div className="flex items-center space-x-2 truncate min-w-0 pr-2">
                        <Globe className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
                        <span className="font-semibold tracking-wide">
                          Verified Sources ({sources.length})
                        </span>
                        <div className="hidden sm:flex items-center space-x-1 truncate">
                          {sources.slice(0, 3).map((s, idx) => (
                            <span
                              key={idx}
                              className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-900/60 text-cyan-200 border border-cyan-500/30 truncate max-w-[100px]"
                            >
                              {s.domain}
                            </span>
                          ))}
                          {sources.length > 3 && (
                            <span className="text-[10px] text-slate-400">+{sources.length - 3}</span>
                          )}
                        </div>
                      </div>
                      {expandedSources[msg.id] ? (
                        <ChevronUp className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                      )}
                    </button>

                    {expandedSources[msg.id] && (
                      <div className="p-3 border-t border-cyan-500/20 space-y-2 bg-cyber-950/70">
                        {sources.map((s, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-2 rounded-lg bg-cyber-900/80 border border-cyber-border text-xs group hover:border-cyan-500/40 transition-colors"
                          >
                            <div className="flex items-center space-x-2 truncate min-w-0 pr-2">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-950/80 text-cyan-300 border border-cyan-500/40 flex-shrink-0">
                                {s.domain}
                              </span>
                              <span className="text-slate-200 truncate text-[11px] font-sans" title={s.title}>
                                {s.title}
                              </span>
                            </div>
                            <div className="flex items-center space-x-2 flex-shrink-0">
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 hidden md:inline-flex items-center space-x-1">
                                <span className="w-1 h-1 rounded-full bg-emerald-400" />
                                <span>SSRF Verified</span>
                              </span>
                              <a
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 rounded hover:bg-cyan-500/20 text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
                                title="Open Source in New Tab"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Inline Human-in-the-Loop Approval Action Card */}
                {isSteve && approvalIds.length > 0 && (
                  <div className="mb-3.5 space-y-2">
                    {approvalIds.map((apprId) => {
                      const state = approvalStates[apprId] || { status: "pending" };
                      return (
                        <div
                          key={apprId}
                          className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3 font-mono text-xs shadow-lg"
                        >
                          <div className="flex items-center justify-between text-amber-300 mb-2 font-semibold">
                            <div className="flex items-center space-x-2">
                              <ShieldAlert className="w-4 h-4 text-amber-400 animate-pulse" />
                              <span>Privileged Action Authorization</span>
                            </div>
                            <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30">
                              {apprId}
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-300 font-sans mb-3">
                            Steve has queued a privileged workspace action that requires human authorization before execution.
                          </p>

                          {state.error && (
                            <div className="mb-2 p-2 rounded bg-rose-950/60 border border-rose-500/30 text-rose-300 text-[11px]">
                              ⚠️ {state.error}
                            </div>
                          )}

                          {state.status === "approved" ? (
                            <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 flex items-start space-x-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
                              <div>
                                <span className="font-bold">Authorized & Executed</span>
                                {state.result && (
                                  <pre className="mt-1 text-[10px] text-emerald-200/90 whitespace-pre-wrap font-mono">
                                    {state.result}
                                  </pre>
                                )}
                              </div>
                            </div>
                          ) : state.status === "rejected" ? (
                            <div className="p-2 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-300 flex items-center space-x-2">
                              <XCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                              <span className="font-bold">Action Rejected by Operator</span>
                            </div>
                          ) : (
                            <div className="flex items-center space-x-2">
                              <button
                                type="button"
                                onClick={() => handleInlineApprove(apprId)}
                                disabled={state.status === "authorizing" || state.status === "rejecting"}
                                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-cyber-950 font-bold text-xs flex items-center space-x-1.5 transition-all shadow-glow-cyan cursor-pointer disabled:opacity-50"
                              >
                                {state.status === "authorizing" ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>Executing...</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Authorize & Execute</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleInlineReject(apprId)}
                                disabled={state.status === "authorizing" || state.status === "rejecting"}
                                className="px-3 py-1.5 rounded-lg bg-cyber-900 hover:bg-rose-950/60 border border-cyber-border hover:border-rose-500/50 text-slate-300 hover:text-rose-300 text-xs flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {state.status === "rejecting" ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>Rejecting...</span>
                                  </>
                                ) : (
                                  <>
                                    <XCircle className="w-3.5 h-3.5 text-rose-400" />
                                    <span>Reject</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Main Content Body */}
                <div className="text-sm">
                  {msg.finalContent ? (
                    renderMessageContent(msg.finalContent, msg.id)
                  ) : msg.isStreaming ? (
                    <div className="flex items-center space-x-2 text-xs font-mono text-purple-300">
                      <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
                      <span>Formulating final output...</span>
                    </div>
                  ) : null}
                </div>

                {/* Quick Options Chips — rendered when Steve emits <quick_options>["A","B","C"]</quick_options> */}
                {isSteve && !msg.isStreaming && (() => {
                  const rawContent = msg.finalContent || msg.content || "";
                  const qMatch = rawContent.match(/<quick_options>([\s\S]*?)<\/quick_options>/i);
                  if (!qMatch) return null;
                  let chips: string[] = [];
                  try {
                    chips = JSON.parse(qMatch[1].trim());
                  } catch {
                    chips = qMatch[1].split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
                  }
                  if (!chips.length) return null;
                  return (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {chips.map((chip, ci) => (
                        <button
                          key={ci}
                          type="button"
                          onClick={() => {
                            const lowerChip = chip.toLowerCase();
                            if (lowerChip.includes("push to github")) {
                              window.dispatchEvent(new CustomEvent("steve:open-app-builder"));
                              setTimeout(() => window.dispatchEvent(new CustomEvent("steve:open-deploy-modal", { detail: { mode: "github" } })), 80);
                              return;
                            }
                            if (lowerChip.includes("deploy to cloudflare")) {
                              window.dispatchEvent(new CustomEvent("steve:open-app-builder"));
                              setTimeout(() => window.dispatchEvent(new CustomEvent("steve:open-deploy-modal", { detail: { mode: "cloudflare" } })), 80);
                              return;
                            }
                            if (lowerChip.includes("save to google drive")) {
                              window.dispatchEvent(new CustomEvent("steve:open-app-builder"));
                              setTimeout(() => window.dispatchEvent(new CustomEvent("steve:trigger-save-to-drive")), 80);
                              return;
                            }
                            if (lowerChip.includes("keep editing") || lowerChip.includes("add features")) {
                              window.dispatchEvent(new CustomEvent("steve:open-app-builder"));
                              return;
                            }
                            setInput(chip);
                            setTimeout(() => handleSend(chip), 50);
                          }}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold font-mono bg-gradient-to-r from-cyan-950/80 to-emerald-950/80 border border-cyan-500/50 text-cyan-200 hover:border-cyan-400 hover:text-white hover:bg-cyan-900/60 transition-all cursor-pointer shadow-sm"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  );
                })()}

                {/* Dual-Brain Inference Telemetry Badge */}
                {isSteve && !msg.isStreaming && msg.brainProvider && msg.brainProvider !== "offline" && (
                  <div className="mt-2 flex items-center space-x-2">
                    {msg.brainProvider?.includes("consensus") || msg.brainProvider?.includes("dual") ? (
                      <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-gradient-to-r from-cyan-950/90 to-purple-950/90 border border-cyan-400/60 text-cyan-200 shadow-glow-cyan">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                        <span>🧠 Dual-Brain: Qwythos-9B-v2 + Qwen2.5-Coder-7B</span>
                      </span>
                    ) : msg.brainProvider?.includes("colab") || msg.brainProvider?.includes("brain1") ? (
                      <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-purple-950/80 border border-purple-500/50 text-purple-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
                        <span>🧠 Brain 1: Qwythos-9B-v2</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-950/80 border border-emerald-500/50 text-emerald-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>🧠 Brain 2: Qwen2.5-Coder-7B</span>
                      </span>
                    )}
                  </div>
                )}


              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Bottom Dock Area (Compact & crisp) */}
      <div className="w-full pt-1.5 pb-3 sm:pb-4 space-y-2 flex-shrink-0">
        {/* Camera / Vision Tray */}
        <VisionFeed
          isActive={isCameraActive}
          videoRef={videoRef}
          error={cameraError}
          lastSnapshot={lastSnapshot}
          onToggleCamera={toggleCamera}
          onCaptureSnapshot={captureSnapshot}
          onClearSnapshot={clearSnapshot}
        />

        {/* Quick Action Chips (Seamless single-row horizontal scroll with edge gradient fade) */}
        <div className="relative w-full">
          <div className="w-full flex items-center gap-2 overflow-x-auto no-scrollbar py-1.5 px-0.5 scroll-smooth pr-10">
            <span className="text-xs font-semibold text-cyan-400/80 flex items-center gap-1 shrink-0 whitespace-nowrap">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Quick:</span>
            </span>
            {promptChips.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => {
                  if (prompt === "Show Steve Camera Feed") {
                    toggleCamera();
                  } else {
                    handleSend(prompt);
                  }
                }}
                disabled={loading}
                className="shrink-0 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0e1726] border border-[#1e2d42] text-slate-300 hover:text-cyan-400 hover:border-cyan-500/50 hover:bg-[#132035] transition-all whitespace-nowrap cursor-pointer disabled:opacity-50 shadow-sm"
              >
                {prompt}
              </button>
            ))}
          </div>
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-cyber-950 to-transparent" />
        </div>

        {/* Live VAD Activity Status Ticker */}
        {vadState === "speech_detected" && (
          <div className="w-full flex items-center px-1 animate-fade-in">
            <span className="text-[11px] font-mono text-emerald-300 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 shadow-glow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>⚡ Speech Detected (Auto-sending in 1.1s...)</span>
            </span>
          </div>
        )}
        {vadState === "processing" && (
          <div className="w-full flex items-center px-1 animate-fade-in">
            <span className="text-[11px] font-mono text-purple-300 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-950/80 border border-purple-500/40 shadow-glow-purple">
              <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
              <span>🧠 Dual-Brain Processing...</span>
            </span>
          </div>
        )}

        {/* Multimodal Attachment Chips Above Input (Screenshots, Videos, Files, Folders) */}
        <AttachmentPreviewList
          attachments={attachments}
          onRemoveAttachment={(idx) => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
        />

        {/* Primary Glassmorphic Composer (Auto-growing full-width prompt + compact action bar) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFiles(true);
          }}
          onDragLeave={() => setIsDraggingFiles(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setIsDraggingFiles(false);
            const processed = await extractDropAttachments(e.dataTransfer);
            if (processed.length > 0) setAttachments((prev) => [...prev, ...processed]);
          }}
          className={`w-full relative flex flex-col bg-[#0b1320]/95 backdrop-blur-md border rounded-2xl px-3 pt-2.5 pb-2 shadow-2xl focus-within:border-cyan-500/80 focus-within:ring-1 focus-within:ring-cyan-500/30 transition-all ${
            isDraggingFiles ? "border-cyan-400 ring-2 ring-cyan-400/50 bg-cyan-950/20" : "border-[#1e2d42]"
          }`}
        >
          {/* Auto-Resizing Full-Width Textarea with Ctrl+V Clipboard Paste */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.max(42, Math.min(e.target.scrollHeight, 160))}px`;
            }}
            onPaste={async (e) => {
              const pasted = await extractClipboardAttachments(e.clipboardData);
              if (pasted.length > 0) {
                e.preventDefault();
                setAttachments((prev) => [...prev, ...pasted]);
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              isListening
                ? "Listening to voice transcription..."
                : "Instruct Steve, paste screenshot (Ctrl+V), or attach files/folder..."
            }
            className="w-full bg-transparent text-slate-100 placeholder-slate-500 text-sm focus:outline-none resize-none leading-relaxed px-1 pb-1.5 min-h-[42px] max-h-[160px] overflow-y-auto"
          />

          {/* Compact Aligned Action Toolbar */}
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/5 flex-wrap">
            {/* Left Media & Multimodal Attachments */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={toggleCamera}
                className={`p-2 rounded-xl transition-colors shrink-0 cursor-pointer ${
                  isCameraActive
                    ? "bg-cyan-500 text-cyber-950 border border-cyan-400 shadow-glow-cyan"
                    : "text-slate-400 hover:text-cyan-400 hover:bg-[#162338]"
                }`}
                title={isCameraActive ? "Close Vision Feed" : "Show Steve Camera Feed"}
              >
                <Camera className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
              </button>

              <AttachmentButtons
                onAddAttachments={(items) => setAttachments((prev) => [...prev, ...items])}
              />
            </div>

            {/* Right Controls Dock (Language · Voice · Mute · Mic · Send) */}
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
              <div className="flex items-center space-x-1 bg-[#0e1726]/90 border border-[#1e2d42] rounded-xl px-2 py-1.5 text-xs shadow-sm">
                <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <select
                  aria-label="Language Mode"
                  value={voiceLang}
                  onChange={(e) => {
                    const chosen = e.target.value as any;
                    updateVoiceLang(chosen);
                    if (currentSessionId) {
                      void api.updateSessionLanguage(currentSessionId, chosen).catch(() => {});
                    }
                  }}
                  className="bg-transparent text-xs text-slate-300 outline-none cursor-pointer max-w-[100px] sm:max-w-[150px] truncate"
                >
                  {VOICE_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code} className="bg-[#0b1320] text-slate-200">
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setIsVoiceRoomOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-cyan-950/70 border border-cyan-800/80 text-cyan-300 hover:bg-cyan-900/80 hover:border-cyan-400 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                title="Open Voice Call Mode"
              >
                <Phone className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Voice Mode</span>
              </button>

              <button
                type="button"
                onClick={toggleAutoRead}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  autoRead ? "text-cyan-400 bg-cyan-950/60" : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
                }`}
                title={autoRead ? "Voice Output Enabled" : "Voice Output Muted"}
              >
                {autoRead ? <Volume2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" /> : <VolumeX className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />}
              </button>

              <button
                type="button"
                onClick={toggleListening}
                className={`p-2 rounded-xl transition-all cursor-pointer relative ${
                  vadState === "speech_detected"
                    ? "text-emerald-300 bg-emerald-950/90 border border-emerald-400 shadow-glow-cyan animate-pulse ring-2 ring-emerald-500/50"
                    : vadState === "processing"
                    ? "text-purple-300 bg-purple-950/90 border border-purple-400 shadow-glow-purple animate-pulse"
                    : isListening
                    ? "text-cyan-400 bg-cyan-950/80 border border-cyan-400/60 animate-pulse"
                    : "text-slate-400 hover:text-slate-200 hover:bg-white/5"
                }`}
                title={
                  vadState === "speech_detected"
                    ? "⚡ Speech Detected (Auto-sending in 1.1s...)"
                    : vadState === "processing"
                    ? "🧠 Processing..."
                    : isListening
                    ? "🎙️ Listening... (Speak naturally, auto-submits on pause)"
                    : "Dictate with microphone"
                }
              >
                <Mic className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                {vadState === "speech_detected" && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSend()}
                disabled={loading || (!input.trim() && !lastSnapshot && attachments.length === 0)}
                className="p-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold hover:brightness-110 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
                title="Send Message"
              >
                <Send className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

      {/* Voice Room Modal */}
      <VoiceRoomModal
        isOpen={isVoiceRoomOpen}
        onClose={() => setIsVoiceRoomOpen(false)}
        onMessageLogged={handleVoiceMessageLogged}
        systemPrompt={systemPromptOverride}
      />
      </div>
    </div>
  );
};
