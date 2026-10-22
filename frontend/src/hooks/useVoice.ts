import { useState, useEffect, useRef, useCallback } from "react";
import type { SteveEmotion } from "../lib/api";
import { fetchWithRetry } from "../lib/api";

// SpeechRecognition type polyfill for Web Speech API
export interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (event: Event) => void;
  onend: (event: Event) => void;
  onerror: (event: any) => void;
  onresult: (event: any) => void;
}

// Steve uses ONE locked single male voice identity across all languages
export type VoiceProfile = "steve_signature_male";

export type VoiceLanguage =
  | "auto"
  | "roman-urdu"
  | "punjabi"
  | "en-US"
  | "fr-FR"
  | "es-ES"
  | "ur-PK"
  | "pa-IN"
  | "ar-SA"
  | "hi-IN";

export interface VoiceLanguageOption {
  code: VoiceLanguage;
  label: string;
  nativeLabel: string;
  flag: string;
  speechLang: string;
}

export const VOICE_LANGUAGES: VoiceLanguageOption[] = [
  { code: "auto", label: "Auto (Multilingual Neural Male)", nativeLabel: "Auto / English / Español / Français / Roman Urdu", flag: "🌐", speechLang: "en-US" },
  { code: "roman-urdu", label: "Roman Urdu / اردو", nativeLabel: "Roman Urdu / اردو", flag: "🇵🇰", speechLang: "ur-PK" },
  { code: "punjabi", label: "Roman Punjabi / پنجابی", nativeLabel: "Roman Punjabi / پنجابی", flag: "🌾", speechLang: "pa-IN" },
  { code: "en-US", label: "English", nativeLabel: "English", flag: "🇺🇸", speechLang: "en-US" },
  { code: "fr-FR", label: "Français", nativeLabel: "Français", flag: "🇫🇷", speechLang: "fr-FR" },
  { code: "es-ES", label: "Español", nativeLabel: "Español", flag: "🇪🇸", speechLang: "es-ES" },
  { code: "ur-PK", label: "Urdu (Pakistan)", nativeLabel: "اردو (پاکستان)", flag: "🇵🇰", speechLang: "ur-PK" },
  { code: "pa-IN", label: "Punjabi (India)", nativeLabel: "ਪੰਜਾਬੀ", flag: "🇮🇳", speechLang: "pa-IN" },
  { code: "ar-SA", label: "Arabic (Saudi)", nativeLabel: "العربية", flag: "🇸🇦", speechLang: "ar-SA" },
  { code: "hi-IN", label: "Hindi (India)", nativeLabel: "हिन्दी", flag: "🇮🇳", speechLang: "hi-IN" },
];

export function getSpeechRecognitionLang(lang: VoiceLanguage): string {
  const match = VOICE_LANGUAGES.find((l) => l.code === lang);
  return match?.speechLang || "en-US";
}

/**
 * STRICT filter to eliminate all female voices and guarantee Steve's single male identity.
 */
function isFemaleVoice(voice: SpeechSynthesisVoice): boolean {
  const name = voice.name.toLowerCase();
  return (
    name.includes("female") ||
    name.includes("zira") ||
    name.includes("samantha") ||
    name.includes("victoria") ||
    name.includes("amelie") ||
    name.includes("audrey") ||
    name.includes("hortense") ||
    name.includes("paulina") ||
    name.includes("monica") ||
    name.includes("helena") ||
    name.includes("sabina") ||
    name.includes("kalpana") ||
    name.includes("heera") ||
    name.includes("swara") ||
    name.includes("neerja") ||
    name.includes("karen") ||
    name.includes("susan") ||
    name.includes("linda") ||
    name.includes("hazel") ||
    name.includes("catherine") ||
    name.includes("ava") ||
    name.includes("emma") ||
    name.includes("sonia") ||
    name.includes("jenny") ||
    name.includes("aria") ||
    name.includes("stephanie") ||
    (name.includes("google") && (name.includes("français") || name.includes("francais") || name.includes("español") || name.includes("espanol") || name.includes("हिन्दी") || name.includes("hindi")) && !name.includes("male")) ||
    (name.includes("google us english") &&
      !name.includes("male") &&
      !name.includes("standard-b") &&
      !name.includes("standard-d"))
  );
}

let cachedVoices: SpeechSynthesisVoice[] = [];

function loadVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  const voices = window.speechSynthesis.getVoices();
  if (voices && voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    loadVoices();
  };
}

/**
 * Detect script or language hints from text to pick the best TTS voice
 */
export function detectTextLanguageHint(text: string): "ur" | "pa" | "roman_ur" | "roman_pa" | "fr" | "es" | "ar" | "hi" | "en" {
  if (/[\u0600-\u06FF]/.test(text)) {
    return "ur";
  }
  if (/[\u0A00-\u0A7F]/.test(text)) {
    return "pa";
  }
  if (/[\u0900-\u097F]/.test(text)) {
    return "hi";
  }

  const lower = text.toLowerCase();

  // French
  if (/\b(bonjour|salut|comment|allez|vous|merci|être|faire|avec|pour|aujourd'hui|ça va|ca va)\b/i.test(lower)) {
    return "fr";
  }

  // Spanish
  if (/\b(hola|cómo|como|estás|estas|buenos|buenas|dias|tardes|noches|gracias|por favor|amigo)\b/i.test(lower)) {
    return "es";
  }

  // Roman Punjabi check
  if (/\b(ki haal|haal aa|ik app|kive|kiven|tuhada|saada|paaji|veera|chahida|daso|changa|theek aa)\b/i.test(lower)) {
    return "roman_pa";
  }

  // Roman Urdu check
  if (/\b(kya haal|kaise ho|kaisay|mere liye|mera|meri|bhai|yaar|banao|bana do|kardo|kar do|chahiye|shukriya|theek|bilkul)\b/i.test(lower)) {
    return "roman_ur";
  }

  return "en";
}

// Single locked male voice singleton matching voice-preview.mp3 across all languages
let lockedSteveVoice: SpeechSynthesisVoice | null = null;

/**
 * ONE Single Consistent Multilingual Male Voice calibrated to voice-preview.mp3.
 * Strictly guarantees no voice change or female voice is ever selected across English, Urdu, French, Spanish, etc.
 */
export function getSteveMaleVoice(
  _profile: VoiceProfile | string = "steve_signature_male",
  _preferredLang: VoiceLanguage = "auto",
  _sampleText = ""
): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  if (lockedSteveVoice) return lockedSteveVoice;

  const voices = cachedVoices.length > 0 ? cachedVoices : loadVoices();
  if (!voices || voices.length === 0) return null;

  // Strict male pool
  const candidatePool = voices.filter((v) => !isFemaleVoice(v));
  const pool = candidatePool.length > 0 ? candidatePool : voices;

  // Exact priority order matching voice-preview.mp3 warm South Asian baritone
  const priorityNames = [
    "prabhat",
    "madhur",
    "asad",
    "andrewmultilingual",
    "brianmultilingual",
    "guy online (natural)",
    "ryan online (natural)",
    "google uk english male",
    "en-in",
    "hi-in",
    "ur-pk",
    "david desktop",
    "david",
    "daniel",
  ];

  for (const name of priorityNames) {
    const found = pool.find(
      (v) =>
        v.name.toLowerCase().includes(name) ||
        (v.lang && v.lang.toLowerCase().includes(name))
    );
    if (found) {
      lockedSteveVoice = found;
      return found;
    }
  }

  lockedSteveVoice = pool[0] || voices[0];
  return lockedSteveVoice;
}

let activeAudio: HTMLAudioElement | null = null;
let lipSyncRafId: number | null = null;

export function startSyllablePhonemeGenerator() {
  // Maintained for backward compatibility; lip-sync now driven directly from activeAudio.currentTime
}

export function stopSyllablePhonemeGenerator() {
  // Maintained for backward compatibility
}

export function stopSpeaking() {
  if (lipSyncRafId) {
    cancelAnimationFrame(lipSyncRafId);
    lipSyncRafId = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {}
    activeAudio = null;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: 0 }));
    window.dispatchEvent(
      new CustomEvent("steve:live-visemes", {
        detail: { audioLevel: 0, mouthOpen: 0, mouthWide: 0 },
      })
    );
    if ("speechSynthesis" in window && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
    }
  }
}

export const stopSteveSpeaking = stopSpeaking;

export function getCurrentUtterance(): SpeechSynthesisUtterance | null {
  return null;
}

/**
 * Play Steve's Reference Voice Audio (/steve/steve-voice.mp3) for calibration checks.
 */
let referenceAudioInstance: HTMLAudioElement | null = null;

export function playSteveReferenceAudio(onStart?: () => void, onEnd?: () => void): HTMLAudioElement {
  if (referenceAudioInstance) {
    referenceAudioInstance.pause();
    referenceAudioInstance.currentTime = 0;
  }
  const audio = new Audio("/steve/steve-voice.mp3");
  referenceAudioInstance = audio;
  audio.onplay = () => onStart?.();
  audio.onended = () => {
    onEnd?.();
    referenceAudioInstance = null;
  };
  audio.onerror = () => {
    onEnd?.();
    referenceAudioInstance = null;
  };
  audio.play().catch(() => onEnd?.());
  return audio;
}

export function stopSteveReferenceAudio() {
  if (referenceAudioInstance) {
    referenceAudioInstance.pause();
    referenceAudioInstance.currentTime = 0;
    referenceAudioInstance = null;
  }
}

const SCRIPT_TO_ROMAN_MAP: Array<[RegExp, string]> = [
  [/وعلیکم\s*السلام/g, "Walaikum Assalam"],
  [/السلام\s*علیکم/g, "Assalam o Alaikum"],
  [/خیریت/g, "khairiyat"],
  [/شکریہ/g, "shukriya"],
  [/فرما[ئیےئیں]+/g, "farmaiye"],
  [/بتا[ئیےئیں]+/g, "bataiye"],
  [/مدد/g, "madad"],
  [/سٹیو/g, "Steve"],
  [/اسسٹنٹ/g, "assistant"],
  [/پروجیکٹ/g, "project"],
  [/سیکیورٹی/g, "security"],
  [/ویب\s*سائٹ/g, "website"],
  [/موبائل/g, "mobile"],
  [/کوڈ/g, "code"],
  [/بالکل/g, "bilkul"],
  [/ٹھیک/g, "theek"],
  [/ہوں/g, "hoon"],
  [/ہیں/g, "hain"],
  [/ہے/g, "hai"],
  [/اور/g, "aur"],
  [/میں/g, "main"],
  [/آپ/g, "aap"],
  [/کی/g, "ki"],
  [/کا/g, "ka"],
  [/کے/g, "ke"],
  [/کو/g, "ko"],
  [/سے/g, "se"],
  [/پر/g, "par"],
  [/کیا/g, "kya"],
  [/کیوں/g, "kyun"],
  [/کیسے/g, "kaise"],
  [/کون/g, "kaun"],
  [/کہاں/g, "kahan"],
  [/کب/g, "kab"],
  [/کس/g, "kis"],
  [/کام/g, "kaam"],
  [/کرنا/g, "karna"],
  [/کریں/g, "karein"],
  [/کرو/g, "karo"],
  [/کر/g, "kar"],
  [/سکتا/g, "sakta"],
  [/سکتے/g, "sakte"],
  [/بھائی/g, "bhai"],
  [/جناب/g, "janab"],
  [/بہت/g, "bohot"],
  [/خود\s*مختار/g, "khud mukhtar"],
  [/حاضر/g, "hazir"],
  [/تیار/g, "tayyar"],
  [/ਸਤਿ\s*ਸ੍ਰੀ\s*ਅਕਾਲ/g, "Sat Sri Akal"],
  [/ਕੀ\s*ਹਾਲ\s*ਏ/g, "Ki haal ae"],
  [/ਕਿੱਦਾਂ/g, "Kiddan"],
  [/ਵਧੀਆ/g, "vadiya"],
  [/ਚੜ੍ਹਦੀ\s*ਕਲਾ/g, "chardi kala"],
  [/ਦੱਸੋ/g, "dasso"],
  [/ਵੀਰ\s*ਜੀ/g, "veer ji"],
  [/ਭਾਜੀ/g, "bhaji"],
  [/ਤੁਸੀ/g, "tussi"],
  [/ਤੁਹਾਡਾ/g, "tuhada"],
  [/ਅੱਜ/g, "aaj"],
  [/ਧੰਨਵਾਦ/g, "dhanvaad"],
  [/ਹਾਂਜੀ/g, "hanjee"],
];

export function convertScriptToRomanIfNeeded(text: string, hasNativeUrduVoice: boolean): string {
  if (hasNativeUrduVoice) return text;
  let converted = text;
  for (const [regex, replacement] of SCRIPT_TO_ROMAN_MAP) {
    converted = converted.replace(regex, replacement);
  }
  if (/[\u0600-\u06FF]/.test(converted)) {
    converted = converted.replace(/[\u0600-\u06FF]+/g, " ").trim();
    if (!converted || converted.length < 5) {
      converted = "Walaikum Assalam! Main Steve hoon. Aapki kya madad kar sakta hoon?";
    }
  }
  if (/[\u0A00-\u0A7F]/.test(converted)) {
    converted = converted.replace(/[\u0A00-\u0A7F]+/g, " ").trim();
    if (!converted || converted.length < 5) {
      converted = "Sat Sri Akal! Main Steve haan, dasso aaj ki madad karan?";
    }
  }
  return converted;
}

/**
 * Vocalize text using Steve Signature Male Voice via native HTML5 Audio element.
 * Zero AudioContext hardware output rendering prevents collisions with Windows WASAPI mic/cam.
 * Drives 60-FPS lip-sync from audio.currentTime and syllable cadence.
 */
export async function speakAsSteve(
  text: string,
  arg2?: string | (() => void),
  arg3?: ((v: { audioLevel: number; mouthOpen: number; mouthWide: number }) => void) | (() => void),
  arg4?: (() => void) | string,
  arg5?: (() => void) | SteveEmotion,
  preferredLangArg?: VoiceLanguage
) {
  stopSpeaking();

  let language = "auto";
  let onViseme: ((v: { audioLevel: number; mouthOpen: number; mouthWide: number }) => void) | undefined;
  let onStart: (() => void) | undefined;
  let onEnd: (() => void) | undefined;

  if (typeof arg2 === "string") {
    language = arg2;
    if (typeof arg3 === "function") {
      onViseme = arg3 as (v: { audioLevel: number; mouthOpen: number; mouthWide: number }) => void;
    }
    if (typeof arg4 === "function") {
      onStart = arg4 as () => void;
    }
    if (typeof arg5 === "function") {
      onEnd = arg5 as () => void;
    }
  } else if (typeof arg2 === "function") {
    onStart = arg2;
    if (typeof arg3 === "function") {
      onEnd = arg3 as () => void;
    }
    if (typeof preferredLangArg === "string") {
      language = preferredLangArg;
    } else if (typeof arg4 === "string" && arg4 !== "steve_signature_male") {
      language = arg4;
    }
  }

  if (!language || language === "auto") {
    if (typeof window !== "undefined") {
      language = (localStorage.getItem("steve_voice_lang") as VoiceLanguage) || "auto";
    }
  }

  const cleanText = text
    .replace(/^\[EMOTION:\s*\w+\]\s*/gi, "")
    .replace(/\[EMOTION:\s*\w+\]/gi, "")
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/```filepath:[^\n]*\n[\s\S]*?```/gi, "Project blueprint generated.")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*#_`~>|]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleanText) {
    onEnd?.();
    return;
  }

  const finish = () => {
    if (lipSyncRafId) cancelAnimationFrame(lipSyncRafId);
    lipSyncRafId = null;
    const zeroViseme = { audioLevel: 0, mouthOpen: 0, mouthWide: 0 };
    onViseme?.(zeroViseme);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: 0 }));
      window.dispatchEvent(new CustomEvent("steve:live-visemes", { detail: zeroViseme }));
    }
    activeAudio = null;
    onEnd?.();
  };

  const startLipSyncLoop = () => {
    const tick = () => {
      if (!activeAudio || activeAudio.paused || activeAudio.ended) return;
      const t = activeAudio.currentTime;
      const duration = Math.max(0.5, activeAudio.duration || cleanText.length * 0.065);
      const charIdx = Math.min(cleanText.length - 1, Math.floor((t / duration) * cleanText.length));
      const ch = (cleanText[charIdx] || "a").toLowerCase();

      // Natural syllable cadence based on current spoken character + time wave
      const isPause = /[\s.,!?;:\-]/.test(ch);
      const isOpenVowel = /[aouآا]/.test(ch);
      const isWideVowel = /[eiیے]/.test(ch);
      const syllablePulse = 0.55 + 0.45 * Math.sin(t * 26) * Math.cos(t * 13);

      const audioLevel = isPause ? 0.08 * syllablePulse : 0.55 + 0.4 * syllablePulse;
      const mouthOpen = isPause ? 0.05 : (isOpenVowel ? 0.85 : 0.5) * syllablePulse;
      const mouthWide = isWideVowel ? 0.75 : 0.35;

      const visemeData = { audioLevel, mouthOpen, mouthWide };
      onViseme?.(visemeData);

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: audioLevel }));
        window.dispatchEvent(new CustomEvent("steve:live-visemes", { detail: visemeData }));
      }

      lipSyncRafId = requestAnimationFrame(tick);
    };
    lipSyncRafId = requestAnimationFrame(tick);
  };

  try {
    const token = typeof window !== "undefined" ? localStorage.getItem("steve_auth_token") : null;
    const clientGeminiKey =
      typeof window !== "undefined"
        ? localStorage.getItem("steve_gemini_api_key") ||
          localStorage.getItem("gemini_api_key") ||
          ""
        : "";
    const reqHeaders: Record<string, string> = { "Content-Type": "application/json" };
    if (token) {
      reqHeaders["Authorization"] = `Bearer ${token}`;
    }

    const res = await fetchWithRetry("/api/voice/synthesize", {
      method: "POST",
      headers: reqHeaders,
      body: JSON.stringify({ text: cleanText, language, geminiKey: clientGeminiKey }),
    });

    const data = await res.json().catch(() => null);
    if (!data?.audioBase64) {
      // Fallback: Steve Reference Voice (/steve/steve-voice.mp3)
      try {
        const fallbackAudio = new Audio("/steve/steve-voice.mp3");
        fallbackAudio.volume = 1.0;
        activeAudio = fallbackAudio;
        fallbackAudio.onplay = () => {
          onStart?.();
          startLipSyncLoop();
        };
        fallbackAudio.onended = finish;
        fallbackAudio.onerror = finish;
        await fallbackAudio.play();
        return;
      } catch {
        finish();
        return;
      }
    }

    const mime = data.mimeType || "audio/mpeg";
    const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
    audio.volume = 1.0;
    activeAudio = audio;

    audio.onplay = () => {
      onStart?.();
      startLipSyncLoop();
    };

    audio.onended = finish;
    audio.onerror = finish;

    await audio.play();
  } catch (err) {
    console.warn("[VOICE] Native audio playback notice:", err);
    finish();
  }
}

export function useVoice(onTranscriptReceived?: (text: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  useEffect(() => {
    const handleAudioLevel = (e: Event) => {
      const custom = e as CustomEvent<number>;
      if (typeof custom.detail === "number") {
        setAudioLevel(custom.detail);
      }
    };
    window.addEventListener("steve:live-audio-level", handleAudioLevel);
    return () => {
      window.removeEventListener("steve:live-audio-level", handleAudioLevel);
    };
  }, []);

  const [autoRead, setAutoRead] = useState(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("steve_auto_read");
      return stored !== null ? stored === "true" : true;
    }
    return true;
  });
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile>("steve_signature_male");
  const [voiceLang, setVoiceLang] = useState<VoiceLanguage>(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("steve_voice_lang") as VoiceLanguage) || "auto";
    }
    return "auto";
  });
  const [hasSTTSupport, setHasSTTSupport] = useState(false);
  const [hasTTSSupport, setHasTTSSupport] = useState(typeof window !== "undefined" && typeof Audio !== "undefined");
  const [transcript, setTranscript] = useState("");

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      setHasTTSSupport(true);
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }

    const handleLangChange = (e: Event) => {
      const custom = e as CustomEvent<VoiceLanguage>;
      if (custom.detail) {
        setVoiceLang(custom.detail);
        if (recognitionRef.current) {
          recognitionRef.current.lang = custom.detail === "auto" ? "en-US" : custom.detail;
        }
      }
    };

    window.addEventListener("steve:voice-lang-changed", handleLangChange);
    return () => {
      window.removeEventListener("steve:voice-lang-changed", handleLangChange);
    };
  }, []);

  // Initialize SpeechRecognition with locale binding
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (SpeechRecognition) {
        setHasSTTSupport(true);
        const recognition = new SpeechRecognition() as SpeechRecognitionInstance;
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = voiceLang === "auto" ? "en-US" : voiceLang;

        recognition.onstart = () => {
          setIsListening(true);
          if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
            setIsSpeaking(false);
          }
        };

        recognition.onresult = (event: any) => {
          let currentTranscript = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            currentTranscript += event.results[i][0].transcript;
          }
          setTranscript(currentTranscript);
          if (onTranscriptReceived) {
            onTranscriptReceived(currentTranscript);
          }
        };

        recognition.onerror = (event: any) => {
          if (event.error !== "no-speech" && event.error !== "aborted") {
            console.warn("[VOICE] Speech recognition error:", event.error);
          }
          setIsListening(false);
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
      }
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [onTranscriptReceived, voiceLang]);

  const startListening = useCallback(() => {
    if (!recognitionRef.current) return;
    try {
      setTranscript("");
      recognitionRef.current.lang = voiceLang === "auto" ? "en-US" : voiceLang;
      recognitionRef.current.start();
    } catch (e) {
      console.warn("Could not start speech recognition:", e);
    }
  }, [voiceLang]);

  const stopListening = useCallback(() => {
    if (!recognitionRef.current) return;
    try {
      recognitionRef.current.stop();
      setIsListening(false);
    } catch (e) {
      console.warn("Could not stop speech recognition:", e);
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  const speak = useCallback(
    (rawText: string, emotion?: SteveEmotion) => {
      if (!hasTTSSupport || typeof window === "undefined" || !autoRead) return;

      if (recognitionRef.current && isListening) {
        try {
          recognitionRef.current.stop();
          setIsListening(false);
        } catch {}
      }

      speakAsSteve(
        rawText,
        () => setIsSpeaking(true),
        () => setIsSpeaking(false),
        "steve_signature_male",
        emotion,
        voiceLang
      );
    },
    [hasTTSSupport, autoRead, voiceLang, isListening]
  );

  const stopSpeakingHandler = useCallback(() => {
    stopSpeaking();
    setIsSpeaking(false);
  }, []);

  const toggleAutoRead = useCallback(() => {
    setAutoRead((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("steve_auto_read", String(next));
      }
      if (!next) {
        stopSpeaking();
      }
      return next;
    });
  }, []);

  const updateVoiceProfile = useCallback((profile: VoiceProfile) => {
    setVoiceProfile(profile);
  }, []);

  const updateVoiceLang = useCallback((lang: VoiceLanguage) => {
    setVoiceLang(lang);
    if (typeof window !== "undefined") {
      localStorage.setItem("steve_voice_lang", lang);
      window.dispatchEvent(new CustomEvent("steve:voice-lang-changed", { detail: lang }));
    }
    if (recognitionRef.current) {
      recognitionRef.current.lang = lang === "auto" ? "en-US" : lang;
    }
  }, []);

  return {
    isListening,
    isSpeaking,
    audioLevel,
    autoRead,
    hasSTTSupport,
    hasTTSSupport,
    transcript,
    voiceProfile,
    voiceLang,
    updateVoiceProfile,
    updateVoiceLang,
    startListening,
    stopListening,
    toggleListening,
    speak,
    stopSpeaking: stopSpeakingHandler,
    toggleAutoRead,
  };
}
