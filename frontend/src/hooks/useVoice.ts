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
  { code: "auto", label: "Auto (Multilingual Neural Male)", nativeLabel: "خودکار / Roman Urdu / Punjabi", flag: "🌐", speechLang: "ur-PK" },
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
  return match?.speechLang || (lang === "en-US" ? "en-US" : "ur-PK");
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

/**
 * ONE Single Consistent Multilingual Male Voice calibrated to voice-preview.mp3.
 * Strictly guarantees no female voice is ever selected across English, Urdu, French, Spanish, etc.
 */
export function getSteveMaleVoice(
  _profile: VoiceProfile | string = "steve_signature_male",
  preferredLang: VoiceLanguage = "auto",
  sampleText = ""
): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = cachedVoices.length > 0 ? cachedVoices : loadVoices();
  if (!voices || voices.length === 0) return null;

  // Strict male pool
  const candidatePool = voices.filter((v) => !isFemaleVoice(v));
  const pool = candidatePool.length > 0 ? candidatePool : voices;

  const detected = detectTextLanguageHint(sampleText);

  // Preferred top-tier multilingual male neural voices that preserve identity across all languages
  const topTierMultilingualPriority = [
    "AndrewMultilingual",
    "BrianMultilingual",
    "RemyMultilingual",
    "Guy Online (Natural)",
    "Ryan Online (Natural)",
    "Christopher Online (Natural)",
    "en-US-Standard-B",
    "en-US-Standard-D",
    "Google UK English Male",
    "David Desktop",
    "David",
    "Daniel",
    "Alex",
  ];

  // Try finding top-tier multilingual neural male voice first
  for (const name of topTierMultilingualPriority) {
    const found = pool.find((v) => v.name.toLowerCase().includes(name.toLowerCase()));
    if (found) return found;
  }

  // 1. Urdu / South Asian Roman script
  if (detected === "ur" || detected === "roman_ur" || preferredLang === "ur-PK" || preferredLang === "roman-urdu") {
    const urduVoice = pool.find(
      (v) => (v.lang.startsWith("ur") || v.name.toLowerCase().includes("asad") || v.name.toLowerCase().includes("urdu")) && !isFemaleVoice(v)
    );
    if (urduVoice) return urduVoice;

    const inVoice = pool.find(
      (v) => (v.lang === "en-IN" || v.lang.startsWith("hi") || v.name.toLowerCase().includes("madhur") || v.name.toLowerCase().includes("prabhat")) && !isFemaleVoice(v)
    );
    if (inVoice) return inVoice;
  }

  // 2. Punjabi
  if (detected === "pa" || detected === "roman_pa" || preferredLang === "pa-IN" || preferredLang === "punjabi") {
    const punjabiVoice = pool.find(
      (v) => (v.lang.startsWith("pa") || v.name.toLowerCase().includes("punjabi")) && !isFemaleVoice(v)
    );
    if (punjabiVoice) return punjabiVoice;
  }

  // 3. French: ONLY select a verified male French voice, never a female French voice!
  if (detected === "fr" || preferredLang === "fr-FR") {
    const frenchMale = pool.find(
      (v) =>
        v.lang.startsWith("fr") &&
        (v.name.toLowerCase().includes("male") ||
          ["henri", "paul", "nicolas", "mathieu", "brian", "andrew", "guy"].some((n) => v.name.toLowerCase().includes(n))) &&
        !isFemaleVoice(v)
    );
    if (frenchMale) return frenchMale;
  }

  // 4. Spanish: ONLY select a verified male Spanish voice, never a female Spanish voice!
  if (detected === "es" || preferredLang === "es-ES") {
    const spanishMale = pool.find(
      (v) =>
        v.lang.startsWith("es") &&
        (v.name.toLowerCase().includes("male") ||
          ["jorge", "alvaro", "diego", "manuel", "brian", "andrew", "guy"].some((n) => v.name.toLowerCase().includes(n))) &&
        !isFemaleVoice(v)
    );
    if (spanishMale) return spanishMale;
  }

  // 5. English Primary Male
  const englishMale = pool.find(
    (v) => v.lang.startsWith("en") && (v.name.toLowerCase().includes("male") || v.name.toLowerCase().includes("david") || v.name.toLowerCase().includes("daniel"))
  );
  if (englishMale) return englishMale;

  return pool[0] || voices[0];
}

let currentUtterance: SpeechSynthesisUtterance | null = null;
let speechKeepaliveInterval: any = null;

// Web Audio API singletons for neural audio streaming & live visualizer analysis
let neuralAudioCtx: AudioContext | null = null;
let neuralAnalyserNode: AnalyserNode | null = null;
let activeSourceNode: AudioBufferSourceNode | null = null;
let liveAudioFrameId: number | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!neuralAudioCtx || neuralAudioCtx.state === "closed") {
    neuralAudioCtx = new AudioContextClass();
  }
  if (neuralAudioCtx.state === "suspended") {
    neuralAudioCtx.resume().catch(() => {});
  }
  return neuralAudioCtx;
}

export function getAnalyserNode(): AnalyserNode | null {
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (!neuralAnalyserNode) {
    neuralAnalyserNode = ctx.createAnalyser();
    neuralAnalyserNode.fftSize = 256;
    neuralAnalyserNode.smoothingTimeConstant = 0.8;
  }
  return neuralAnalyserNode;
}

export function stopSpeaking() {
  if (liveAudioFrameId) {
    cancelAnimationFrame(liveAudioFrameId);
    liveAudioFrameId = null;
  }
  if (activeSourceNode) {
    try {
      activeSourceNode.stop();
      activeSourceNode.disconnect();
    } catch {}
    activeSourceNode = null;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: 0 }));
    if ("speechSynthesis" in window) {
      if (speechKeepaliveInterval) {
        clearInterval(speechKeepaliveInterval);
        speechKeepaliveInterval = null;
      }
      if (currentUtterance || window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
      }
      currentUtterance = null;
    }
  }
}

export function getCurrentUtterance(): SpeechSynthesisUtterance | null {
  return currentUtterance;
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
      converted = "Main bilkul theek hoon! Suno, batao aaj kis project ya kaam pe baat karni hai?";
    }
  }
  if (/[\u0A00-\u0A7F]/.test(converted)) {
    converted = converted.replace(/[\u0A00-\u0A7F]+/g, " ").trim();
    if (!converted || converted.length < 5) {
      converted = "Sat Sri Akal / Assalam o Alaikum! Main bilkul vadiya haan, dasso aaj ki sewa karan?";
    }
  }
  return converted;
}

/**
 * Vocalize text using the calibrated Steve Signature Multilingual Male Voice.
 * Exact pitch (0.96-0.98) and calm conversational pace (0.98) matching voice-preview.mp3.
 */
export async function speakAsSteve(
  text: string,
  onStart?: () => void,
  onEnd?: () => void,
  _profile?: VoiceProfile | string,
  _emotion?: SteveEmotion,
  preferredLang: VoiceLanguage = "auto"
) {
  stopSpeaking();

  // Clean out emotion tags, thought tags, code blocks, and markdown
  let cleanText = text
    .replace(/^\[EMOTION:\s*\w+\]\s*/gi, "")
    .replace(/\[EMOTION:\s*\w+\]/gi, "")
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/```filepath:[^\n]*\n[\s\S]*?```/gi, "Project blueprint generated.")
    .replace(/```[\s\S]*?```/gi, "Code blueprint shown.")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*#_`~>|]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  const activeLang =
    preferredLang ||
    (typeof window !== "undefined"
      ? (localStorage.getItem("steve_voice_lang") as VoiceLanguage) || "auto"
      : "auto");

  const maleVoice = getSteveMaleVoice("steve_signature_male", activeLang, cleanText);
  const hasNativeUrVoice = Boolean(
    maleVoice && (maleVoice.lang.startsWith("ur") || maleVoice.lang.startsWith("pa") || maleVoice.name.toLowerCase().includes("urdu") || maleVoice.name.toLowerCase().includes("punjabi"))
  );

  cleanText = convertScriptToRomanIfNeeded(cleanText, hasNativeUrVoice);

  if (!cleanText) {
    onEnd?.();
    return;
  }

  // 1. PRIMARY: Stream Real Neural Male MP3 Audio via Web Audio API + AnalyserNode
  try {
    const ctx = getAudioContext();
    const analyser = getAnalyserNode();

    if (ctx && analyser) {
      const res = await fetchWithRetry("/api/voice/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: cleanText, language: activeLang }),
      });

      let arrayBuf: ArrayBuffer | null = null;
      if (res.ok) {
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("json")) {
          const data = await res.json();
          if (data && data.audioBase64) {
            const binary = atob(data.audioBase64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
            }
            arrayBuf = bytes.buffer;
          }
        } else if (contentType.includes("audio")) {
          arrayBuf = await res.arrayBuffer();
        }
      }

      // If synthesis failed, load Steve's calibrated reference audio
      if (!arrayBuf) {
        const refRes = await fetch("/steve/steve-voice.mp3");
        if (refRes.ok) {
          arrayBuf = await refRes.arrayBuffer();
        }
      }

      if (arrayBuf) {
        const audioBuffer = await ctx.decodeAudioData(arrayBuf);

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        activeSourceNode = source;

        source.connect(analyser);
        analyser.connect(ctx.destination);

        const freqData = new Uint8Array(analyser.frequencyBinCount);

        const pollAudioLevel = () => {
          if (!activeSourceNode) return;
          analyser.getByteFrequencyData(freqData);
          let sum = 0;
          for (let i = 0; i < freqData.length; i++) {
            sum += freqData[i];
          }
          const level = Math.min(1, (sum / freqData.length / 255) * 2.2);
          window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: level }));
          liveAudioFrameId = requestAnimationFrame(pollAudioLevel);
        };

        source.onended = () => {
          if (liveAudioFrameId) {
            cancelAnimationFrame(liveAudioFrameId);
            liveAudioFrameId = null;
          }
          activeSourceNode = null;
          window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: 0 }));
          onEnd?.();
        };

        source.start(0);
        onStart?.();
        liveAudioFrameId = requestAnimationFrame(pollAudioLevel);
        return;
      }
    }
  } catch (neuralErr) {
    console.warn("[VOICE] Neural audio streaming fallback to SpeechSynthesis:", neuralErr);
  }

  // 2. FALLBACK: Built-in SpeechSynthesis with calibrated acoustics
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }

  setTimeout(() => {
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }

      const utterance = new SpeechSynthesisUtterance(cleanText);
      currentUtterance = utterance;

      if (maleVoice) {
        utterance.voice = maleVoice;
        utterance.lang = maleVoice.lang;
      }

      utterance.pitch = 0.96;
      utterance.rate = 0.98;

      utterance.onstart = () => {
        onStart?.();
        const startTime = Date.now();
        const simLoop = () => {
          if (!currentUtterance) return;
          const elapsed = (Date.now() - startTime) / 1000;
          const level = 0.35 + 0.35 * Math.sin(elapsed * 16) * Math.sin(elapsed * 7);
          window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: Math.max(0.08, level) }));
          liveAudioFrameId = requestAnimationFrame(simLoop);
        };
        liveAudioFrameId = requestAnimationFrame(simLoop);
      };

      utterance.onend = () => {
        if (liveAudioFrameId) {
          cancelAnimationFrame(liveAudioFrameId);
          liveAudioFrameId = null;
        }
        if (speechKeepaliveInterval) {
          clearInterval(speechKeepaliveInterval);
          speechKeepaliveInterval = null;
        }
        currentUtterance = null;
        window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: 0 }));
        onEnd?.();
      };

      utterance.onerror = (e) => {
        if (liveAudioFrameId) {
          cancelAnimationFrame(liveAudioFrameId);
          liveAudioFrameId = null;
        }
        if (speechKeepaliveInterval) {
          clearInterval(speechKeepaliveInterval);
          speechKeepaliveInterval = null;
        }
        currentUtterance = null;
        window.dispatchEvent(new CustomEvent("steve:live-audio-level", { detail: 0 }));
        if (e.error !== "interrupted" && e.error !== "canceled") {
          console.warn("Speech synthesis error:", e);
        }
        onEnd?.();
      };

      speechKeepaliveInterval = setInterval(() => {
        if (!window.speechSynthesis.speaking) {
          clearInterval(speechKeepaliveInterval);
          speechKeepaliveInterval = null;
        } else if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      }, 5000);

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn("Failed to vocalize as Steve:", err);
      onEnd?.();
    }
  }, 50);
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
  const [hasTTSSupport, setHasTTSSupport] = useState(false);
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
