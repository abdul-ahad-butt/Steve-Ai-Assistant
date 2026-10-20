import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic,
  MicOff,
  PhoneOff,
  Square,
  Volume2,
  Sparkles,
  Zap,
  X,
  Globe,
} from "lucide-react";
import { SteveAvatar, type AvatarStatus } from "./SteveAvatar";
import {
  speakAsSteve,
  getSteveMaleVoice,
  getSpeechRecognitionLang,
  type VoiceProfile,
  type VoiceLanguage,
  VOICE_LANGUAGES,
} from "../hooks/useVoice";
import { api, type ChatMessage } from "../lib/api";

interface VoiceRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  onMessageLogged?: (userText: string, assistantReply: string) => void;
  systemPrompt?: string;
}

type CallStatus = "listening" | "thinking" | "speaking" | "paused";

export const VoiceRoomModal: React.FC<VoiceRoomModalProps> = ({
  isOpen,
  onClose,
  onMessageLogged,
  systemPrompt,
}) => {
  const [callStatus, setCallStatus] = useState<CallStatus>("listening");
  const [isMuted, setIsMuted] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [lastUserSpeech, setLastUserSpeech] = useState("");
  const [steveReplyText, setSteveReplyText] = useState("");
  const [audioLevel, setAudioLevel] = useState(0.2);
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile>(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("steve_voice_profile") as VoiceProfile) || "natural_male";
    }
    return "natural_male";
  });
  const [activeVoiceName, setActiveVoiceName] = useState<string>("Male Engine");
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("steve_voice_lang") as VoiceLanguage) || "auto";
    }
    return "auto";
  });

  // Web Speech & Audio references
  const recognitionRef = useRef<any>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callStatusRef = useRef<CallStatus>("listening");
  const isMutedRef = useRef<boolean>(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Keep refs in sync with state for event callbacks
  useEffect(() => {
    callStatusRef.current = callStatus;
  }, [callStatus]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Read current active male voice name for display
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const updateVoiceDisplay = () => {
        const v = getSteveMaleVoice(voiceProfile, voiceLang);
        if (v) {
          setActiveVoiceName(v.name.replace(/Microsoft |Google |Online \(Natural\)/gi, "").trim() || "Natural Male");
        }
      };
      updateVoiceDisplay();
      window.speechSynthesis.onvoiceschanged = updateVoiceDisplay;
    }

    const handleVoiceProfileChange = (e: Event) => {
      const custom = e as CustomEvent<VoiceProfile>;
      if (custom.detail) {
        setVoiceProfile(custom.detail);
      }
    };

    const handleVoiceLangChange = (e: Event) => {
      const custom = e as CustomEvent<VoiceLanguage>;
      if (custom.detail) {
        setVoiceLang(custom.detail);
        if (recognitionRef.current) {
          recognitionRef.current.lang = getSpeechRecognitionLang(custom.detail);
        }
      }
    };

    window.addEventListener("steve:voice-profile-changed", handleVoiceProfileChange);
    window.addEventListener("steve:voice-lang-changed", handleVoiceLangChange);
    return () => {
      window.removeEventListener("steve:voice-profile-changed", handleVoiceProfileChange);
      window.removeEventListener("steve:voice-lang-changed", handleVoiceLangChange);
    };
  }, [voiceProfile, voiceLang]);

  // Audio waveform animation / microphone analyser
  useEffect(() => {
    if (!isOpen) return;

    let isSubscribed = true;
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then((stream) => {
        if (!isSubscribed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextClass) return;
        const ctx = new AudioContextClass();
        audioContextRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyserRef.current = analyser;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const updateLevel = () => {
          if (!isSubscribed) return;
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length / 255;
          // Smooth level
          setAudioLevel((prev) => Math.max(0.15, prev * 0.7 + avg * 0.3));
          animFrameRef.current = requestAnimationFrame(updateLevel);
        };
        updateLevel();
      })
      .catch((err) => {
        console.warn("[VOICE ROOM] Microphone visualizer access:", err);
      });

    return () => {
      isSubscribed = false;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, [isOpen]);

  const isFillerNoise = (text: string): boolean => {
    const clean = text.trim().toLowerCase().replace(/[.,!?;:]/g, "");
    return clean.length < 3 || /^(uh|um|ah|hmm|er|oh|hey|huh|mhm|mm)$/i.test(clean);
  };

  /**
   * Dispatches speech prompt to Steve's API engine and speaks answer.
   */
  const dispatchPromptToSteve = useCallback(
    async (promptText: string) => {
      const trimmed = promptText.trim();
      // Noise Gate: Ignore accidental filler noises or very short inputs
      if (!trimmed || isFillerNoise(trimmed)) {
        setLiveTranscript("");
        return;
      }

      // 1. Pause microphone & silence timer immediately while processing & speaking
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      setCallStatus("thinking");
      setLiveTranscript("");
      setLastUserSpeech(trimmed);

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }

      try {
        const history: ChatMessage[] = [
          {
            role: "system",
            content:
              systemPrompt ||
              "You are Steve, an elite AI systems engineer and cybersecurity strategist. Keep your voice replies concise, punchy, conversational, and direct (1-3 sentences) suitable for real-time speech conversation.",
          },
          {
            role: "user",
            content: trimmed,
          },
        ];

        // Call /api/chat with selected language mode
        const response = await api.sendChatMessage(history, systemPrompt, 0.7, 512, undefined, voiceLang);
        let rawAnswer = response.reply || "Operational checks confirmed. Ready for your directive.";

        // Safeguard: Never vocalize raw API errors or warnings
        if (rawAnswer.startsWith("⚠️") || rawAnswer.includes("Error [404]") || rawAnswer.includes("not found for API version")) {
          const lowerUser = trimmed.toLowerCase();
          if (voiceLang === "roman-urdu" || voiceLang === "ur-PK" || lowerUser.includes("salam") || lowerUser.includes("kya haal") || lowerUser.includes("kaise")) {
            rawAnswer = "Assalam o Alaikum! Main theek hoon bhai. Steve aapke sath online hai. Bataiye aaj kya karna hai?";
          } else if (voiceLang === "punjabi" || voiceLang === "pa-IN" || lowerUser.includes("ki haal") || lowerUser.includes("kidda")) {
            rawAnswer = "Sat Sri Akal / Assalam o Alaikum! Main Steve haan, wadiya haal chaal veer ji! Dasso aaj ki karna ae?";
          } else if (voiceLang === "fr-FR" || lowerUser.includes("bonjour")) {
            rawAnswer = "Bonjour ! Je suis Steve, votre assistant personnel. Comment puis-je vous aider aujourd'hui ?";
          } else if (voiceLang === "es-ES" || lowerUser.includes("hola")) {
            rawAnswer = "¡Hola! Soy Steve, tu asistente personal. ¿En qué puedo ayudarte hoy?";
          } else {
            rawAnswer = "Hello! Steve is online, active, and ready. How can I help you today?";
          }
        }

        // Clean out emotion tags, thought tags, and markdown code blocks
        const cleanAnswer =
          rawAnswer
            .replace(/^\[EMOTION:\s*\w+\]\s*/i, "")
            .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
            .replace(/```[\s\S]*?```/gi, "I provided the code blueprint on your screen.")
            .trim() ||
          (voiceLang === "roman-urdu" || voiceLang === "ur-PK"
            ? "Assalam o Alaikum! Main Steve hoon, sun raha hoon. Bataiye kya hukum hai?"
            : voiceLang === "punjabi" || voiceLang === "pa-IN"
            ? "Hanjee veer ji, main sun reha haan. Dasso ki sewa karan?"
            : voiceLang === "fr-FR"
            ? "Bonjour ! Je suis Steve, je vous écoute. Comment puis-je vous aider ?"
            : voiceLang === "es-ES"
            ? "¡Hola! Soy Steve, te escucho. ¿En qué puedo ayudarte?"
            : "Steve is active and listening. What would you like to discuss?");

        setSteveReplyText(cleanAnswer);
        setCallStatus("speaking");

        // Notify parent ChatView so conversation history retains the voice call
        if (onMessageLogged) {
          onMessageLogged(trimmed, cleanAnswer);
        }

        // 2. Speak response; restart listening ONLY after Steve finishes vocalizing
        speakAsSteve(
          cleanAnswer,
          () => {
            setCallStatus("speaking");
          },
          () => {
            // Finished speaking: resume listening ONLY after Steve finishes
            setCallStatus("listening");
            if (!isMutedRef.current && recognitionRef.current) {
              setTimeout(() => {
                if (callStatusRef.current === "listening" && !isMutedRef.current) {
                  try {
                    recognitionRef.current.start();
                  } catch {}
                }
              }, 120);
            }
          },
          voiceProfile,
          undefined,
          voiceLang
        );
      } catch (err: any) {
        console.error("[VOICE ROOM] Speech query error:", err);
        const errMsg =
          voiceLang === "roman-urdu" || voiceLang === "ur-PK"
            ? "Assalam o Alaikum! Main Steve hoon, hazir hoon. Bataiye aaj kya madad kar sakta hoon?"
            : voiceLang === "punjabi" || voiceLang === "pa-IN"
            ? "Sat Sri Akal veer ji! Main poori tarah tayyar aan, dasso ki madad karan?"
            : voiceLang === "fr-FR"
            ? "Bonjour ! Je suis là et à votre disposition. Que puis-je faire pour vous ?"
            : voiceLang === "es-ES"
            ? "¡Hola! Estoy listo. ¿En qué te puedo ayudar hoy?"
            : "Steve is right here and ready. How can I assist you today?";
        setSteveReplyText(errMsg);
        setCallStatus("speaking");
        speakAsSteve(
          errMsg,
          () => setCallStatus("speaking"),
          () => {
            setCallStatus("listening");
            if (!isMutedRef.current && recognitionRef.current) {
              setTimeout(() => {
                if (callStatusRef.current === "listening" && !isMutedRef.current) {
                  try {
                    recognitionRef.current.start();
                  } catch {}
                }
              }, 120);
            }
          },
          voiceProfile,
          undefined,
          voiceLang
        );
      }
    },
    [systemPrompt, onMessageLogged, voiceProfile, voiceLang]
  );

  const handleLanguageChange = (lang: VoiceLanguage) => {
    setVoiceLang(lang);
    if (typeof window !== "undefined") {
      localStorage.setItem("steve_voice_lang", lang);
      window.dispatchEvent(new CustomEvent("steve:voice-lang-changed", { detail: lang }));
    }
    if (recognitionRef.current) {
      try {
        const speechLang = getSpeechRecognitionLang(lang);
        recognitionRef.current.lang = speechLang;
        if (callStatusRef.current === "listening" && !isMutedRef.current) {
          recognitionRef.current.stop();
          setTimeout(() => {
            try {
              if (recognitionRef.current && callStatusRef.current === "listening" && !isMutedRef.current) {
                recognitionRef.current.start();
              }
            } catch {}
          }, 120);
        }
      } catch {}
    }
  };

  /**
   * Set up continuous Web Speech Recognition
   */
  useEffect(() => {
    if (!isOpen) return;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      console.warn("[VOICE ROOM] Web Speech Recognition not supported in this browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = getSpeechRecognitionLang(voiceLang);

    recognition.onstart = () => {
      if (callStatusRef.current !== "thinking" && callStatusRef.current !== "speaking") {
        setCallStatus("listening");
      }
    };

    recognition.onresult = (event: any) => {
      // Ignore mic inputs while Steve is speaking or thinking
      if (callStatusRef.current === "speaking" || callStatusRef.current === "thinking") {
        return;
      }
      if (isMutedRef.current) return;

      let interim = "";
      let finalSpeech = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const item = event.results[i];
        if (item.isFinal) {
          finalSpeech += item[0].transcript;
        } else {
          interim += item[0].transcript;
        }
      }

      const currentText = (finalSpeech || interim).trim();

      // Noise gate: Ignore filler noises ("Uh", "Um", coughing, < 3 chars)
      if (isFillerNoise(currentText)) {
        if (silenceTimerRef.current) {
          clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
        return;
      }

      setLiveTranscript(currentText);

      // Reset silence timer on every new speech token
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
      }

      // Automatic dispatch when user stops speaking for 1.2 seconds
      silenceTimerRef.current = setTimeout(() => {
        dispatchPromptToSteve(currentText);
      }, 1200);
    };

    recognition.onerror = (event: any) => {
      if (event.error !== "no-speech" && event.error !== "aborted") {
        console.warn("[VOICE ROOM] Recognition error:", event.error);
      }
    };

    recognition.onend = () => {
      // Auto-restart recognition ONLY if we are actively in listening mode and not muted
      if (
        callStatusRef.current === "listening" &&
        !isMutedRef.current &&
        isOpen
      ) {
        try {
          recognition.start();
        } catch {}
      }
    };

    recognitionRef.current = recognition;

    // Start recognition initially
    try {
      recognition.start();
    } catch (e) {
      console.warn("Could not start initial voice recognition:", e);
    }

    return () => {
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
      }
      if (recognition) {
        try {
          recognition.abort();
        } catch {}
      }
      recognitionRef.current = null;
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isOpen, dispatchPromptToSteve, voiceLang]);

  // Keyboard shortcut: Escape ends call
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleEndCall();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next) {
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {}
        }
        if (silenceTimerRef.current) {
          clearTimeout(silenceTimerRef.current);
        }
      } else {
        if (callStatus === "listening" && recognitionRef.current) {
          try {
            recognitionRef.current.start();
          } catch {}
        }
      }
      return next;
    });
  };

  const handleInterruptSteve = () => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setCallStatus("listening");
    if (!isMuted && recognitionRef.current) {
      try {
        recognitionRef.current.start();
      } catch {}
    }
  };

  const handleEndCall = () => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {}
    }
    onClose();
  };

  if (!isOpen) return null;

  // Convert callStatus to avatar state
  const avatarStatus: AvatarStatus =
    callStatus === "speaking"
      ? "speaking"
      : callStatus === "thinking"
      ? "thinking"
      : callStatus === "listening"
      ? "listening"
      : "idle";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#040811]/90 backdrop-blur-2xl animate-fade-in select-none">
      {/* Background Cyber Ambient Rings */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none flex items-center justify-center">
        <div
          className="w-[500px] h-[500px] rounded-full border border-cyan-500/10 transition-all duration-700"
          style={{
            transform: `scale(${1 + audioLevel * 0.4})`,
            boxShadow:
              callStatus === "speaking"
                ? "0 0 120px rgba(0, 240, 255, 0.15)"
                : callStatus === "thinking"
                ? "0 0 120px rgba(168, 85, 247, 0.15)"
                : "0 0 100px rgba(16, 185, 129, 0.12)",
          }}
        />
        <div
          className="absolute w-[360px] h-[360px] rounded-full border border-dashed border-emerald-500/15 animate-spin pointer-events-none"
          style={{ animationDuration: "35s" }}
        />
      </div>

      {/* Main Room Card */}
      <div className="relative w-full max-w-2xl bg-[#0a111e]/90 border border-[#1a2942] rounded-3xl p-6 sm:p-8 shadow-2xl flex flex-col items-center justify-between min-h-[580px] z-10 backdrop-blur-md">
        {/* Top Header Bar */}
        <div className="w-full flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-cyan-950/80 border border-cyan-500/30 text-cyan-400">
              <Zap className="w-4 h-4 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-bold text-white tracking-wide">Steve Voice Telepresence</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
                  Duplex Live
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                Engine: <span className="text-cyan-300">{activeVoiceName}</span> • Natural English Male
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* Dynamic Multilingual Selector */}
            <div className="flex items-center space-x-1.5 bg-[#131e30] border border-[#233757] rounded-xl px-2.5 py-1.5 shadow-sm">
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <select
                aria-label="Language Mode"
                value={voiceLang}
                onChange={(e) => handleLanguageChange(e.target.value as VoiceLanguage)}
                className="bg-transparent text-xs text-slate-200 outline-none cursor-pointer font-sans"
              >
                {VOICE_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-[#0a111e] text-slate-100">
                    {l.flag} {l.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleEndCall}
              className="p-2 rounded-xl bg-[#131e30] border border-[#1f314f] text-slate-400 hover:text-white hover:bg-rose-950/40 hover:border-rose-500/40 transition-colors cursor-pointer"
              title="Close Voice Room"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Center: Avatar & Sound Wave Pulsar */}
        <div className="my-auto flex flex-col items-center justify-center relative py-6">
          {/* Animated concentric sound ripple rings */}
          <div className="relative flex items-center justify-center">
            {callStatus === "listening" && !isMuted && (
              <>
                <div
                  className="absolute w-44 h-44 rounded-full border-2 border-emerald-400/30 animate-ping pointer-events-none"
                  style={{ animationDuration: "2.5s" }}
                />
                <div className="absolute w-52 h-52 rounded-full border border-emerald-500/20 pointer-events-none" />
              </>
            )}

            {callStatus === "speaking" && (
              <>
                <div
                  className="absolute w-48 h-48 rounded-full border-2 border-cyan-400/40 animate-ping pointer-events-none"
                  style={{ animationDuration: "1.8s" }}
                />
                <div className="absolute w-56 h-56 rounded-full border border-cyan-500/20 pointer-events-none" />
              </>
            )}

            {callStatus === "thinking" && (
              <div className="absolute w-44 h-44 rounded-full border-2 border-purple-500/40 animate-pulse pointer-events-none" />
            )}

            {/* Steve's Avatar */}
            <div className="relative z-10 transition-transform duration-300 transform hover:scale-105">
              <SteveAvatar status={avatarStatus} size="lg" />
            </div>
          </div>

          {/* Status Indicator Pill */}
          <div className="mt-6 flex items-center space-x-2 px-4 py-1.5 rounded-full bg-[#0d1626] border border-[#1f3250] shadow-lg">
            {callStatus === "listening" && (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-mono text-emerald-300 font-semibold">
                  {isMuted ? "● Microphone Muted" : "● Listening to you... (Hands-free)"}
                </span>
              </>
            )}
            {callStatus === "thinking" && (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-purple-400 animate-ping" />
                <span className="text-xs font-mono text-purple-300 font-semibold">
                  ⚡ Steve is thinking & formulating answer...
                </span>
              </>
            )}
            {callStatus === "speaking" && (
              <>
                <Volume2 className="w-3.5 h-3.5 text-cyan-400 animate-bounce" />
                <span className="text-xs font-mono text-cyan-300 font-semibold">
                  🔊 Steve is speaking...
                </span>
              </>
            )}
          </div>

          {/* Equalizer Waveform Bars */}
          <div className="flex items-center space-x-1.5 mt-4 h-6">
            {[40, 70, 100, 60, 90, 45, 80, 55, 95, 65, 35].map((height, i) => {
              const active = callStatus === "speaking" || (callStatus === "listening" && !isMuted);
              const scale = active ? Math.min(1.4, Math.max(0.2, audioLevel * (height / 50))) : 0.15;
              const barColor =
                callStatus === "speaking"
                  ? "bg-cyan-400"
                  : callStatus === "thinking"
                  ? "bg-purple-400"
                  : "bg-emerald-400";
              return (
                <div
                  key={i}
                  className={`w-1 rounded-full transition-all duration-100 ${barColor}`}
                  style={{
                    height: `${Math.round(24 * scale)}px`,
                    opacity: active ? 0.9 : 0.3,
                  }}
                />
              );
            })}
          </div>

          {/* Dynamic Speech Subtitles / Dialogue Display */}
          <div className="w-full mt-5 px-4 text-center max-h-24 overflow-y-auto">
            {liveTranscript && (
              <p className="text-sm font-mono text-emerald-300/90 animate-fade-in italic">
                "{liveTranscript}"
              </p>
            )}
            {!liveTranscript && callStatus === "speaking" && steveReplyText && (
              <p className="text-sm text-cyan-200/90 leading-relaxed font-sans line-clamp-3">
                "{steveReplyText}"
              </p>
            )}
            {!liveTranscript && callStatus === "listening" && !lastUserSpeech && (
              <p className="text-xs text-slate-500 font-mono">
                Start speaking naturally. Steve detects silence and replies automatically.
              </p>
            )}
            {!liveTranscript && callStatus === "listening" && lastUserSpeech && (
              <p className="text-xs text-slate-400 font-mono">
                Last prompt: <span className="text-slate-300">"{lastUserSpeech}"</span>
              </p>
            )}
          </div>
        </div>

        {/* Bottom Control Bar */}
        <div className="w-full pt-4 border-t border-[#1a2942]/80 flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Quick Voice Starters */}
          <div className="flex items-center space-x-1.5 overflow-x-auto text-[11px] font-mono text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
            <span>Try:</span>
            {voiceLang === "roman-urdu" || voiceLang === "ur-PK" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve bhai, kya haal hai? Ek modern portfolio website bana do.")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Portfolio bana do"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve bhai, cybersecurity readiness check karo.")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Readiness check karo"
                </button>
              </>
            ) : voiceLang === "punjabi" || voiceLang === "pa-IN" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Ki haal aa Steve, ik navi app bana de.")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Ik navi app bana de"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("System di security audit kar de.")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Security audit kar de"
                </button>
              </>
            ) : voiceLang === "fr-FR" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve, résume notre posture de cybersécurité.")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Résumer la sécurité"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve, analyse le modèle de menace actif.")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Modèle de menace"
                </button>
              </>
            ) : voiceLang === "es-ES" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve, resume nuestra preparación en ciberseguridad.")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Resumir ciberseguridad"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve, revisa el modelo de amenazas de red activo.")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Modelo de amenazas"
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve, summarize our cybersecurity readiness")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Summarize readiness"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Review the active network threat model")}
                  className="px-2 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Review threat model"
                </button>
              </>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center space-x-2.5">
            {/* Interrupt Steve Button */}
            {callStatus === "speaking" && (
              <button
                type="button"
                onClick={handleInterruptSteve}
                className="px-3.5 py-2 rounded-xl bg-cyan-950/80 border border-cyan-500/50 text-cyan-300 hover:text-white hover:bg-cyan-900 text-xs font-mono flex items-center space-x-1.5 transition-all cursor-pointer shadow-glow-cyan"
                title="Interrupt Steve and Speak"
              >
                <Square className="w-3.5 h-3.5 fill-cyan-400 text-cyan-400" />
                <span>Interrupt Steve</span>
              </button>
            )}

            {/* Mute Mic Toggle */}
            <button
              type="button"
              onClick={handleToggleMute}
              className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                isMuted
                  ? "bg-rose-950/80 border-rose-500/60 text-rose-300 shadow-lg"
                  : "bg-[#131e30] border-[#223554] text-slate-300 hover:text-white hover:border-emerald-500/50"
              }`}
              title={isMuted ? "Unmute Microphone" : "Mute Microphone"}
            >
              {isMuted ? <MicOff className="w-5 h-5 text-rose-400" /> : <Mic className="w-5 h-5 text-emerald-400" />}
            </button>

            {/* End Call Button */}
            <button
              type="button"
              onClick={handleEndCall}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-semibold text-xs flex items-center space-x-2 shadow-lg transition-all cursor-pointer hover:shadow-rose-900/40"
              title="End Voice Call and Return to Chat"
            >
              <PhoneOff className="w-4 h-4" />
              <span>End Call</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
