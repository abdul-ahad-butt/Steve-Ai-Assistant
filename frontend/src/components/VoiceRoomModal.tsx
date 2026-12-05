import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic,
  MicOff,
  PhoneOff,
  Square,
  Volume2,
  Sparkles,
  X,
  Globe,
  Camera,
  CameraOff,
  Eye,
} from "lucide-react";
import { SteveAvatar, type AvatarStatus } from "./SteveAvatar";
import {
  speakAsSteve,
  stopSpeaking,
  getSpeechRecognitionLang,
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
  const [lastBrainProvider, setLastBrainProvider] = useState<string>("consensus");
  const [isMuted, setIsMuted] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [lastUserSpeech, setLastUserSpeech] = useState("");
  const [steveReplyText, setSteveReplyText] = useState("");
  const [audioLevel, setAudioLevel] = useState(0.2);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraPermissionError, setCameraPermissionError] = useState<string | null>(null);

  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("steve_voice_lang") as VoiceLanguage) || "auto";
    }
    return "auto";
  });

  // Web Speech, Audio, and Video references
  const recognitionRef = useRef<any>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callStatusRef = useRef<CallStatus>("listening");
  const isMutedRef = useRef<boolean>(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const isOpenRef = useRef<boolean>(isOpen);

  // Live Camera Co-Presence references
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraPendingRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Active call & recognition restart control flags
  const isCallActiveRef = useRef<boolean>(isOpen);
  const shouldRestartRecognitionRef = useRef<boolean>(false);

  // Cleanly shut off camera hardware tracks and release webcam light
  const disableCamera = useCallback(() => {
    cameraPendingRef.current = false;
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => {
        track.enabled = false;
        track.stop();
      });
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setCameraPermissionError(null);
  }, []);

  // Safe mutex-protected camera activator preventing duplicate concurrent getUserMedia calls
  const enableCamera = useCallback(async () => {
    if (cameraPendingRef.current) return;
    if (cameraStreamRef.current && cameraStreamRef.current.active) {
      setCameraPermissionError(null);
      setIsCameraActive(true);
      if (videoRef.current && videoRef.current.srcObject !== cameraStreamRef.current) {
        videoRef.current.srcObject = cameraStreamRef.current;
        videoRef.current.play().catch(() => {});
      }
      return;
    }

    cameraPendingRef.current = true;
    setCameraPermissionError(null);

    // Yield any background camera locks (e.g. VisionFeed in main chat)
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("steve:request-camera-release"));
    }
    await new Promise((resolve) => setTimeout(resolve, 80));

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 24 },
          facingMode: "user",
        },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setIsCameraActive(true);
      setCameraPermissionError(null);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      console.warn("[VOICE ROOM] Camera access note:", err?.name || err);
      // Only set error if no active stream exists and don't block voice
      if (!cameraStreamRef.current?.active) {
        setIsCameraActive(false);
        if (err?.name !== "AbortError" && err?.name !== "NotReadableError") {
          setCameraPermissionError("Camera is busy or permission was declined.");
        }
      }
    } finally {
      cameraPendingRef.current = false;
    }
  }, []);

  // Hard teardown function that terminates all voice recognition, mic/camera tracks, and synthesis
  const terminateAllVoiceAndMedia = useCallback(() => {
    isCallActiveRef.current = false;
    shouldRestartRecognitionRef.current = false;
    isOpenRef.current = false;

    // 1. Clear any active debounce/silence timers
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    // 2. Detach all SpeechRecognition handlers FIRST before stopping to prevent restart loops
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      rec.onresult = null;
      rec.onend = null;
      rec.onerror = null;
      rec.onstart = null;
      try { rec.abort(); } catch {}
      try { rec.stop(); } catch {}
      recognitionRef.current = null;
    }

    // 3. Completely shut off camera hardware light
    disableCamera();

    // 4. Stop microphone MediaStream tracks so browser recording indicator shuts off
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        track.enabled = false;
        track.stop();
      });
      mediaStreamRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    setIsCameraActive(false);

    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }

    // 4. Terminate any ongoing speech synthesis
    stopSpeaking();
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }, [disableCamera]);

  const handleEndCall = useCallback(() => {
    terminateAllVoiceAndMedia();
    onClose();
  }, [terminateAllVoiceAndMedia, onClose]);

  // Synchronize open state and teardown on unmount / modal close
  useEffect(() => {
    let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
    if (isOpen) {
      isOpenRef.current = true;
      isCallActiveRef.current = true;
      shouldRestartRecognitionRef.current = true;
    } else {
      cleanupTimer = setTimeout(() => {
        terminateAllVoiceAndMedia();
      }, 0);
    }
    return () => {
      if (cleanupTimer) clearTimeout(cleanupTimer);
      terminateAllVoiceAndMedia();
    };
  }, [isOpen, terminateAllVoiceAndMedia]);

  useEffect(() => {
    callStatusRef.current = callStatus;
  }, [callStatus]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Audio visualizer / microphone analyser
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
        let analyser: AnalyserNode | null = null;
        try {
          const ctx = new AudioContextClass();
          audioContextRef.current = ctx;
          analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          analyserRef.current = analyser;
          const source = ctx.createMediaStreamSource(stream);
          source.connect(analyser);
        } catch (audioCtxErr) {
          console.warn("[VOICE ROOM] Microphone AudioContext init note:", audioCtxErr);
        }

        try {
          if (typeof MediaRecorder !== "undefined") {
            let mimeType = "audio/webm;codecs=opus";
            if (!MediaRecorder.isTypeSupported(mimeType)) {
              if (MediaRecorder.isTypeSupported("audio/webm")) {
                mimeType = "audio/webm";
              } else if (MediaRecorder.isTypeSupported("audio/mp4")) {
                mimeType = "audio/mp4";
              } else if (MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")) {
                mimeType = "audio/ogg;codecs=opus";
              } else if (MediaRecorder.isTypeSupported("audio/ogg")) {
                mimeType = "audio/ogg";
              } else {
                mimeType = "";
              }
            }
            const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
            recorder.ondataavailable = (e) => {
              if (e.data && e.data.size > 0) {
                audioChunksRef.current.push(e.data);
                if (audioChunksRef.current.length > 50) {
                  audioChunksRef.current = audioChunksRef.current.slice(-35);
                }
              }
            };
            recorder.start(250);
            mediaRecorderRef.current = recorder;
          }
        } catch (recErr) {
          console.warn("[VOICE ROOM] MediaRecorder setup:", recErr);
        }

        const dataArray = analyser ? new Uint8Array(analyser.frequencyBinCount) : new Uint8Array(32);
        let liveNeuralLevel = 0;

        const onLiveLevel = (e: Event) => {
          const custom = e as CustomEvent<number>;
          if (typeof custom.detail === "number") {
            liveNeuralLevel = custom.detail;
          }
        };
        window.addEventListener("steve:live-audio-level", onLiveLevel);

        const updateLevel = () => {
          if (!isSubscribed) return;
          if (callStatusRef.current === "speaking") {
            // Direct Web Audio AnalyserNode neural voice amplitude
            setAudioLevel(Math.max(0.12, liveNeuralLevel));
          } else if (analyser) {
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              sum += dataArray[i];
            }
            const avg = sum / dataArray.length / 255;
            setAudioLevel((prev) => Math.max(0.12, prev * 0.7 + avg * 0.3));
          }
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
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      mediaRecorderRef.current = null;
      audioChunksRef.current = [];
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, [isOpen]);

  // Toggle Live Webcam Co-Presence
  const toggleCamera = () => {
    if (isCameraActive || (cameraStreamRef.current && cameraStreamRef.current.active)) {
      disableCamera();
    } else {
      enableCamera();
    }
  };

  // Capture compact JPEG frame from user's live video stream
  const captureCameraFrameBase64 = (): string | null => {
    if (!cameraStreamRef.current || !videoRef.current) return null;
    try {
      const video = videoRef.current;
      if (video.videoWidth === 0 || video.videoHeight === 0) return null;
      const canvas = canvasRef.current || document.createElement("canvas");
      const targetWidth = Math.min(640, video.videoWidth);
      const targetHeight = Math.round((targetWidth / video.videoWidth) * video.videoHeight);
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
      return canvas.toDataURL("image/jpeg", 0.6);
    } catch {
      return null;
    }
  };

  const getRecordedAudioBase64 = async (): Promise<{ base64: string; mimeType: string } | null> => {
    if (!audioChunksRef.current || audioChunksRef.current.length === 0) return null;
    const mimeType = mediaRecorderRef.current?.mimeType || "audio/webm";
    const blob = new Blob(audioChunksRef.current, { type: mimeType });
    if (blob.size < 500) return null;

    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = reader.result as string;
        const base64 = dataUrl.split(",")[1] || "";
        resolve({ base64, mimeType });
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  };

  const isFillerNoise = (text: string): boolean => {
    const clean = text.trim().toLowerCase().replace(/[.,!?;:]/g, "");
    return clean.length < 3 || /^(uh|um|ah|hmm|er|oh|hey|huh|mhm|mm)$/i.test(clean);
  };

  const handleLanguageChange = useCallback((lang: VoiceLanguage) => {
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
  }, []);

  /**
   * Dispatches speech prompt and live camera snapshot to Steve
   */
  const dispatchPromptToSteve = useCallback(
    async (promptText: string) => {
      if (!isOpenRef.current) return;
      const trimmed = (promptText || "").trim();

      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }

      if (trimmed && isFillerNoise(trimmed)) {
        setLiveTranscript("");
        return;
      }

      let audioData: { base64: string; mimeType: string } | null = null;
      if (!trimmed) {
        audioData = await getRecordedAudioBase64();
        if (!isOpenRef.current) return;
        if (!audioData) {
          setLiveTranscript("");
          return;
        }
      }

      // Capture camera snapshot if camera is active
      const cameraSnapshot = isCameraActive ? captureCameraFrameBase64() : null;

      setCallStatus("thinking");
      setLiveTranscript("");
      if (trimmed) {
        setLastUserSpeech(trimmed);
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }

      let answered = false;
      let userPromptToDisplay = trimmed;
      let finalReply = "";
      let finalSpoken = "";

      // 1. Multilingual ASR: When in Auto mode (or if Web Speech didn't capture text), route audio blob through Whisper transcribeVoice
      const hasSpeechApi =
        typeof window !== "undefined" &&
        Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

      const mapBackendLangToUi = (code?: string): VoiceLanguage | null => {
        if (!code) return null;
        const c = code.toLowerCase();
        if (c === "auto") return "auto";
        if (c === "ur" || c === "ur-pk") return "ur-PK";
        if (c === "roman_ur" || c === "roman-urdu" || c === "code_switch") return "roman-urdu";
        if (c === "hi" || c === "hi-in") return "hi-IN";
        if (c === "en" || c.startsWith("en-")) return "en-US";
        if (c === "roman_pa" || c === "punjabi") return "punjabi";
        if (c === "es" || c === "es-es") return "es-ES";
        if (c === "fr" || c === "fr-fr") return "fr-FR";
        if (c === "ar" || c === "ar-sa") return "ar-SA";
        return null;
      };

      let effectiveReplyLang: VoiceLanguage = voiceLang;
      if (audioData && isOpenRef.current && (voiceLang === "auto" || !trimmed || !hasSpeechApi)) {
        try {
          const activeVoiceSid = localStorage.getItem("steve_active_session_id") || undefined;
          const transcribeRes = await api.transcribeVoice(audioData.base64, audioData.mimeType, voiceLang, activeVoiceSid);
          if (isOpenRef.current && transcribeRes && transcribeRes.transcript && !transcribeRes.skipped) {
            userPromptToDisplay = transcribeRes.transcript;
            if ((transcribeRes as any).languageChanged && (transcribeRes as any).sessionPreferredLanguage) {
              const mapped = mapBackendLangToUi((transcribeRes as any).sessionPreferredLanguage);
              if (mapped) {
                effectiveReplyLang = mapped;
                handleLanguageChange(mapped);
              }
            } else if ((transcribeRes as any).detectedLanguage && voiceLang === "auto") {
              const detectedMapped = mapBackendLangToUi((transcribeRes as any).detectedLanguage);
              if (detectedMapped) effectiveReplyLang = detectedMapped;
            }
            if (transcribeRes.reply) {
              finalReply = transcribeRes.reply;
              finalSpoken = transcribeRes.spokenReply || transcribeRes.reply;
              answered = true;
            }
            if (transcribeRes.toolExecutions) {
              const builderTool = transcribeRes.toolExecutions.find((t: any) => t.tool === "send_to_app_builder" && t.output?.files);
              if (builderTool) {
                window.dispatchEvent(new CustomEvent("steve:load-app-builder-project", {
                  detail: {
                    files: builderTool.output.files,
                    name: builderTool.output.projectName,
                    projectId: builderTool.output.projectId,
                  }
                }));
              }
            }
          }
        } catch {
          // Handled gracefully without console noise
        }
      }

      if (!isOpenRef.current) return;

      // 2. Chat with text and attached camera snapshot
      if (!answered && isOpenRef.current) {
        const textToQuery = trimmed || "Hello Steve";
        userPromptToDisplay = textToQuery;
        try {
          const defaultDirective =
            "You are Steve—a real, warm, calm, and brilliant human-like personal partner and supercomputing mastermind. Keep your voice replies concise, punchy, conversational, and direct (1-3 sentences) suitable for real-time speech conversation. If Roman Urdu or Punjabi, reply in fluent Roman script. If a camera frame is attached, naturally acknowledge what you see face-to-face.";
          const history: ChatMessage[] = [
            {
              role: "system",
              content: systemPrompt || defaultDirective,
            },
            {
              role: "user",
              content: textToQuery,
              image: cameraSnapshot || undefined,
            },
          ];

          const activeSessionId = localStorage.getItem("steve_active_session_id") || undefined;
          const response = await api.sendChatMessage(
            history,
            systemPrompt,
            0.7,
            512,
            cameraSnapshot || undefined,
            voiceLang,
            activeSessionId
          );
          if (isOpenRef.current) {
            if ((response as any).languageChanged && (response as any).sessionPreferredLanguage) {
              const mapped = mapBackendLangToUi((response as any).sessionPreferredLanguage);
              if (mapped) {
                effectiveReplyLang = mapped;
                handleLanguageChange(mapped);
              }
            } else if ((response as any).detectedLanguage && voiceLang === "auto") {
              const detectedMapped = mapBackendLangToUi((response as any).detectedLanguage);
              if (detectedMapped) effectiveReplyLang = detectedMapped;
            }
            finalReply = response.reply || "Operational checks confirmed. Ready for your directive.";
            finalSpoken = response.spokenReply || finalReply;
            answered = true;
            if (response.brainProvider) {
              setLastBrainProvider(response.brainProvider);
            }
            if (response.toolExecutions) {
              const builderTool = response.toolExecutions.find((t: any) => t.tool === "send_to_app_builder" && t.output?.files);
              if (builderTool) {
                window.dispatchEvent(new CustomEvent("steve:load-app-builder-project", {
                  detail: {
                    files: builderTool.output.files,
                    name: builderTool.output.projectName,
                    projectId: builderTool.output.projectId,
                  }
                }));
              }
            }
          }
        } catch (chatErr) {
          console.error("[VOICE ROOM] Chat fallback error:", chatErr);
        }
      }

      if (!isOpenRef.current) return;

      audioChunksRef.current = [];

      // Safe persona fallbacks matching voice-preview.mp3
      if (!finalReply) {
        const isUrduLang = voiceLang === "roman-urdu" || voiceLang === "ur-PK";
        const isPunjabiLang = voiceLang === "punjabi" || voiceLang === "pa-IN";
        const isFrenchLang = voiceLang === "fr-FR";
        const isSpanishLang = voiceLang === "es-ES";

        if (isUrduLang) {
          finalReply = "Walaikum Assalam / Hello! Main Steve hoon. Aaj kis project ya issue pe baat karni hai?";
          finalSpoken = finalReply;
        } else if (isPunjabiLang) {
          finalReply = "Sat Sri Akal! Main Steve haan. Dasso aaj kis project te kamm kariye?";
          finalSpoken = finalReply;
        } else if (isFrenchLang) {
          finalReply = "Bonjour ! Je suis Steve, votre assistant personnel. Sur quoi travaillons-nous aujourd'hui ?";
          finalSpoken = finalReply;
        } else if (isSpanishLang) {
          finalReply = "¡Hola! Soy Steve, tu asistente e ingeniero personal. ¿En qué proyecto o tarea trabajamos hoy?";
          finalSpoken = finalReply;
        } else {
          finalReply = "Hello! I'm Steve, your personal assistant and engineer. How can I help you today?";
          finalSpoken = finalReply;
        }
      }

      const cleanAnswer = finalReply
        .replace(/^\[EMOTION:\s*\w+\]\s*/i, "")
        .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
        .replace(/```[\s\S]*?```/gi, "I provided the blueprint on your screen.")
        .trim();

      const rawSpoken = (finalSpoken || cleanAnswer)
        .replace(/^\[EMOTION:\s*\w+\]\s*/i, "")
        .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
        .replace(/```[\s\S]*?```/gi, "I provided the blueprint on your screen.")
        .trim();

      const cleanSpoken = rawSpoken || cleanAnswer;
      const displayedAnswer = cleanAnswer;

      setLastUserSpeech(userPromptToDisplay);
      setSteveReplyText(displayedAnswer);
      setCallStatus("speaking");

      if (onMessageLogged) {
        onMessageLogged(userPromptToDisplay, displayedAnswer);
      }

      // Vocalize using Steve Signature Multilingual Male Voice
      speakAsSteve(
        cleanSpoken,
        effectiveReplyLang,
        (viseme) => {
          if (isOpenRef.current) {
            setAudioLevel(viseme.audioLevel);
          }
        },
        () => {
          if (isOpenRef.current) setCallStatus("speaking");
        },
        () => {
          if (!isOpenRef.current) return;
          setCallStatus("listening");
          audioChunksRef.current = [];
          if (!isMutedRef.current && recognitionRef.current) {
            setTimeout(() => {
              if (isOpenRef.current && callStatusRef.current === "listening" && !isMutedRef.current) {
                try {
                  recognitionRef.current.start();
                } catch {}
              }
            }, 120);
          }
        }
      );
    },
    [systemPrompt, onMessageLogged, voiceLang, isCameraActive, handleLanguageChange]
  );

  // Set up continuous Web Speech Recognition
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
      if (callStatusRef.current === "speaking" || callStatusRef.current === "thinking") {
        return;
      }
      if (isMutedRef.current || !isOpenRef.current) return;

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

      const finalTrimmed = finalSpeech.trim();
      const interimTrimmed = interim.trim();
      const currentText = (finalTrimmed ? `${finalTrimmed} ${interimTrimmed}` : interimTrimmed).trim() || finalTrimmed;

      // 1,100ms Voice Activity Detection (VAD) silence auto-stop & auto-dispatch
      if (currentText && currentText.length >= 2) {
        setLiveTranscript(currentText);
        if (silenceTimerRef.current) {
          clearTimeout(silenceTimerRef.current);
        }
        silenceTimerRef.current = setTimeout(() => {
          if (isOpenRef.current && callStatusRef.current === "listening") {
            dispatchPromptToSteve(currentText);
          }
        }, 1100);
      }
    };

    recognition.onerror = (event: any) => {
      if (event.error !== "no-speech" && event.error !== "aborted") {
        console.warn("[VOICE ROOM] Recognition error:", event.error);
      }
    };

    recognition.onend = () => {
      if (!isCallActiveRef.current || !shouldRestartRecognitionRef.current || !isOpenRef.current) {
        return;
      }
      if (callStatusRef.current === "listening" && !isMutedRef.current) {
        try {
          recognition.start();
        } catch {}
      }
    };

    recognitionRef.current = recognition;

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

  // Escape key to end call
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleEndCall();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleEndCall]);

  const handleMicClick = () => {
    if (callStatus === "speaking" || callStatus === "thinking") return;
    if (callStatus === "listening") {
      if (liveTranscript.trim() || (audioChunksRef.current && audioChunksRef.current.length > 2)) {
        dispatchPromptToSteve(liveTranscript);
        return;
      }
    }
    handleToggleMute();
  };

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

  if (!isOpen) return null;

  const avatarStatus: AvatarStatus =
    callStatus === "speaking"
      ? "speaking"
      : callStatus === "thinking"
      ? "thinking"
      : callStatus === "listening"
      ? "listening"
      : "idle";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#030712]/92 backdrop-blur-2xl animate-fade-in select-none">
      {/* Background Cyber Ambient Pulsar Rings */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none flex items-center justify-center">
        <div
          className="w-[600px] h-[600px] rounded-full border border-cyan-500/10 transition-all duration-700"
          style={{
            transform: `scale(${1 + audioLevel * 0.4})`,
            boxShadow:
              callStatus === "speaking"
                ? "0 0 140px rgba(0, 240, 255, 0.18)"
                : callStatus === "thinking"
                ? "0 0 140px rgba(168, 85, 247, 0.18)"
                : "0 0 120px rgba(16, 185, 129, 0.14)",
          }}
        />
        <div
          className="absolute w-[420px] h-[420px] rounded-full border border-dashed border-emerald-500/15 animate-spin pointer-events-none"
          style={{ animationDuration: "35s" }}
        />
      </div>

      {/* Main 3D Telepresence Studio Card */}
      <div className="relative w-full max-w-4xl bg-[#09101d]/95 border border-[#1b2b46] rounded-3xl p-5 sm:p-7 shadow-2xl flex flex-col items-center justify-between min-h-[640px] max-h-[92vh] z-10 backdrop-blur-xl overflow-hidden">
        {/* Top Header Bar */}
        <div className="w-full flex items-center justify-between pb-3 border-b border-[#16233a]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl overflow-hidden border border-cyan-400/50 bg-[#060913] shrink-0 shadow-[0_0_12px_rgba(0,240,255,0.25)]">
              <img
                src="/steve/steve_portrait.png"
                alt="Steve Portrait"
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap sm:flex-nowrap">
                <h3 className="text-sm font-bold text-white tracking-wide whitespace-nowrap">Steve 3D Face-to-Face Studio</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 whitespace-nowrap shrink-0">
                  Duplex Co-Presence
                </span>
                {lastBrainProvider.includes("consensus") ? (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 flex items-center space-x-1 shadow-glow-cyan whitespace-nowrap shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                    <span>🧠 DUAL CONSENSUS</span>
                  </span>
                ) : lastBrainProvider.includes("colab") ? (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-950/80 border border-purple-500/40 text-purple-300 flex items-center space-x-1 whitespace-nowrap shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
                    <span>🧠 COLAB QWYTHOS</span>
                  </span>
                ) : (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 flex items-center space-x-1 whitespace-nowrap shrink-0">
                    <span>☁️ CLOUD CORE</span>
                  </span>
                )}
                {isCameraActive && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 flex items-center space-x-1 whitespace-nowrap shrink-0">
                    <Eye className="w-3 h-3 text-cyan-400 animate-pulse" />
                    <span>Vision Active</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 font-mono truncate">
                Identity: <span className="text-cyan-300 font-bold">Steve Signature Male</span> • Warm Multilingual Baritone
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            {/* Live Camera Co-Presence Toggle */}
            <button
              type="button"
              onClick={toggleCamera}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono flex items-center space-x-1.5 border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isCameraActive
                  ? "bg-emerald-950/80 border-emerald-500/60 text-emerald-300 shadow-glow-cyan"
                  : "bg-[#131e30] border-[#223554] text-slate-300 hover:text-white hover:border-cyan-500/50"
              }`}
              title={isCameraActive ? "Turn Off Camera" : "Turn On Camera for Real-Time Face-to-Face Vision"}
            >
              {isCameraActive ? <Camera className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <CameraOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
              <span className="whitespace-nowrap">{isCameraActive ? "Camera: ON" : "Turn On Camera"}</span>
            </button>

            {/* Language Selector (Without duplicate globe emoji) */}
            <div className="flex items-center space-x-1.5 bg-[#131e30] border border-[#233757] rounded-xl px-2.5 py-1.5 shadow-sm shrink-0">
              <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <select
                aria-label="Language Mode"
                value={voiceLang}
                onChange={(e) => handleLanguageChange(e.target.value as VoiceLanguage)}
                className="bg-transparent text-xs text-slate-200 outline-none cursor-pointer font-sans"
              >
                {VOICE_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-[#0a111e] text-slate-100">
                    {l.code === "auto" ? l.label : `${l.flag} ${l.label}`}
                  </option>
                ))}
              </select>
            </div>

            {/* Close Button */}
            <button
              type="button"
              onClick={handleEndCall}
              className="p-2 rounded-xl bg-[#131e30] border border-[#1f314f] text-slate-400 hover:text-white hover:bg-rose-950/40 hover:border-rose-500/40 transition-colors cursor-pointer"
              title="Close Voice Studio"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Center Stage: Steve's 3D Human Character + Live Camera Co-Presence Dock */}
        <div className="w-full my-auto flex flex-col md:flex-row items-center justify-center gap-6 py-4 relative">
          {/* Main 3D Stage of Steve */}
          <div className="relative flex flex-col items-center justify-center">
            {/* Animated Concentric Sound Ripple Rings */}
            <div className="relative flex items-center justify-center">
              {callStatus === "listening" && !isMuted && (
                <>
                  <div
                    className="absolute w-60 h-60 rounded-full border-2 border-emerald-400/25 animate-ping pointer-events-none"
                    style={{ animationDuration: "2.5s" }}
                  />
                  <div className="absolute w-72 h-72 rounded-full border border-emerald-500/15 pointer-events-none" />
                </>
              )}

              {callStatus === "speaking" && (
                <>
                  <div
                    className="absolute w-64 h-64 rounded-full border-2 border-cyan-400/35 animate-ping pointer-events-none"
                    style={{ animationDuration: "1.8s" }}
                  />
                  <div className="absolute w-80 h-80 rounded-full border border-cyan-500/20 pointer-events-none" />
                </>
              )}

              {callStatus === "thinking" && (
                <div className="absolute w-64 h-64 rounded-full border-2 border-purple-500/40 animate-pulse pointer-events-none" />
              )}

              {/* 3D Human Character Rig */}
              <div className="relative z-10 transition-transform duration-300 transform hover:scale-[1.02]">
                <SteveAvatar
                  status={avatarStatus}
                  size="lg"
                  showMoodPill={true}
                  audioLevel={audioLevel}
                />
              </div>
            </div>

            {/* Status Pill */}
            <div className="mt-4 flex items-center space-x-2 px-4 py-1 rounded-full bg-[#0d1626] border border-[#1f3250] shadow-lg">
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
          </div>

          {/* User Live Camera Dock (Picture-in-Picture or Co-Presence Window) */}
          <div className="relative flex flex-col items-center">
            <div
              className={`relative overflow-hidden rounded-2xl border transition-all duration-500 bg-[#060c16] ${
                isCameraActive
                  ? "w-48 h-36 sm:w-56 sm:h-44 border-cyan-500/50 shadow-2xl shadow-cyan-950/40"
                  : "w-48 h-28 sm:w-56 sm:h-32 border-[#1c2c47] border-dashed"
              }`}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transition-opacity duration-500 ${
                  isCameraActive ? "opacity-100" : "opacity-0 absolute pointer-events-none"
                }`}
              />

              {!isCameraActive && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-[#070e1b]/80">
                  <Camera className="w-7 h-7 text-slate-500 mb-1.5" />
                  <span className="text-[11px] font-semibold text-slate-300">Face-to-Face Vision</span>
                  <p className="text-[10px] text-slate-500 mt-0.5">Let Steve see you, your room, or objects</p>
                  <button
                    type="button"
                    onClick={toggleCamera}
                    className="mt-2 px-3 py-1 rounded-lg bg-cyan-950 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 text-[10px] font-mono transition-all cursor-pointer"
                  >
                    Enable Camera
                  </button>
                </div>
              )}

              {isCameraActive && (
                <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm text-[9px] font-mono text-emerald-300">
                  <span className="flex items-center space-x-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Steve Can See You</span>
                  </span>
                  <span className="text-slate-400">Live</span>
                </div>
              )}
            </div>

            {cameraPermissionError && !isCameraActive && (
              <p className="text-[10px] text-rose-400 font-mono mt-1 max-w-[220px] text-center">
                {cameraPermissionError}
              </p>
            )}
          </div>
        </div>

        {/* Hidden Canvas for High-Speed Camera Frame Capture */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Equalizer Waveform & Live Subtitles */}
        <div className="w-full flex flex-col items-center max-w-xl">
          {/* Dynamic Audio Waveform Bars */}
          <div className="flex items-center space-x-1.5 h-5">
            {[35, 75, 100, 60, 90, 45, 80, 55, 95, 65, 40].map((height, i) => {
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
                    height: `${Math.round(20 * scale)}px`,
                    opacity: active ? 0.9 : 0.25,
                  }}
                />
              );
            })}
          </div>

          {/* Subtitles Area */}
          <div className="w-full mt-3 px-4 text-center max-h-20 overflow-y-auto">
            {liveTranscript && (
              <p className="text-sm font-mono text-emerald-300 animate-fade-in italic">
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
                Start speaking naturally. Steve detects silence and replies automatically with vision.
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
        <div className="w-full pt-4 border-t border-[#1a2942] flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Multilingual Quick Starters */}
          <div className="flex items-center space-x-1.5 overflow-x-auto text-[11px] font-mono text-slate-400 max-w-full sm:max-w-md py-1">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
            <span className="flex-shrink-0">Try:</span>
            {voiceLang === "fr-FR" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Comment allez-vous ?")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Comment allez-vous ?"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve, résume notre posture de cybersécurité.")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Résumer la sécurité"
                </button>
              </>
            ) : voiceLang === "es-ES" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("¿Cómo estás Steve? Cuéntame sobre nuestro proyecto.")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "¿Cómo estás Steve?"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve, revisa el modelo de amenazas de red activo.")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Modelo de amenazas"
                </button>
              </>
            ) : voiceLang === "hi-IN" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("नमस्ते स्टीव भाई, क्या हाल है?")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "नमस्ते स्टीव भाई"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("मेरे लिए एक मॉडर्न ऐप बनाओ।")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "ऐप बनाओ"
                </button>
              </>
            ) : voiceLang === "ur-PK" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("السلام علیکم سٹیو، کیا حال ہے؟")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "السلام علیکم سٹیو"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("میرے لیے ایک نئی ویب ایپ بنائیں۔")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "ویب ایپ بنائیں"
                </button>
              </>
            ) : voiceLang === "roman-urdu" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve bhai kya haal hai?")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Steve bhai kya haal hai?"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve bhai, ek modern portfolio website bana do.")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Portfolio website bana do"
                </button>
              </>
            ) : voiceLang === "punjabi" || voiceLang === "pa-IN" ? (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Ki haal aa Steve, ik navi app bana de.")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Ki haal aa Steve"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("System di security audit kar de.")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Security audit kar de"
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Hello Steve, let's build a new project.")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Build a new project"
                </button>
                <button
                  type="button"
                  onClick={() => dispatchPromptToSteve("Steve, summarize our cybersecurity readiness")}
                  className="px-2.5 py-1 rounded bg-[#131e30] hover:bg-[#1a2a44] border border-[#233757] text-slate-300 hover:text-cyan-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  "Summarize readiness"
                </button>
              </>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center space-x-2.5">
            {/* Interrupt Steve */}
            {callStatus === "speaking" && (
              <button
                type="button"
                onClick={handleInterruptSteve}
                className="px-3 py-2 rounded-xl bg-cyan-950/80 border border-cyan-500/50 text-cyan-300 hover:text-white hover:bg-cyan-900 text-xs font-mono flex items-center space-x-1.5 transition-all cursor-pointer shadow-glow-cyan"
                title="Interrupt Steve and Speak"
              >
                <Square className="w-3.5 h-3.5 fill-cyan-400 text-cyan-400" />
                <span>Interrupt Steve</span>
              </button>
            )}

            {/* Mute / Immediate Send Mic */}
            <button
              type="button"
              onClick={handleMicClick}
              className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                isMuted
                  ? "bg-rose-950/80 border-rose-500/60 text-rose-300 shadow-lg"
                  : liveTranscript
                  ? "bg-emerald-950/80 border-emerald-400 text-emerald-300 shadow-glow-cyan"
                  : "bg-[#131e30] border-[#223554] text-slate-300 hover:text-white hover:border-emerald-500/50"
              }`}
              title={isMuted ? "Unmute Microphone" : liveTranscript ? "Click to Send Voice Prompt Now" : "Mute Microphone"}
            >
              {isMuted ? <MicOff className="w-5 h-5 text-rose-400" /> : <Mic className="w-5 h-5 text-emerald-400" />}
            </button>

            {/* End Call */}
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
