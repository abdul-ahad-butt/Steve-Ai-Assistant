import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Send,
  Trash2,
  Download,
  Sliders,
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
  BookOpen,
  MessageSquare,
  Shield,
} from "lucide-react";
import { api } from "../lib/api";
import { downloadZip } from "../lib/zip";
import type { ChatMessage, ToolActivityItem, EscalationConfig } from "../lib/api";
import { SteveAvatar } from "./SteveAvatar";
import type { AvatarStatus, SteveEmotion } from "./SteveAvatar";
import { Steve3DCanvas } from "./Steve3DCanvas";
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
  onUpdateSystemPrompt,
}) => {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [brain1Online, setBrain1Online] = useState(false);
  const [brain2Online, setBrain2Online] = useState(false);

  const [currentEmotion, setCurrentEmotion] = useState<SteveEmotion>("happy");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [temperature, setTemperature] = useState(0.7);
  const [webAccess, setWebAccess] = useState<boolean>(() => {
    const stored = localStorage.getItem("steve_web_access");
    return stored !== null ? stored === "true" : true; // Default ON
  });
  const [showSettings, setShowSettings] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});
  const [expandedLessons, setExpandedLessons] = useState<Record<string, boolean>>({});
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
  const [currentSessionId, setCurrentSessionId] = useState<string>(() => {
    return localStorage.getItem("steve_active_session_id") || `session_${Date.now()}`;
  });
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activeProject, setActiveProject] = useState<SavedProjectItem | null>(null);

  // Auto-restore previous chat session and project from Cloudflare D1 on page reload
  useEffect(() => {
    const initSession = async () => {
      try {
        const stored = localStorage.getItem("steve_active_session_id");
        const res = await api.getChatSessions();
        const existing = res.sessions || [];

        const targetId = stored && existing.some((s) => s.id === stored)
          ? stored
          : existing[0]?.id;

        if (targetId) {
          setCurrentSessionId(targetId);
          localStorage.setItem("steve_active_session_id", targetId);
          const data = await api.getChatSession(targetId);
          if (data?.messages && data.messages.length > 0) {
            const formatted: DisplayMessage[] = data.messages.map((m: any) => ({
              id: m.id || `msg-${Date.now()}`,
              role: m.role,
              content: m.content,
              thought: m.thought_process,
              finalContent: m.content,
              latencyMs: m.latency_ms,
              brainProvider: m.brain_used,
              timestamp: new Date(m.created_at || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            }));
            setMessages(formatted);
          }
          if (data?.activeProject) {
            setActiveProject(data.activeProject);
          }
        }
      } catch {}
    };
    initSession();
  }, []);

  // Auto-detect Dual Brains (Brain 1 Colab & Brain 2 Local Gemma) on mount
  useEffect(() => {
    const checkBrains = async () => {
      try {
        const status = await api.getLiveBrainStatus();
        setBrain1Online(Boolean(status?.primaryBrain?.online));
        if (status?.secondaryBrain?.online) {
          setBrain2Online(true);
        } else {
          const local = await api.checkLocalhostDirect();
          setBrain2Online(local.online);
        }
      } catch {
        try {
          const local = await api.checkLocalhostDirect();
          setBrain2Online(local.online);
        } catch {}
      }
    };

    checkBrains();
    const interval = setInterval(checkBrains, 8000);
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
          timestamp: new Date(m.created_at || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        }));
        setMessages(formatted);
      } else {
        setMessages([]);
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
        setWebAccess(custom.detail);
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
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Hook integrations: Voice & Camera with VAD Auto-Submit
  const {
    isListening,
    isSpeaking,
    vadState,
    audioLevel: voiceAudioLevel,
    autoRead,
    voiceLang,
    updateVoiceLang,
    toggleListening,
    speak,
    stopSpeaking,
    toggleAutoRead,
  } = useVoice(
    (incomingTranscript) => {
      setInput(incomingTranscript);
    },
    (finalTranscript) => {
      // Automatic 1,100ms VAD silence submission
      if (finalTranscript.trim()) {
        handleSend(finalTranscript.trim());
      }
    }
  );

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

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  // Keep textarea height synchronized and auto-expand without clipping
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.max(48, Math.min(textareaRef.current.scrollHeight, 160))}px`;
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
    if ((!prompt && !lastSnapshot) || loading) return;

    // Stop speaking if new message is sent
    stopSpeaking();

    const userMessageId = `msg-${Date.now()}-user`;
    const asstMessageId = `msg-${Date.now()}-asst`;

    const userMsg: DisplayMessage = {
      id: userMessageId,
      role: "user",
      content: prompt || "Attached visual frame for inspection.",
      finalContent: prompt || "Attached visual frame for inspection.",
      image: lastSnapshot || undefined,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const imageToSend = lastSnapshot || undefined;
    clearSnapshot();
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

    // Expand thought accordion by default during active reasoning
    setExpandedThoughts((prev) => ({ ...prev, [asstMessageId]: true }));

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      const apiMessages: ChatMessage[] = newHistory.map((m) => ({
        role: m.role,
        content: m.content,
        image: m.image,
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
          sessionId: currentSessionId,
          systemOverride: systemPromptOverride,
          temperature,
          image: imageToSend,
          signal: abortController.signal,
          escalationConfig,
          language: voiceLang || (typeof window !== "undefined" ? (localStorage.getItem("steve_voice_lang") || "auto") : "auto"),
          onEvent: (event) => {
            if (event.type === "recalled_context") {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === asstMessageId
                    ? {
                        ...msg,
                        recalledLessons: event.lessons || [],
                        recalledMemories: event.memories || [],
                        domains: event.domains || [],
                        brainProvider: (event as any).brainProvider || msg.brainProvider,
                      }
                    : msg
                )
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
                  return { ...msg, toolActivities: updatedActs };
                })
              );
            } else if (event.type === "error") {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === asstMessageId
                    ? {
                        ...msg,
                        finalContent: msg.finalContent
                          ? `${msg.finalContent}\n\n⚠️ Error: ${event.message}`
                          : `⚠️ Error: ${event.message}`,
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

      // Auto-speak response if enabled (filters out thought tags automatically)
      if (autoRead && (finalParsed.final || fullContent)) {
        speak(finalParsed.final || fullContent, emotionToUse);
      }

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
        const isNetworkError =
          errMsg.toLowerCase().includes("network") ||
          errMsg.toLowerCase().includes("failed to fetch") ||
          errMsg.toLowerCase().includes("load failed") ||
          errMsg.toLowerCase().includes("unreachable") ||
          errMsg.toLowerCase().includes("offline") ||
          errMsg.toLowerCase().includes("cannot reach");

        const diagnosticText = isNetworkError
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClearHistory = () => {
    if (window.confirm("Clear active conversation history with Steve?")) {
      stopSpeaking();
      setMessages([
        {
          id: `init-${Date.now()}`,
          role: "assistant",
          content: "Conversation history cleared. Ready for your next directive.",
          finalContent: "Conversation history cleared. Ready for your next directive.",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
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
    const parts = content.split(/(```[\s\S]*?```)/g);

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
        {/* Subheader Toolbar & Avatar Widget */}
        <div className="glass-panel px-4 sm:px-6 py-2.5 border-b border-cyber-border flex-shrink-0">
          <div className="max-w-6xl mx-auto flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={() => setIsDrawerOpen(!isDrawerOpen)}
                className={`p-1.5 px-2.5 rounded-lg border text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer ${
                  isDrawerOpen
                    ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-300"
                    : "bg-cyber-900 border-cyber-border text-slate-400 hover:text-white"
                }`}
                title="Chat & Project Sessions (Cloudflare D1)"
              >
                <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Sessions</span>
              </button>

              <SteveAvatar
                status={avatarStatus}
                size="sm"
                emotion={currentEmotion}
                audioLevel={voiceAudioLevel}
              />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-sm font-semibold text-white">Steve Intelligence Core</h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950/70 border border-purple-500/40 text-purple-300">
                  CoT Reasoning Active
                </span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${getMoodBadge(currentEmotion).color}`}>
                  {getMoodBadge(currentEmotion).emoji} {getMoodBadge(currentEmotion).label}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">12-Domain Polymath & Emotional Intelligence (EQ) • Gemma-4-12b-it</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* Stop generation button during active stream */}
            {loading && (
              <button
                type="button"
                onClick={handleStopGeneration}
                className="p-1.5 px-2.5 rounded-lg bg-rose-950/80 border border-rose-500/50 text-rose-300 hover:text-white text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
              >
                <StopCircle className="w-3.5 h-3.5 text-rose-400" />
                <span>Halt Stream</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSettings(!showSettings)}
              className={`p-2 rounded-lg border text-xs font-medium flex items-center space-x-1.5 transition-colors cursor-pointer ${
                showSettings
                  ? "bg-cyan-500/10 border-cyan-500/40 text-cyan-300"
                  : "bg-cyber-900 border-cyber-border text-slate-400 hover:text-white"
              }`}
              title="Model Tuning & System Directive"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </button>

            <button
              type="button"
              onClick={handleExportChat}
              className="p-2 rounded-lg bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Export Session as Markdown"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleClearHistory}
              className="p-2 rounded-lg bg-cyber-900 border border-cyber-border text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
              title="Clear Chat History"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Settings Drawer */}
      {showSettings && (
        <div className="bg-cyber-900/95 border-b border-cyber-border p-4 px-6 animate-fade-in z-20 flex-shrink-0">
          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="flex items-center justify-between text-xs font-mono text-slate-400 mb-1">
                <span>Model Temperature</span>
                <span className="text-cyan-400">{temperature.toFixed(2)}</span>
              </label>
              <input
                type="range"
                min="0.1"
                max="1.2"
                step="0.05"
                value={temperature}
                onChange={(e) => setTemperature(parseFloat(e.target.value))}
                className="w-full accent-cyan-400 cursor-pointer"
              />
              <p className="text-[11px] text-slate-500 mt-1">Lower = analytical, Higher = creative</p>
            </div>

            <div>
              <label className="flex items-center justify-between text-xs font-mono text-slate-400 mb-1">
                <span>Web Access</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono border ${webAccess ? "text-emerald-400 bg-emerald-950/60 border-emerald-500/30" : "text-slate-400 bg-slate-900 border-slate-700"}`}>
                  {webAccess ? "ENABLED" : "OFFLINE"}
                </span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const next = !webAccess;
                  setWebAccess(next);
                  localStorage.setItem("steve_web_access", String(next));
                  window.dispatchEvent(new CustomEvent("steve:web-access-changed", { detail: next }));
                }}
                className={`w-full py-2 px-3 rounded-lg border text-xs font-mono transition-colors flex items-center justify-between cursor-pointer ${
                  webAccess
                    ? "bg-cyan-950/40 border-cyan-500/40 text-cyan-300"
                    : "bg-slate-900 border-slate-700 text-slate-400"
                }`}
              >
                <span>Live Search & Fetch</span>
                <span className="font-bold">{webAccess ? "ON" : "OFF"}</span>
              </button>
              <p className="text-[11px] text-slate-500 mt-1">Google Custom Search & SSRF-safe reader</p>
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-400 mb-1">
                System Directive Override
              </label>
              <textarea
                value={systemPromptOverride}
                onChange={(e) => onUpdateSystemPrompt(e.target.value)}
                placeholder="Leave blank to use Steve's master cybersecurity & CoT directive..."
                rows={2}
                className="glass-input w-full p-2.5 rounded-lg text-xs font-mono text-slate-200 placeholder-slate-600 resize-none"
              />
            </div>
          </div>
        </div>
      )}
      {/* Outer ChatView Canvas Container */}
      <div className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 flex flex-col justify-between min-h-0">
        {/* Messages Scroll Area */}
        <div className="flex-1 w-full overflow-y-auto space-y-6 py-6 pr-1 scanlines">
          {/* Interactive Live Humanoid Avatar Hero Card */}
          <div className="mb-2 rounded-2xl glass-panel border border-cyan-500/40 bg-gradient-to-r from-cyber-900/90 via-cyber-950/95 to-slate-950/90 p-4 sm:p-5 shadow-2xl relative overflow-hidden transition-all">
            <div className="absolute top-0 right-0 w-64 h-32 bg-cyan-500/10 blur-3xl pointer-events-none rounded-full" />
            <div className="flex flex-col sm:flex-row items-center sm:items-start justify-between gap-4 relative z-10">
              <div className="flex flex-col sm:flex-row items-center space-y-3 sm:space-y-0 sm:space-x-5 text-center sm:text-left">
                <div className="relative">
                  <SteveAvatar status={avatarStatus} size="md" emotion={currentEmotion} showMoodPill={true} />
                  {isSpeaking && (
                    <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-cyan-400 border-2 border-cyber-950 animate-ping" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                    <h3 className="text-base font-bold text-white tracking-wide">Steve Core Autonomous Agent</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-950/80 text-emerald-400 border border-emerald-500/40 flex items-center space-x-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>ONLINE // D1 PERSISTENT</span>
                    </span>
                    {isSpeaking && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-cyan-950/80 text-cyan-300 border border-cyan-500/50 flex items-center space-x-1 animate-pulse">
                        <Volume2 className="w-3 h-3 text-cyan-400" />
                        <span>VOCALIZING</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 max-w-xl">
                    Emotionally intelligent personal assistant & 12-domain polymath expert. Full Stack, Cloud, DevOps, AI, Cybersecurity, Troubleshooting, Office Productivity, and Executive Strategy with D1 persistent recall.
                  </p>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mt-2.5 text-[11px] font-mono text-slate-400">
                    <span className="px-2 py-0.5 rounded bg-cyber-900 border border-cyber-border text-cyan-300">
                      🧠 D1 Memory Recall: Active
                    </span>
                    <span className="px-2 py-0.5 rounded bg-cyber-900 border border-cyber-border text-purple-300">
                      ⚡ 12-Domain Polymath Core
                    </span>
                    <span className="px-2 py-0.5 rounded bg-cyber-900 border border-cyber-border text-emerald-300">
                      🤝 EQ Engine: Adaptive
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Audio & Vision Action Controls */}
              <div className="flex items-center space-x-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsVoiceRoomOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-medium text-xs font-mono shadow-glow-cyan flex items-center space-x-1.5 transition-all cursor-pointer"
                  title="Open Voice Room Modal"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Talk with Steve</span>
                </button>
                <button
                  type="button"
                  onClick={toggleAutoRead}
                  className={`p-2 rounded-xl border text-xs font-mono transition-colors cursor-pointer ${
                    autoRead
                      ? "bg-cyan-500/10 border-cyan-500/50 text-cyan-300"
                      : "bg-cyber-900 border-cyber-border text-slate-400 hover:text-white"
                  }`}
                  title={autoRead ? "Mute Voice Auto-Read" : "Enable Voice Auto-Read"}
                >
                  {autoRead ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                </button>
              </div>
            </div>
          </div>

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

          {/* Empty State Hero */}
          {messages.length === 0 && !loading && (
            <div className="flex flex-col items-center justify-center py-16 sm:py-24 px-4 select-none max-w-2xl mx-auto w-full animate-fade-in">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-500/20 via-purple-500/20 to-emerald-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-glow-cyan mb-6">
                <Shield className="w-7 h-7 text-cyan-400" />
              </div>

              <h1 className="text-4xl sm:text-5xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-indigo-200 to-emerald-300 mb-3 font-mono">
                STEVE
              </h1>

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-mono mb-2">
                <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-cyber-900 border border-cyber-border">
                  <span className={`w-1.5 h-1.5 rounded-full ${brain1Online ? "bg-purple-400 shadow-glow-purple" : "bg-rose-500"}`} />
                  <span className={brain1Online ? "text-purple-300" : "text-slate-500"}>
                    Brain 1: Qwythos-9B {brain1Online ? "✓" : "(offline)"}
                  </span>
                </span>
                <span className="text-slate-600 hidden sm:inline">•</span>
                <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-cyber-900 border border-cyber-border">
                  <span className={`w-1.5 h-1.5 rounded-full ${brain2Online ? "bg-emerald-400 shadow-glow-cyan" : "bg-rose-500"}`} />
                  <span className={brain2Online ? "text-emerald-300" : "text-slate-500"}>
                    Brain 2: Gemma-12B {brain2Online ? "✓" : "(offline)"}
                  </span>
                </span>
              </div>

              <p className="text-xs font-mono text-slate-500 mb-8 text-center">
                Autonomous Engineering Agent · Dual-Brain Architecture Ready
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                {[
                  {
                    label: "Debug Full-Stack Code",
                    desc: "Analyze errors, traces, and edge cases",
                    icon: "🐛",
                    prompt: "Help me debug this code:",
                  },
                  {
                    label: "Architect & Build App",
                    desc: "Full-stack code, schema, & deployment",
                    icon: "⚡",
                    prompt: "Build me a ",
                  },
                  {
                    label: "Zero-Trust Security Audit",
                    desc: "Find vulnerabilities, leaks, & flaws",
                    icon: "🛡️",
                    prompt: "Run a security audit on ",
                  },
                  {
                    label: "Advanced Excel & Modeling",
                    desc: "Financial logic & dynamic formulas",
                    icon: "📊",
                    prompt: "Write an advanced Excel formula for ",
                  },
                ].map((card) => (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => setInput(card.prompt)}
                    className="flex items-start space-x-3 p-3.5 rounded-xl bg-cyber-900/70 border border-cyber-border hover:border-cyan-500/50 hover:bg-cyber-800/80 transition-all text-left cursor-pointer group"
                  >
                    <span className="text-2xl shrink-0 p-1.5 rounded-lg bg-cyber-950 border border-cyber-border group-hover:scale-105 transition-transform">
                      {card.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-xs text-slate-200 group-hover:text-cyan-300 transition-colors">
                        {card.label}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {card.desc}
                      </div>
                    </div>
                  </button>
                ))}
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

                {/* Recalled D1 Grounding Lessons & Axioms Accordion */}
                {isSteve && msg.recalledLessons && msg.recalledLessons.length > 0 && (
                  <div className="mb-3.5 rounded-xl border border-cyan-500/40 bg-cyan-950/20 overflow-hidden font-mono text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedLessons((prev) => ({
                          ...prev,
                          [msg.id]: !prev[msg.id],
                        }))
                      }
                      className="w-full px-3.5 py-2 flex items-center justify-between bg-cyan-950/40 hover:bg-cyan-950/60 transition-colors text-cyan-300 cursor-pointer"
                    >
                      <div className="flex items-center space-x-2">
                        <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
                        <span className="font-semibold tracking-wide">
                          Recalled D1 Grounding Lessons ({msg.recalledLessons.length})
                        </span>
                        {msg.domains && msg.domains.length > 0 && (
                          <span className="hidden sm:inline-flex items-center space-x-1 text-[10px] px-1.5 py-0.5 rounded bg-cyan-900/60 text-cyan-200 border border-cyan-500/30">
                            <span>Domain:</span>
                            <span className="capitalize">{msg.domains[0]}</span>
                          </span>
                        )}
                      </div>
                      {expandedLessons[msg.id] ? (
                        <ChevronUp className="w-4 h-4 text-cyan-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-cyan-400" />
                      )}
                    </button>

                    {expandedLessons[msg.id] && (
                      <div className="p-3 border-t border-cyan-500/20 space-y-2.5 bg-cyber-950/80">
                        {msg.recalledLessons.map((item: any, idx: number) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl bg-cyber-900/90 border border-cyan-500/20 space-y-1.5"
                          >
                            <div className="flex items-center space-x-2">
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40">
                                AXIOM {idx + 1}
                              </span>
                              <span className="text-white font-semibold text-xs truncate">
                                "{item.directive || item.task_query}"
                              </span>
                            </div>
                            {item.insight && (
                              <p className="text-slate-300 text-[11px] leading-relaxed">
                                <strong className="text-emerald-400">Insight:</strong> {item.insight}
                              </p>
                            )}
                            {item.success_pattern && (
                              <p className="text-slate-400 text-[10px] font-mono leading-relaxed">
                                <strong className="text-cyan-400">Success Pattern:</strong> {item.success_pattern}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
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

                {/* Dual-Brain Inference Telemetry Badge */}
                {isSteve && !msg.isStreaming && msg.brainProvider && (
                  <div className="mt-2 flex items-center space-x-2">
                    {msg.brainProvider?.includes("consensus") ? (
                      <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-gradient-to-r from-cyan-950/90 to-purple-950/90 border border-cyan-400/60 text-cyan-200 shadow-glow-cyan">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                        <span>🧠 Dual-Brain: Qwythos-9B + Gemma-12B</span>
                      </span>
                    ) : msg.brainProvider?.includes("colab") ? (
                      <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-purple-950/80 border border-purple-500/50 text-purple-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
                        <span>🧠 Brain 1: Qwythos-9B</span>
                      </span>
                    ) : msg.brainProvider?.includes("local") ? (
                      <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-950/80 border border-emerald-500/50 text-emerald-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>🧠 Brain 2: Gemma-4-12B</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono bg-cyber-900 border border-cyber-border text-slate-400">
                        <span>⚡ Cloudflare Edge AI</span>
                      </span>
                    )}
                  </div>
                )}

                {/* Recalled D1 Memories & Lessons Chip for Steve */}
                {isSteve && !msg.isStreaming && (
                  <div className="mt-3 pt-2.5 border-t border-cyber-border/40 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (msg.recalledLessons && msg.recalledLessons.length > 0) {
                            setExpandedLessons((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }));
                          }
                        }}
                        className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border text-[11px] shadow-sm transition-all ${
                          msg.recalledLessons && msg.recalledLessons.length > 0
                            ? "bg-cyan-950/80 border-cyan-500/50 text-cyan-300 hover:border-cyan-400 cursor-pointer"
                            : "bg-cyan-950/60 border-cyan-500/30 text-cyan-400"
                        }`}
                      >
                        <span>🧠</span>
                        <span className="font-semibold">
                          {msg.recalledLessons && msg.recalledLessons.length > 0
                            ? `Recalled ${msg.recalledLessons.length} D1 Axioms`
                            : "Recalled D1 Memories & Lessons"}
                        </span>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      </button>
                      {msg.domains && msg.domains.length > 0 ? (
                        <span className="text-[10px] text-cyan-400/90 hidden sm:inline font-mono">
                          Pillar: {msg.domains[0]}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 hidden sm:inline">
                          Zero-Trust Persistent Storage Linked
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 flex items-center space-x-2">
                      <span>Cloudflare D1 • Active</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Bottom Dock Area (Sticky to bottom) */}
      <div className="w-full pt-2 pb-6 space-y-3 flex-shrink-0">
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

        {/* Quick Action Chips (Seamless single-row horizontal scroll / flex-wrap) */}
        <div className="w-full flex items-center gap-2 overflow-x-auto no-scrollbar py-1.5 px-0.5 scroll-smooth pr-8">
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
              className="shrink-0 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0e1726] border border-[#1e2d42] text-slate-300 hover:text-cyan-400 hover:border-cyan-500/50 hover:bg-[#132035] transition-all whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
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

        {/* Primary Input Bar */}
        <div className="w-full relative flex items-center gap-2.5 bg-[#0b1320]/95 backdrop-blur-md border border-[#1e2d42] rounded-2xl p-2.5 shadow-2xl focus-within:border-cyan-500/80 focus-within:ring-1 focus-within:ring-cyan-500/30 transition-all">
          {/* Camera Snapshot Button */}
          <button
            type="button"
            onClick={toggleCamera}
            className={`p-2.5 rounded-xl transition-colors shrink-0 cursor-pointer ${
              isCameraActive
                ? "bg-cyan-500 text-cyber-950 border border-cyan-400 shadow-glow-cyan"
                : "text-slate-400 hover:text-cyan-400 hover:bg-[#162338]"
            }`}
            title={isCameraActive ? "Close Vision Feed" : "Show Steve Camera Feed"}
          >
            <Camera className="w-5 h-5" />
          </button>

          {/* Auto-Resizing Textarea without Text Clipping */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.max(48, Math.min(e.target.scrollHeight, 160))}px`;
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              isListening
                ? "Listening to voice transcription..."
                : "Instruct Steve, ask for code review, or show camera frame (Enter to send, Shift+Enter for newline)..."
            }
            className="flex-1 bg-transparent text-slate-100 placeholder-slate-500 text-sm focus:outline-none resize-none leading-normal py-3 px-3 min-h-[48px] max-h-40 overflow-y-auto"
            style={{ minHeight: "48px" }}
          />

          {/* Action Controls Right Dock */}
          <div className="flex items-center gap-2 shrink-0 pr-1">
            {/* Multilingual Voice / Chat Language Selector */}
            <div className="hidden sm:flex items-center space-x-1 bg-[#0e1726] border border-[#1e2d42] rounded-xl px-2 py-1.5 text-xs shadow-sm">
              <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <select
                aria-label="Language Mode"
                value={voiceLang}
                onChange={(e) => updateVoiceLang(e.target.value as any)}
                className="bg-transparent text-xs text-slate-300 outline-none cursor-pointer max-w-[130px] truncate"
              >
                {VOICE_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-[#0b1320] text-slate-200">
                    {l.flag} {l.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Dedicated Real-Time Voice Mode Button */}
            <button
              type="button"
              onClick={() => setIsVoiceRoomOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-cyan-950/70 border border-cyan-800/80 text-cyan-300 hover:bg-cyan-900/80 hover:border-cyan-400 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              title="Open Voice Call Mode"
            >
              <Phone className="w-3.5 h-3.5 text-cyan-400" />
              <span>Voice Mode</span>
            </button>

            {/* Inline Speaker Mute Toggle */}
            <button
              type="button"
              onClick={toggleAutoRead}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                autoRead ? "text-cyan-400 bg-cyan-950/60" : "text-slate-500 hover:text-slate-300"
              }`}
              title={autoRead ? "Voice Output Enabled" : "Voice Output Muted"}
            >
              {autoRead ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>

            {/* Mic Dictation with dynamic VAD activity indicators */}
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
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title={
                vadState === "speech_detected"
                  ? "⚡ Speech Detected (Auto-sending in 1.1s...)"
                  : vadState === "processing"
                  ? "🧠 Dual-Brain Processing..."
                  : isListening
                  ? "🎙️ Listening... (Speak naturally, auto-submits on pause)"
                  : "Dictate with microphone"
              }
            >
              <Mic className="w-5 h-5" />
              {vadState === "speech_detected" && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              )}
            </button>

            {/* Send Button */}
            <button
              type="button"
              onClick={() => handleSend()}
              disabled={loading || (!input.trim() && !lastSnapshot)}
              className="p-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-bold hover:brightness-110 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
              title="Send Message"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>

      {/* Live Speaking Telepresence Card with Steve's Real Lip Sync */}
      {isSpeaking && (
        <div className="fixed bottom-28 right-6 z-40 p-2 rounded-2xl bg-[#09101d]/95 border border-cyan-500/60 shadow-[0_0_30px_rgba(0,240,255,0.25)] backdrop-blur-xl animate-fade-in flex flex-col items-center">
          <div className="relative w-36 h-44 sm:w-44 sm:h-52 rounded-xl overflow-hidden border border-cyan-400/50 shadow-inner bg-[#050b14]">
            <Steve3DCanvas
              status="speaking"
              audioLevel={voiceAudioLevel}
              emotion={currentEmotion}
              isSpeaking={true}
              className="w-full h-full"
            />
          </div>
          <div className="mt-2 flex items-center space-x-1.5 px-3 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-[10px] font-mono text-cyan-300">
            <Volume2 className="w-3.5 h-3.5 text-cyan-400 animate-bounce" />
            <span>Steve Speaking</span>
          </div>
        </div>
      )}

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
