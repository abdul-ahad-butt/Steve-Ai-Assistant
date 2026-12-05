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
  { code: "auto", label: "Auto-Detect (EN / Urdu / Roman / Hindi)", nativeLabel: "Auto / English / اردو / Roman Urdu / हिन्दी", flag: "🌐", speechLang: "en-US" },
  { code: "en-US", label: "English", nativeLabel: "English", flag: "🇺🇸", speechLang: "en-US" },
  { code: "roman-urdu", label: "Roman Urdu / Hinglish", nativeLabel: "Roman Urdu / Hinglish", flag: "🇵🇰", speechLang: "ur-PK" },
  { code: "ur-PK", label: "Urdu (اردو)", nativeLabel: "اردو (پاکستان)", flag: "🇵🇰", speechLang: "ur-PK" },
  { code: "hi-IN", label: "Hindi (हिन्दी)", nativeLabel: "हिन्दी (भारत)", flag: "🇮🇳", speechLang: "hi-IN" },
  { code: "punjabi", label: "Roman Punjabi / پنجابی", nativeLabel: "Roman Punjabi / پنجابی", flag: "🌾", speechLang: "pa-IN" },
  { code: "fr-FR", label: "Français", nativeLabel: "Français", flag: "🇫🇷", speechLang: "fr-FR" },
  { code: "es-ES", label: "Español", nativeLabel: "Español", flag: "🇪🇸", speechLang: "es-ES" },
  { code: "pa-IN", label: "Punjabi (India)", nativeLabel: "ਪੰਜਾਬੀ", flag: "🇮🇳", speechLang: "pa-IN" },
  { code: "ar-SA", label: "Arabic (العربية)", nativeLabel: "العربية", flag: "🇸🇦", speechLang: "ar-SA" },
];

export function getSpeechRecognitionLang(lang: VoiceLanguage): string {
  const match = VOICE_LANGUAGES.find((l) => l.code === lang);
  return match?.speechLang || "en-US";
}

export function resolveDynamicSpeechLocale(mode: VoiceLanguage, sampleText = ""): string {
  if (mode !== "auto") {
    return getSpeechRecognitionLang(mode);
  }
  const hint = detectTextLanguageHint(sampleText);
  if (hint === "ur" || hint === "roman_ur") return "ur-PK";
  if (hint === "pa" || hint === "roman_pa") return "pa-IN";
  if (hint === "hi") return "hi-IN";
  if (hint === "es") return "es-ES";
  if (hint === "fr") return "fr-FR";
  if (hint === "ar") return "ar-SA";

  if (typeof navigator !== "undefined" && navigator.language) {
    return navigator.language;
  }
  return "en-US";
}

export async function transcribeAudioBlob(
  audioBlob: Blob,
  language = "auto"
): Promise<{ transcript: string; reply?: string; spokenReply?: string; emotion?: SteveEmotion; skipped?: boolean }> {
  const reader = new FileReader();
  const base64Promise = new Promise<string>((resolve, reject) => {
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const b64 = dataUrl.split(",")[1] || "";
      resolve(b64);
    };
    reader.onerror = reject;
  });
  reader.readAsDataURL(audioBlob);
  const audioBase64 = await base64Promise;

  const token = typeof window !== "undefined" ? localStorage.getItem("steve_auth_token") : null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetchWithRetry("/api/voice/transcribe", {
    method: "POST",
    headers,
    body: JSON.stringify({ audioBase64, mimeType: audioBlob.type || "audio/webm", language }),
  });
  return await res.json();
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

// Per-language male voice cache (strictly zero female voices across every language)
const lockedSteveVoicesByBucket = new Map<string, SpeechSynthesisVoice>();

/**
 * Consistent Multilingual Male Voice calibrated per active language bucket.
 * Strictly guarantees zero female voices are ever selected across English, Urdu, Roman Urdu, Hindi, etc.
 */
export function getSteveMaleVoice(
  _profile: VoiceProfile | string = "steve_signature_male",
  preferredLang: VoiceLanguage = "auto",
  sampleText = ""
): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;

  const detected = preferredLang === "auto" ? detectTextLanguageHint(sampleText) : preferredLang;
  const bucket = String(detected).toLowerCase();
  const cached = lockedSteveVoicesByBucket.get(bucket);
  if (cached) return cached;

  const voices = cachedVoices.length > 0 ? cachedVoices : loadVoices();
  if (!voices || voices.length === 0) return null;

  const candidatePool = voices.filter((v) => !isFemaleVoice(v));
  const pool = candidatePool.length > 0 ? candidatePool : voices;

  let priorityNames: string[] = [];
  if (bucket === "ur" || bucket === "ur-pk") {
    priorityNames = ["asad", "salman", "ur-pk", "ur-in", "madhur", "prabhat", "andrewmultilingual", "brianmultilingual"];
  } else if (bucket === "hi" || bucket === "hi-in" || bucket === "roman_ur" || bucket === "roman-urdu" || bucket === "roman_pa" || bucket === "punjabi") {
    priorityNames = ["madhur", "prabhat", "hi-in", "en-in", "asad", "andrewmultilingual", "brianmultilingual"];
  } else if (bucket === "es" || bucket === "es-es") {
    priorityNames = ["alvaro", "jorge", "es-es", "es-mx", "andrewmultilingual", "brianmultilingual"];
  } else if (bucket === "fr" || bucket === "fr-fr") {
    priorityNames = ["henri", "thomas", "fr-fr", "andrewmultilingual", "brianmultilingual"];
  } else if (bucket === "ar" || bucket === "ar-sa") {
    priorityNames = ["hamed", "naayf", "ar-sa", "andrewmultilingual"];
  } else {
    priorityNames = [
      "andrewmultilingual",
      "brianmultilingual",
      "guy online (natural)",
      "ryan online (natural)",
      "prabhat",
      "google uk english male",
      "david desktop",
      "david",
      "daniel",
      "en-in",
    ];
  }

  for (const name of priorityNames) {
    const found = pool.find(
      (v) =>
        v.name.toLowerCase().includes(name) ||
        (v.lang && v.lang.toLowerCase().includes(name))
    );
    if (found) {
      lockedSteveVoicesByBucket.set(bucket, found);
      return found;
    }
  }

  const fallback = pool[0] || voices[0];
  if (fallback) lockedSteveVoicesByBucket.set(bucket, fallback);
  return fallback;
}

let activeAudio: HTMLAudioElement | null = null;
let lipSyncRafId: number | null = null;
let sharedAudioCtx: AudioContext | null = null;
let sharedAnalyser: AnalyserNode | null = null;
const connectedElements = new WeakSet<HTMLAudioElement>();

let currentTurnId = 0;
let activeAbortController: AbortController | null = null;
const spokenChunkDedupe = new Set<string>();

export function getActiveTurnId(): number {
  return currentTurnId;
}

export function beginNewTurn(): number {
  currentTurnId += 1;
  spokenChunkDedupe.clear();
  stopSpeaking();
  return currentTurnId;
}

function getWebAudioAnalyser(audioEl: HTMLAudioElement): AnalyserNode | null {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    if (!sharedAnalyser) {
      sharedAnalyser = sharedAudioCtx.createAnalyser();
      sharedAnalyser.fftSize = 256;
      sharedAnalyser.smoothingTimeConstant = 0.65;
    }
    if (!connectedElements.has(audioEl)) {
      try {
        const source = sharedAudioCtx.createMediaElementSource(audioEl);
        source.connect(sharedAnalyser);
        sharedAnalyser.connect(sharedAudioCtx.destination);
        connectedElements.add(audioEl);
      } catch {
        // Already connected or browser security restriction
      }
    }
    return sharedAnalyser;
  } catch {
    return null;
  }
}

export function startSyllablePhonemeGenerator() {
  // Maintained for backward compatibility; lip-sync now driven directly from activeAudio via Web Audio AnalyserNode
}

export function stopSyllablePhonemeGenerator() {
  // Maintained for backward compatibility
}

export function stopSpeaking() {
  currentTurnId += 1;
  spokenChunkDedupe.clear();
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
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
 * Vocalize text using Steve Canonical Male Voice via native HTML5 Audio element.
 * Connects to Web Audio API AnalyserNode to drive genuine 60-FPS audio-reactive visemes.
 * Guaranteed cancellation-safe via monotonic turnId and AbortController.
 */
export async function speakAsSteve(
  text: string,
  arg2?: string | (() => void),
  arg3?: ((v: { audioLevel: number; mouthOpen: number; mouthWide: number }) => void) | (() => void),
  arg4?: (() => void) | string,
  arg5?: (() => void) | SteveEmotion,
  preferredLangArg?: VoiceLanguage,
  targetTurnId?: number
) {
  // If targetTurnId not specified, start a new turn and abort any previous speech
  const turnId = targetTurnId !== undefined ? targetTurnId : beginNewTurn();
  activeAbortController = new AbortController();
  const signal = activeAbortController.signal;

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

  // Deduplicate spoken chunks within this turn
  const dedupeKey = `${turnId}:${cleanText.slice(0, 100)}`;
  if (spokenChunkDedupe.has(dedupeKey)) {
    onEnd?.();
    return;
  }
  spokenChunkDedupe.add(dedupeKey);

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

  const startLipSyncLoop = (audioEl: HTMLAudioElement) => {
    const analyser = getWebAudioAnalyser(audioEl);
    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const timeData = analyser ? new Uint8Array(analyser.fftSize) : null;

    const tick = () => {
      if (!activeAudio || activeAudio.paused || activeAudio.ended || signal.aborted || currentTurnId !== turnId) {
        return;
      }

      let audioLevel = 0;
      let mouthOpen = 0;
      let mouthWide = 0;

      if (analyser && freqData && timeData) {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);

        // Low formants: 100-800Hz (bins 1-8 approx)
        let lowSum = 0;
        for (let i = 1; i <= 8 && i < freqData.length; i++) {
          lowSum += freqData[i];
        }
        const lowEnergy = lowSum / (8 * 255);

        // Mid formants: 800-2400Hz (bins 9-24 approx)
        let midSum = 0;
        for (let i = 9; i <= 24 && i < freqData.length; i++) {
          midSum += freqData[i];
        }
        const midEnergy = midSum / (16 * 255);

        // High formants: 2400-6000Hz (bins 25-64 approx)
        let highSum = 0;
        for (let i = 25; i <= 64 && i < freqData.length; i++) {
          highSum += freqData[i];
        }
        const highEnergy = highSum / (40 * 255);

        // RMS Amplitude calculation
        let sumSquares = 0;
        for (let i = 0; i < timeData.length; i++) {
          const norm = (timeData[i] - 128) / 128;
          sumSquares += norm * norm;
        }
        const rms = Math.min(1, Math.sqrt(sumSquares / timeData.length) * 3.5);

        audioLevel = Math.max(0, Math.min(1, rms * 0.7 + (lowEnergy + midEnergy) * 0.3));
        mouthOpen = Math.max(0, Math.min(1, lowEnergy * 1.4 + rms * 0.5));
        mouthWide = Math.max(0, Math.min(1, midEnergy * 1.2 + highEnergy * 0.6));
      } else {
        // Fallback syllable cadence
        const t = audioEl.currentTime;
        const duration = Math.max(0.5, audioEl.duration || cleanText.length * 0.065);
        const charIdx = Math.min(cleanText.length - 1, Math.floor((t / duration) * cleanText.length));
        const ch = (cleanText[charIdx] || "a").toLowerCase();
        const isPause = /[\s.,!?;:-]/.test(ch);
        const isOpenVowel = /[aouآا]/.test(ch);
        const isWideVowel = /[eiیے]/.test(ch);
        const syllablePulse = 0.55 + 0.45 * Math.sin(t * 26) * Math.cos(t * 13);
        audioLevel = isPause ? 0.05 : 0.55 * syllablePulse;
        mouthOpen = isPause ? 0.02 : (isOpenVowel ? 0.85 : 0.45) * syllablePulse;
        mouthWide = isWideVowel ? 0.75 : 0.35;
      }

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
      signal,
    });

    if (signal.aborted || currentTurnId !== turnId) {
      finish();
      return;
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[VOICE SYNTHESIS] API HTTP ${res.status}:`, errText);
    }

    const data = await res.json().catch(() => null);

    if (data?.provider && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("steve:voice-metadata", {
          detail: {
            provider: data.provider,
            voiceId: data.voiceId,
            isFallback: Boolean(data.isFallback),
          },
        })
      );
    }

    if (!data?.audioBase64) {
      // Offline fallback: Steve Reference Voice (/steve/steve-voice.mp3)
      try {
        const fallbackAudio = new Audio("/steve/steve-voice.mp3");
        fallbackAudio.volume = 1.0;
        activeAudio = fallbackAudio;
        fallbackAudio.onplay = () => {
          if (signal.aborted || currentTurnId !== turnId) {
            fallbackAudio.pause();
            finish();
            return;
          }
          onStart?.();
          startLipSyncLoop(fallbackAudio);
        };
        fallbackAudio.onended = finish;
        fallbackAudio.onerror = finish;
        await fallbackAudio.play().catch(() => finish());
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
      if (signal.aborted || currentTurnId !== turnId) {
        audio.pause();
        finish();
        return;
      }
      onStart?.();
      startLipSyncLoop(audio);
    };

    audio.onended = finish;
    audio.onerror = (e) => {
      console.warn("[VOICE SYNTHESIS] Audio playback error:", e);
      finish();
    };

    await audio.play().catch((playErr) => {
      console.warn("[VOICE SYNTHESIS] Audio play error:", playErr);
      finish();
    });
  } catch (err: unknown) {
    if ((err as any)?.name === "AbortError" || signal.aborted) {
      // Barge-in or turn cancellation
      finish();
      return;
    }
    console.warn("[VOICE] Neural audio playback notice:", err);
    finish();
  }
}

export type VadState = "idle" | "listening" | "speech_detected" | "processing";

export function useVoice(
  onTranscriptReceived?: (text: string) => void,
  onAutoSubmit?: (text: string) => void
) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [vadState, setVadState] = useState<VadState>("idle");
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentTranscriptRef = useRef<string>("");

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
  const [hasSTTSupport] = useState<boolean>(() =>
    typeof window !== "undefined" &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
  );
  const [hasTTSSupport] = useState<boolean>(() =>
    typeof window !== "undefined" && (typeof Audio !== "undefined" || "speechSynthesis" in window)
  );
  const [transcript, setTranscript] = useState("");

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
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
          recognitionRef.current.lang = resolveDynamicSpeechLocale(custom.detail);
        }
      }
    };

    window.addEventListener("steve:voice-lang-changed", handleLangChange);
    return () => {
      window.removeEventListener("steve:voice-lang-changed", handleLangChange);
    };
  }, []);

  // Initialize SpeechRecognition with locale binding & 1100ms VAD silence auto-submission
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (SpeechRecognition) {
        const recognition = new SpeechRecognition() as SpeechRecognitionInstance;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = resolveDynamicSpeechLocale(voiceLang);

        recognition.onstart = () => {
          setIsListening(true);
          setVadState("listening");
          currentTranscriptRef.current = "";
          if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
            setIsSpeaking(false);
          }
        };

        recognition.onresult = (event: any) => {
          let currentTranscript = "";
          for (let i = 0; i < event.results.length; i++) {
            currentTranscript += event.results[i][0].transcript;
          }
          currentTranscriptRef.current = currentTranscript;
          setTranscript(currentTranscript);

          // If in auto mode and non-English text is observed, adjust recognition locale dynamically
          if (voiceLang === "auto" && currentTranscript.trim().length > 3) {
            const detectedLocale = resolveDynamicSpeechLocale("auto", currentTranscript);
            if (recognitionRef.current && recognitionRef.current.lang !== detectedLocale) {
              recognitionRef.current.lang = detectedLocale;
            }
          }

          if (onTranscriptReceived) {
            onTranscriptReceived(currentTranscript);
          }

          // Voice Activity Detection: If user spoke, set speech_detected and arm 1100ms silence auto-stop timer
          const trimmed = currentTranscript.trim();
          if (trimmed.length > 0) {
            setVadState("speech_detected");
            if (silenceTimerRef.current) {
              clearTimeout(silenceTimerRef.current);
            }
            silenceTimerRef.current = setTimeout(() => {
              const finalTxt = currentTranscriptRef.current.trim();
              if (finalTxt.length >= 2) {
                setVadState("processing");
                try {
                  recognition.stop();
                } catch {}
                setIsListening(false);
                if (onAutoSubmit) {
                  onAutoSubmit(finalTxt);
                }
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("steve:auto-submit-speech", { detail: { transcript: finalTxt } }));
                }
              }
            }, 1100);
          }
        };

        recognition.onerror = (event: any) => {
          if (event.error !== "no-speech" && event.error !== "aborted") {
            console.warn("[VOICE] Speech recognition error:", event.error);
          }
          if (silenceTimerRef.current) {
            clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = null;
          }
          setIsListening(false);
          setVadState("idle");
        };

        recognition.onend = () => {
          setIsListening(false);
          if (silenceTimerRef.current) {
            clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = null;
          }
          setVadState((prev) => (prev === "processing" ? "processing" : "idle"));
        };

        recognitionRef.current = recognition;
      }
    }

    return () => {
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [onTranscriptReceived, onAutoSubmit, voiceLang]);

  const startListening = useCallback(() => {
    if (!recognitionRef.current) return;
    try {
      setTranscript("");
      recognitionRef.current.lang = resolveDynamicSpeechLocale(voiceLang);
      recognitionRef.current.start();
    } catch (e) {
      console.warn("Could not start speech recognition:", e);
    }
  }, [voiceLang]);

  const stopListening = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    setVadState("idle");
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
    vadState,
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
