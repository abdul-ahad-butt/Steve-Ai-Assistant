import { useState, useEffect, useRef, useCallback } from "react";

// SpeechRecognition type polyfill for Web Speech API
interface SpeechRecognitionInstance extends EventTarget {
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

export function useVoice(onTranscriptReceived?: (text: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoRead, setAutoRead] = useState(true);
  const [hasSTTSupport, setHasSTTSupport] = useState(false);
  const [hasTTSSupport, setHasTTSSupport] = useState(false);
  const [transcript, setTranscript] = useState("");

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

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
          console.warn("[VOICE] Speech recognition error:", event.error);
          setIsListening(false);
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
      }

      if ("speechSynthesis" in window) {
        setHasTTSSupport(true);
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
   * Speak response using Web Speech Synthesis.
   * Strips out <thought>...</thought> tags, code blocks, and markdown.
   */
  const speak = useCallback(
    (rawText: string) => {
      if (!hasTTSSupport || typeof window === "undefined" || !autoRead) return;

      window.speechSynthesis.cancel();

      // Strip <thought> blocks completely
      let cleanText = rawText.replace(/<thought>[\s\S]*?<\/thought>/gi, "").trim();

      // Strip code blocks
      cleanText = cleanText.replace(/```[\s\S]*?```/g, "Code block provided on screen.");

      // Strip markdown symbols (#, *, _, `, >)
      cleanText = cleanText
        .replace(/[#*_`~>-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (!cleanText) return;

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = "en-US";
      utterance.rate = 1.05; // Natural crisp cadence
      utterance.pitch = 0.95; // Slightly deeper, authoritative voice tone

      // Pick preferred English voice if available
      const voices = window.speechSynthesis.getVoices();
      const preferred = voices.find(
        (v) =>
          v.lang.startsWith("en") &&
          (v.name.includes("Natural") ||
            v.name.includes("Google") ||
            v.name.includes("Daniel") ||
            v.name.includes("Alex"))
      );
      if (preferred) {
        utterance.voice = preferred;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [hasTTSSupport, autoRead]
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  }, []);

  const toggleAutoRead = useCallback(() => {
    setAutoRead((prev) => {
      if (prev) {
        stopSpeaking();
      }
      return !prev;
    });
  }, [stopSpeaking]);

  return {
    isListening,
    isSpeaking,
    autoRead,
    hasSTTSupport,
    hasTTSSupport,
    transcript,
    startListening,
    stopListening,
    toggleListening,
    speak,
    stopSpeaking,
    toggleAutoRead,
  };
}
