import { useState, useEffect, useRef, useCallback } from "react";
import type { SteveEmotion } from "../lib/api";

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

export type VoiceProfile = "natural_male" | "deep_male" | "british_male" | "system_male";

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
  { code: "auto", label: "Auto (Roman Urdu, Punjabi & English)", nativeLabel: "خودکار / Roman Urdu / Punjabi", flag: "🌐", speechLang: "en-IN" },
  { code: "roman-urdu", label: "Roman Urdu / اردو", nativeLabel: "Roman Urdu / اردو", flag: "🇵🇰", speechLang: "en-IN" },
  { code: "punjabi", label: "Roman Punjabi / پنجابی", nativeLabel: "Roman Punjabi / پنجابی", flag: "🌾", speechLang: "en-IN" },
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
  return match?.speechLang || (lang === "en-US" ? "en-US" : "en-IN");
}

/**
 * Filter out female voices to enforce Steve's masculine identity.
 */
function isFemaleVoice(voice: SpeechSynthesisVoice): boolean {
  const name = voice.name.toLowerCase();
  return (
    name.includes("female") ||
    name.includes("jenny") ||
    name.includes("aria") ||
    name.includes("zira") ||
    name.includes("samantha") ||
    name.includes("victoria") ||
    name.includes("karen") ||
    name.includes("susan") ||
    name.includes("linda") ||
    name.includes("hazel") ||
    name.includes("catherine") ||
    name.includes("heera") ||
    name.includes("kalpana") ||
    name.includes("ava") ||
    name.includes("emma") ||
    name.includes("sonia") ||
    name.includes("swara") ||
    name.includes("neerja") ||
    (!name.includes("steffan") && name.includes("stephanie")) ||
    (name.includes("google us english") &&
      !name.includes("male") &&
      !name.includes("standard-b") &&
      !name.includes("standard-d"))
  );
}

/**
 * Cache voices across component lifecycles to prevent empty arrays on initial load.
 */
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
    return "ur"; // Urdu / Arabic script
  }
  if (/[\u0A00-\u0A7F]/.test(text)) {
    return "pa"; // Gurmukhi Punjabi script
  }
  if (/[\u0900-\u097F]/.test(text)) {
    return "hi"; // Devanagari script
  }

  const lower = text.toLowerCase();

  // Roman Punjabi check
  if (/\b(ki haal|haal aa|ik app|kive|kiven|tuhada|saada|paaji|veera|chahida|daso|changa|theek aa)\b/i.test(lower)) {
    return "roman_pa";
  }

  // Roman Urdu check
  if (/\b(kya haal|kaise ho|kaisay|mere liye|mera|meri|bhai|yaar|banao|bana do|kardo|kar do|chahiye|shukriya|theek|bilkul)\b/i.test(lower)) {
    return "roman_ur";
  }

  // French
  if (/\b(bonjour|merci|comment|vous|être|faire|avec|pour|salut)\b/i.test(lower)) {
    return "fr";
  }

  // Spanish
  if (/\b(hola|cómo estás|como estas|gracias|por favor|bueno|amigo|para)\b/i.test(lower)) {
    return "es";
  }

  return "en";
}

/**
 * Prioritize natural male voice matching profile, language, and phonetic characteristics
 */
export function getSteveMaleVoice(
  profile: VoiceProfile | string = "natural_male",
  preferredLang: VoiceLanguage = "auto",
  sampleText = ""
): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = cachedVoices.length > 0 ? cachedVoices : loadVoices();
  if (!voices || voices.length === 0) return null;

  // Filter out all known female voices first
  const nonFemaleVoices = voices.filter((v) => !isFemaleVoice(v));
  const candidatePool = nonFemaleVoices.length > 0 ? nonFemaleVoices : voices;

  const detected = detectTextLanguageHint(sampleText);

  // 1. Urdu / Arabic script
  if (detected === "ur" || preferredLang === "ur-PK") {
    const urduVoice = candidatePool.find(
      (v) => v.lang.startsWith("ur") || v.lang.startsWith("ar") || v.name.toLowerCase().includes("urdu")
    );
    if (urduVoice) return urduVoice;

    // Fallback for Urdu script: South Asian natural neural male voices handle Perso-Arabic phonetic loans smoothly
    const southAsianMale = candidatePool.find(
      (v) => (v.lang.startsWith("hi") || v.lang.startsWith("en-IN")) && !isFemaleVoice(v)
    );
    if (southAsianMale) return southAsianMale;
  }

  // 2. Punjabi (Gurmukhi or Roman Punjabi)
  if (detected === "pa" || detected === "roman_pa" || preferredLang === "pa-IN" || preferredLang === "punjabi") {
    const punjabiVoice = candidatePool.find(
      (v) => v.lang.startsWith("pa") || v.name.toLowerCase().includes("punjabi")
    );
    if (punjabiVoice) return punjabiVoice;

    // Fallback for Punjabi: Indian English/Hindi male voice gives authentic Punjabi inflection
    const inVoice = candidatePool.find(
      (v) => (v.lang.startsWith("hi") || v.lang.startsWith("en-IN")) && !isFemaleVoice(v)
    );
    if (inVoice) return inVoice;
  }

  // 3. Roman Urdu text (e.g. "Steve bhai, kya haal hai?")
  // Use South Asian / Indian English or Hindi neural male voice so Roman Urdu syllables sound native & natural
  if (detected === "roman_ur" || preferredLang === "roman-urdu" || preferredLang === "ur-PK") {
    const romanUrduVoice = candidatePool.find(
      (v) =>
        (v.lang === "en-IN" || v.lang.startsWith("hi") || v.name.toLowerCase().includes("india") || v.name.toLowerCase().includes("madhur") || v.name.toLowerCase().includes("prabhat")) &&
        !isFemaleVoice(v)
    );
    if (romanUrduVoice) return romanUrduVoice;
  }

  // 4. French
  if (detected === "fr" || preferredLang === "fr-FR") {
    const frenchMale = candidatePool.find(
      (v) => v.lang.startsWith("fr") && (v.name.toLowerCase().includes("male") || ["henri", "paul", "nicolas", "mathieu"].some(n => v.name.toLowerCase().includes(n)))
    );
    if (frenchMale) return frenchMale;
    const frenchAny = candidatePool.find((v) => v.lang.startsWith("fr"));
    if (frenchAny) return frenchAny;
  }

  // 5. Spanish
  if (detected === "es" || preferredLang === "es-ES") {
    const spanishMale = candidatePool.find(
      (v) => v.lang.startsWith("es") && (v.name.toLowerCase().includes("male") || ["jorge", "alvaro", "diego", "manuel"].some(n => v.name.toLowerCase().includes(n)))
    );
    if (spanishMale) return spanishMale;
    const spanishAny = candidatePool.find((v) => v.lang.startsWith("es"));
    if (spanishAny) return spanishAny;
  }

  // 6. Arabic
  if (detected === "ar" || preferredLang === "ar-SA") {
    const arabicMale = candidatePool.find(
      (v) => v.lang.startsWith("ar") && !isFemaleVoice(v)
    );
    if (arabicMale) return arabicMale;
  }

  // 7. Hindi
  if (detected === "hi" || preferredLang === "hi-IN") {
    const hindiMale = candidatePool.find(
      (v) => v.lang.startsWith("hi") && !isFemaleVoice(v)
    );
    if (hindiMale) return hindiMale;
  }

  // 8. Standard English Male Profiles
  let keywords: string[] = [];

  if (profile === "british_male") {
    keywords = ["Daniel", "Oliver", "Google UK English Male", "Microsoft George", "en-GB"];
  } else if (profile === "deep_male") {
    keywords = [
      "Microsoft Guy Online (Natural)",
      "Microsoft Ryan Online (Natural)",
      "Google US English (en-US-Standard-D)",
      "Microsoft David Desktop",
      "David",
      "Alex",
      "Male",
    ];
  } else if (profile === "system_male") {
    keywords = ["Microsoft David Desktop", "Alex", "Fred", "David", "Male"];
  } else {
    // Default: natural_male (Edge Neural, Google Natural Male, Daniel, Alex)
    keywords = [
      "Microsoft Guy Online (Natural)",
      "Microsoft Ryan Online (Natural)",
      "Microsoft Christopher Online (Natural)",
      "Google US English (en-US-Standard-B)",
      "Google US English (en-US-Standard-D)",
      "Google UK English Male",
      "Daniel",
      "Alex",
      "Fred",
      "Guy",
      "Ryan",
      "Christopher",
      "Male",
    ];
  }

  for (const kw of keywords) {
    const match = candidatePool.find((v) => v.name.toLowerCase().includes(kw.toLowerCase()));
    if (match) return match;
  }

  // Fallback: Any English voice containing 'male'
  const englishMale = candidatePool.find(
    (v) => v.lang.startsWith("en") && v.name.toLowerCase().includes("male")
  );
  if (englishMale) return englishMale;

  // Fallback: Any non-female English voice
  const englishAny = candidatePool.find((v) => v.lang.startsWith("en"));
  if (englishAny) return englishAny;

  return candidatePool[0] || voices[0];
}

let currentUtterance: SpeechSynthesisUtterance | null = null;
let speechKeepaliveInterval: any = null;

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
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

export function getCurrentUtterance(): SpeechSynthesisUtterance | null {
  return currentUtterance;
}

/**
 * Word mapping from native Urdu / Punjabi Perso-Arabic and Gurmukhi script to Roman script.
 * Ensures that if Windows lacks a native ur-PK or pa-IN speech synthesis voice pack,
 * Microsoft David, Google US English, or Indian English voices speak fluent Roman Urdu & Roman Punjabi out loud.
 */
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
  // Punjabi Gurmukhi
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
  [/ਕਰਨਾ/g, "karna"],
  [/ਸੇਵਾ/g, "sewa"],
  [/ਧੰਨਵਾਦ/g, "dhanvaad"],
  [/ਹਾਂਜੀ/g, "hanjee"],
];

export function convertScriptToRomanIfNeeded(text: string, hasNativeUrduVoice: boolean): string {
  if (hasNativeUrduVoice) return text;
  let converted = text;
  for (const [regex, replacement] of SCRIPT_TO_ROMAN_MAP) {
    converted = converted.replace(regex, replacement);
  }
  // Strip untransliterated native script characters so English TTS engine doesn't stumble
  if (/[\u0600-\u06FF]/.test(converted)) {
    converted = converted.replace(/[\u0600-\u06FF]+/g, " ").trim();
    if (!converted || converted.length < 5) {
      converted = "Assalam o Alaikum! Main Steve hoon, aapka personal AI assistant. Bataiye aaj main aapki kya madad kar sakta hoon?";
    }
  }
  if (/[\u0A00-\u0A7F]/.test(converted)) {
    converted = converted.replace(/[\u0A00-\u0A7F]+/g, " ").trim();
    if (!converted || converted.length < 5) {
      converted = "Sat Sri Akal! Main Steve haan, tuhada AI assistant. Dasso aaj ki sewa karan?";
    }
  }
  return converted;
}

/**
 * Phonetic smoothing for Roman Urdu & Roman Punjabi to eliminate robotic glitches.
 */
function smoothRomanPhonetics(raw: string): string {
  return raw
    .replace(/\b(kya)\b/gi, "kyaa")
    .replace(/\b(hai)\b/gi, "hai")
    .replace(/\b(hain)\b/gi, "hain")
    .replace(/\b(bhai)\b/gi, "bhaai")
    .replace(/\b(shukriya)\b/gi, "shukriya")
    .replace(/\b(ki haal)\b/gi, "ki haal")
    .replace(/\b(paaji)\b/gi, "paaji");
}

/**
 * Vocalize text as Steve with male voice tuning, pitch adjustment, and Markdown cleanup.
 */
export function speakAsSteve(
  text: string,
  onStart?: () => void,
  onEnd?: () => void,
  profile?: VoiceProfile | string,
  emotion?: SteveEmotion,
  preferredLang: VoiceLanguage = "auto"
) {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  }

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }

  // Clean out markdown, filepath blocks, code blocks, and <thought> tags before vocalizing
  let cleanText = text
    .replace(/^\[EMOTION:\s*\w+\]\s*/gi, "")
    .replace(/\[EMOTION:\s*\w+\]/gi, "")
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/```filepath:[^\n]*\n[\s\S]*?```/gi, "Project files generated.")
    .replace(/```[\s\S]*?```/gi, "Code snippet omitted.")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*#_`~>|]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  const activeProfile =
    profile ||
    (typeof window !== "undefined"
      ? (localStorage.getItem("steve_voice_profile") as VoiceProfile) || "natural_male"
      : "natural_male");

  const activeLang =
    preferredLang ||
    (typeof window !== "undefined"
      ? (localStorage.getItem("steve_voice_lang") as VoiceLanguage) || "auto"
      : "auto");

  const maleVoice = getSteveMaleVoice(activeProfile, activeLang, cleanText);
  const hasNativeUrVoice = Boolean(
    maleVoice && (maleVoice.lang.startsWith("ur") || maleVoice.lang.startsWith("pa") || maleVoice.name.toLowerCase().includes("urdu") || maleVoice.name.toLowerCase().includes("punjabi"))
  );

  // If no native Urdu/Punjabi TTS engine is available on the OS, transliterate native script into Roman script
  cleanText = convertScriptToRomanIfNeeded(cleanText, hasNativeUrVoice);

  // If text is Roman Urdu/Punjabi, apply phonetic smoothing
  const detected = detectTextLanguageHint(cleanText);
  if (detected === "roman_ur" || detected === "roman_pa" || activeLang === "roman-urdu" || activeLang === "punjabi") {
    cleanText = smoothRomanPhonetics(cleanText);
  }

  if (!cleanText) {
    onEnd?.();
    return;
  }

  if (speechKeepaliveInterval) {
    clearInterval(speechKeepaliveInterval);
    speechKeepaliveInterval = null;
  }
  window.speechSynthesis.cancel();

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

      // Voice acoustic parameters matching emotion & crisp, professional reference
      if (emotion === "excited" || emotion === "happy") {
        utterance.pitch = 0.98;
        utterance.rate = 1.04;
      } else if (emotion === "empathetic" || emotion === "calm") {
        utterance.pitch = 0.92;
        utterance.rate = 0.97;
      } else if (emotion === "focused" || emotion === "vigilant") {
        utterance.pitch = 0.94;
        utterance.rate = 1.01;
      } else if (activeProfile === "deep_male") {
        utterance.pitch = 0.85;
        utterance.rate = 1.0;
      } else {
        utterance.pitch = 0.95;
        utterance.rate = 1.0;
      }

      utterance.onstart = () => {
        onStart?.();
      };

      utterance.onend = () => {
        if (speechKeepaliveInterval) {
          clearInterval(speechKeepaliveInterval);
          speechKeepaliveInterval = null;
        }
        currentUtterance = null;
        onEnd?.();
      };

      utterance.onerror = (e) => {
        if (speechKeepaliveInterval) {
          clearInterval(speechKeepaliveInterval);
          speechKeepaliveInterval = null;
        }
        currentUtterance = null;
        if (e.error === "interrupted" || e.error === "canceled") return;
        console.warn("Speech synthesis error:", e);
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
  }, 60);
}

export function useVoice(onTranscriptReceived?: (text: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoRead, setAutoRead] = useState(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("steve_auto_read");
      return stored !== null ? stored === "true" : true;
    }
    return true;
  });
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile>(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("steve_voice_profile") as VoiceProfile) || "natural_male";
    }
    return "natural_male";
  });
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

  // Warm up voices and listen for profile & language changes
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      setHasTTSSupport(true);
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }

    const handleProfileChange = (e: Event) => {
      const custom = e as CustomEvent<VoiceProfile>;
      if (custom.detail) {
        setVoiceProfile(custom.detail);
      }
    };

    const handleLangChange = (e: Event) => {
      const custom = e as CustomEvent<VoiceLanguage>;
      if (custom.detail) {
        setVoiceLang(custom.detail);
        if (recognitionRef.current) {
          recognitionRef.current.lang = custom.detail === "auto" ? "en-US" : custom.detail;
        }
      }
    };

    window.addEventListener("steve:voice-profile-changed", handleProfileChange);
    window.addEventListener("steve:voice-lang-changed", handleLangChange);
    return () => {
      window.removeEventListener("steve:voice-profile-changed", handleProfileChange);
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
        voiceProfile,
        emotion,
        voiceLang
      );
    },
    [hasTTSSupport, autoRead, voiceProfile, voiceLang, isListening]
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
  }, [stopSpeaking]);

  const updateVoiceProfile = useCallback((profile: VoiceProfile) => {
    setVoiceProfile(profile);
    if (typeof window !== "undefined") {
      localStorage.setItem("steve_voice_profile", profile);
      window.dispatchEvent(new CustomEvent("steve:voice-profile-changed", { detail: profile }));
    }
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
