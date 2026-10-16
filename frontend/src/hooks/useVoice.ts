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

/**
 * Filter out female voices to prevent Steve from defaulting to a female voice.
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
 * Prioritize and lock natural English male voices (Edge Neural, Chrome, Safari)
 * Matching the reference audio profile (English Male, crisp, calm, confident, professional).
 */
export function getSteveMaleVoice(profile: VoiceProfile | string = "natural_male"): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = cachedVoices.length > 0 ? cachedVoices : loadVoices();
  if (!voices || voices.length === 0) return null;

  // Filter out all known female voices first
  const nonFemaleVoices = voices.filter((v) => !isFemaleVoice(v));
  const candidatePool = nonFemaleVoices.length > 0 ? nonFemaleVoices : voices;

  let keywords: string[] = [];

  if (profile === "british_male") {
    keywords = [
      "Daniel",
      "Oliver",
      "Google UK English Male",
      "Microsoft George",
      "en-GB",
    ];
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
    keywords = [
      "Microsoft David Desktop",
      "Alex",
      "Fred",
      "David",
      "Male",
    ];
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

  // 1. Search candidate pool with prioritized male keywords
  for (const kw of keywords) {
    const match = candidatePool.find((v) => v.name.toLowerCase().includes(kw.toLowerCase()));
    if (match) return match;
  }

  // 2. Fallback: Any English voice containing 'male'
  const englishMale = candidatePool.find(
    (v) => v.lang.startsWith("en") && v.name.toLowerCase().includes("male")
  );
  if (englishMale) return englishMale;

  // 3. Fallback: Any non-female English voice
  const englishAny = candidatePool.find((v) => v.lang.startsWith("en"));
  if (englishAny) return englishAny;

  // 4. Fallback to candidatePool first item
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
 * Vocalize text as Steve with male voice tuning, pitch adjustment, and Markdown cleanup.
 */
export function speakAsSteve(
  text: string,
  onStart?: () => void,
  onEnd?: () => void,
  profile?: VoiceProfile | string,
  emotion?: SteveEmotion
) {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    // Always wake up speech synthesis if Chrome suspended the audio pipeline
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  }

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return;
  }

  // Clean out markdown symbols, code blocks, emotion tags, and <thought> tags before vocalizing
  const cleanText = text
    .replace(/^\[EMOTION:\s*\w+\]\s*/gi, "")
    .replace(/\[EMOTION:\s*\w+\]/gi, "")
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/```[\s\S]*?```/gi, "Code snippet omitted.")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*#_`~>]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1") // clean links [text](url) -> text
    .replace(/\s+/g, " ")
    .trim();

  if (!cleanText) {
    onEnd?.();
    return;
  }

  // Clear previous timers & cancel prior utterances
  if (speechKeepaliveInterval) {
    clearInterval(speechKeepaliveInterval);
    speechKeepaliveInterval = null;
  }
  window.speechSynthesis.cancel();

  // Short delay to let the browser audio pipeline flush
  setTimeout(() => {
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }

      const utterance = new SpeechSynthesisUtterance(cleanText);
      currentUtterance = utterance;

      const activeProfile =
        profile ||
        (typeof window !== "undefined"
          ? (localStorage.getItem("steve_voice_profile") as VoiceProfile) || "natural_male"
          : "natural_male");

      const maleVoice = getSteveMaleVoice(activeProfile);
      if (maleVoice) {
        utterance.voice = maleVoice;
      }

      // Voice acoustic parameters matching emotion & crisp, professional reference
      if (emotion === "excited" || emotion === "happy") {
        utterance.pitch = 0.98; // warm and upbeat male voice
        utterance.rate = 1.04;
      } else if (emotion === "empathetic" || emotion === "calm") {
        utterance.pitch = 0.92; // reassuring, steady male voice
        utterance.rate = 0.97;
      } else if (emotion === "focused" || emotion === "vigilant") {
        utterance.pitch = 0.94; // crisp, executive male voice
        utterance.rate = 1.01;
      } else if (activeProfile === "deep_male") {
        utterance.pitch = 0.85; // Lower, deeper male resonance
        utterance.rate = 1.0;
      } else {
        utterance.pitch = 0.95; // Calm, authoritative male tone
        utterance.rate = 1.0;   // Natural conversational tempo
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
        // Ignore user-initiated cancels or pipeline flush interruptions
        if (e.error === "interrupted" || e.error === "canceled") return;
        console.warn("Speech synthesis error:", e);
        onEnd?.();
      };

      // Chrome keeps long utterances alive by toggling pause/resume periodically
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
  const [hasSTTSupport, setHasSTTSupport] = useState(false);
  const [hasTTSSupport, setHasTTSSupport] = useState(false);
  const [transcript, setTranscript] = useState("");

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Warm up voices and listen for profile changes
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
    window.addEventListener("steve:voice-profile-changed", handleProfileChange);
    return () => {
      window.removeEventListener("steve:voice-profile-changed", handleProfileChange);
    };
  }, []);

  // Initialize SpeechRecognition
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (SpeechRecognition) {
        setHasSTTSupport(true);
        const recognition = new SpeechRecognition() as SpeechRecognitionInstance;
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = "en-US";

        recognition.onstart = () => {
          setIsListening(true);
          // If Steve is speaking, cancel speech immediately to listen to user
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
  }, [onTranscriptReceived]);

  const startListening = useCallback(() => {
    if (!recognitionRef.current) return;
    try {
      setTranscript("");
      recognitionRef.current.start();
    } catch (e) {
      console.warn("Could not start speech recognition:", e);
    }
  }, []);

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

  /**
   * Speak response using Web Speech Synthesis locked to Steve's male voice profile.
   */
  const speak = useCallback(
    (rawText: string, emotion?: SteveEmotion) => {
      if (!hasTTSSupport || typeof window === "undefined" || !autoRead) return;

      // Ensure half-duplex switching: pause microphone before vocalizing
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
        emotion
      );
    },
    [hasTTSSupport, autoRead, voiceProfile, isListening]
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

  return {
    isListening,
    isSpeaking,
    autoRead,
    hasSTTSupport,
    hasTTSSupport,
    transcript,
    voiceProfile,
    updateVoiceProfile,
    startListening,
    stopListening,
    toggleListening,
    speak,
    stopSpeaking: stopSpeakingHandler,
    toggleAutoRead,
  };
}
