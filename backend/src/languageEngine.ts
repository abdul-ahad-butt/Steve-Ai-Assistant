/**
 * Steve Real-Time Multilingual Intelligence & Session Language Lock Engine
 *
 * Supports fluent auto-detection & explicit per-session switching across:
 *   - English ("en")
 *   - Urdu Nastaliq ("ur")
 *   - Roman Urdu / Hinglish ("roman_ur")
 *   - Hindi Devanagari ("hi")
 *   - Roman Punjabi ("roman_pa"), Spanish ("es"), French ("fr"), Arabic ("ar"), or custom named languages.
 */

export interface TurnLanguageInfo {
  detectedLanguage:
    | "en"
    | "ur"
    | "roman_ur"
    | "roman_pa"
    | "hi"
    | "es"
    | "fr"
    | "ar"
    | "code_switch"
    | string;
  scriptMode: "latin" | "perso_arabic" | "devanagari" | "code_switch" | "unicode";
  ttsLocale: string;
  isCodeSwitch: boolean;
  lockInstruction: string;
  label: string;
}

export interface ExplicitLanguageSwitch {
  language: string;
  label: string;
}

const LANG_LABEL_MAP: Record<string, string> = {
  auto: "Auto-Detect",
  en: "English",
  ur: "Urdu (اردو)",
  roman_ur: "Roman Urdu",
  hi: "Hindi (हिन्दी)",
  roman_pa: "Roman Punjabi",
  es: "Español",
  fr: "Français",
  ar: "Arabic (العربية)",
};

export function getLanguageDisplayLabel(code: string): string {
  const norm = normalizeLanguageCode(code);
  return LANG_LABEL_MAP[norm] || code;
}

export function normalizeLanguageCode(raw?: string | null): string {
  const clean = String(raw || "auto").trim().toLowerCase();
  if (!clean || clean === "auto" || clean === "auto-detect" || clean === "autodetect") {
    return "auto";
  }
  if (clean === "en" || clean.startsWith("en-") || clean === "english") return "en";
  if (clean === "roman_ur" || clean === "roman-urdu" || clean === "roman urdu" || clean === "hinglish") {
    return "roman_ur";
  }
  if (clean === "ur" || clean === "ur-pk" || clean === "ur-in" || clean === "urdu") return "ur";
  if (clean === "hi" || clean === "hi-in" || clean === "hindi" || clean === "हिन्दी") return "hi";
  if (clean === "roman_pa" || clean === "punjabi" || clean === "pa-in") return "roman_pa";
  if (clean === "es" || clean === "es-es" || clean === "spanish" || clean === "español") return "es";
  if (clean === "fr" || clean === "fr-fr" || clean === "french" || clean === "français") return "fr";
  if (clean === "ar" || clean === "ar-sa" || clean === "arabic" || clean === "العربية") return "ar";
  return clean;
}

/**
 * Parses explicit user requests to switch or lock Steve's response language.
 * Examples:
 *   - "speak in Urdu", "Urdu mein baat karo", "اردو میں بات کریں" -> "ur"
 *   - "reply in Roman Urdu", "Roman Urdu mein baat karo" -> "roman_ur"
 *   - "talk in Hindi", "Hindi mein bolo", "हिन्दी में बात करो" -> "hi"
 *   - "switch to English", "speak English" -> "en"
 *   - "switch back to auto-detect", "auto detect language" -> "auto"
 */
export function parseExplicitLanguageSwitch(text: string): ExplicitLanguageSwitch | null {
  const raw = (text || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  // Check back to auto-detect first
  if (
    /\b(auto[\s-]?detect|switch\s+back\s+to\s+auto|reset\s+language|default\s+language|auto\s+language)\b/i.test(
      lower
    )
  ) {
    return { language: "auto", label: "Auto-Detect" };
  }

  // Roman Urdu BEFORE generic "urdu" so "Roman Urdu mein baat karo" never misroutes to Nastaliq Urdu
  if (
    /\b(speak|talk|reply|chat|respond|write|answer|switch|use|baat\s+karo|baat\s+karein|likho|bolo|bolen|jawab\s+do|karo|mode)\b[\s\w,:]*\broman[\s-]?urdu\b/i.test(
      lower
    ) ||
    /\broman[\s-]?urdu\s+(mein|me|mn|m|mode|only)\b/i.test(lower) ||
    /\bhinglish\s+(mein|me|mode|only)\b/i.test(lower) ||
    /^(in\s+)?roman[\s-]?urdu[\s!.]*$/i.test(lower)
  ) {
    return { language: "roman_ur", label: "Roman Urdu" };
  }

  // Nastaliq Urdu
  if (
    /\b(speak|talk|reply|chat|respond|write|answer|switch|use|translate\s+to|baat\s+karo|baat\s+karein|likho|bolo|bolen|jawab\s+do)\b[\s\w,:]*\burdu\b/i.test(
      lower
    ) ||
    /\burdu\s+(mein|me|mn|script|mode|only|likho|bolo)\b/i.test(lower) ||
    /(اردو\s+میں\s+(بات|جواب|لکھیں|بولیں)|اب\s+اردو\s+میں)/.test(raw) ||
    /^(in\s+)?urdu[\s!.]*$/i.test(lower)
  ) {
    return { language: "ur", label: "Urdu (اردو)" };
  }

  // Hindi (Devanagari)
  if (
    /\b(speak|talk|reply|chat|respond|write|answer|switch|use|baat\s+karo|baat\s+karein|likho|bolo|bolen|jawab\s+do)\b[\s\w,:]*\bhindi\b/i.test(
      lower
    ) ||
    /\bhindi\s+(mein|me|main|mn|mode|only|likho|bolo)\b/i.test(lower) ||
    /(हिन्दी|हिंदी)\s*में/.test(raw) ||
    /^(in\s+)?hindi[\s!.]*$/i.test(lower)
  ) {
    return { language: "hi", label: "Hindi (हिन्दी)" };
  }

  // English
  if (
    /\b(speak|talk|reply|chat|respond|write|answer|switch|use|baat\s+karo|likho|bolo)\b[\s\w,:]*\benglish\b/i.test(
      lower
    ) ||
    /\benglish\s+(mein|me|only|mode)\b/i.test(lower) ||
    /^(in\s+)?english[\s!.]*$/i.test(lower)
  ) {
    return { language: "en", label: "English" };
  }

  // Named common languages
  const otherLangs: Array<[RegExp, string, string]> = [
    [/\b(speak|talk|reply|write|switch)\b[\s\w,:]*\bspanish\b/i, "es", "Español"],
    [/\b(speak|talk|reply|write|switch)\b[\s\w,:]*\bfrench\b/i, "fr", "Français"],
    [/\b(speak|talk|reply|write|switch)\b[\s\w,:]*\barabic\b/i, "ar", "Arabic (العربية)"],
    [/\b(speak|talk|reply|write|switch)\b[\s\w,:]*\bpunjabi\b/i, "roman_pa", "Roman Punjabi"],
  ];
  for (const [re, code, label] of otherLangs) {
    if (re.test(lower)) {
      return { language: code, label };
    }
  }

  // Arbitrary "speak/reply/talk to me in <Language>"
  const customMatch = lower.match(
    /\b(?:speak|talk(?:\s+to\s+me)?|reply|respond|chat|write)\s+(?:only\s+)?in\s+([a-z]{3,18})\b/i
  );
  if (customMatch && !["this", "that", "here", "code", "json", "brief", "short", "detail", "details"].includes(customMatch[1])) {
    const langName = customMatch[1].charAt(0).toUpperCase() + customMatch[1].slice(1);
    return { language: customMatch[1].toLowerCase(), label: langName };
  }

  return null;
}

function buildLockForLanguageCode(code: string, sampleText = ""): TurnLanguageInfo {
  const norm = normalizeLanguageCode(code);
  switch (norm) {
    case "ur":
      return {
        detectedLanguage: "ur",
        scriptMode: "perso_arabic",
        ttsLocale: "ur-PK",
        isCodeSwitch: false,
        label: "Urdu (اردو)",
        lockInstruction:
          "CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply 100% in natural, eloquent **Urdu (اردو)** using proper Urdu Nastaliq script. Keep code blocks, file paths, tool JSON, and CLI commands exact, while writing all explanations and conversation cleanly in Urdu.",
      };
    case "roman_ur":
      return {
        detectedLanguage: "roman_ur",
        scriptMode: "latin",
        ttsLocale: "ur-PK",
        isCodeSwitch: false,
        label: "Roman Urdu",
        lockInstruction:
          "CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply 100% in natural, conversational **Roman Urdu / Hinglish** using ONLY the Latin alphabet (A-Z). Keep technical engineering/security terms (React, API, Worker, ADB, CLI) intact cleanly, and NEVER use Arabic/Urdu script characters.",
      };
    case "hi":
      return {
        detectedLanguage: "hi",
        scriptMode: "devanagari",
        ttsLocale: "hi-IN",
        isCodeSwitch: false,
        label: "Hindi (हिन्दी)",
        lockInstruction:
          "CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply 100% in natural, clear **Hindi (हिन्दी)** using Devanagari script. Keep code blocks, file paths, tool JSON, and CLI commands exact, while keeping all conversational text fluent in Hindi.",
      };
    case "roman_pa":
      return {
        detectedLanguage: "roman_pa",
        scriptMode: "latin",
        ttsLocale: "pa-IN",
        isCodeSwitch: false,
        label: "Roman Punjabi",
        lockInstruction:
          "CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply 100% in natural, fluent **Roman Punjabi** using the Latin alphabet (A-Z).",
      };
    case "es":
      return {
        detectedLanguage: "es",
        scriptMode: "latin",
        ttsLocale: "es-ES",
        isCodeSwitch: false,
        label: "Español",
        lockInstruction:
          "CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply 100% in fluent, natural **Spanish**.",
      };
    case "fr":
      return {
        detectedLanguage: "fr",
        scriptMode: "latin",
        ttsLocale: "fr-FR",
        isCodeSwitch: false,
        label: "Français",
        lockInstruction:
          "CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply 100% in fluent, natural **French**.",
      };
    case "ar":
      return {
        detectedLanguage: "ar",
        scriptMode: "perso_arabic",
        ttsLocale: "ar-SA",
        isCodeSwitch: false,
        label: "Arabic (العربية)",
        lockInstruction:
          "CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply 100% in fluent, natural **Arabic (العربية)** while preserving code blocks and tool JSON cleanly.",
      };
    case "en":
      return {
        detectedLanguage: "en",
        scriptMode: "latin",
        ttsLocale: "en-US",
        isCodeSwitch: false,
        label: "English",
        lockInstruction:
          "CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply 100% in crisp, warm, expert **English**." +
          (sampleText ? "" : ""),
      };
    default:
      return {
        detectedLanguage: norm,
        scriptMode: "unicode",
        ttsLocale: "en-US",
        isCodeSwitch: false,
        label: getLanguageDisplayLabel(norm),
        lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: Reply fluently in **${getLanguageDisplayLabel(norm)}** while keeping code blocks and tool calls accurate.`,
      };
  }
}

export function detectTurnLanguage(latestMessage: string, uiOrSessionLang?: string): TurnLanguageInfo {
  const text = (latestMessage || "").trim();
  const lower = text.toLowerCase();

  // Check if user just issued an explicit language switch command inside this message
  const explicitSwitch = parseExplicitLanguageSwitch(text);
  const effectiveMode = explicitSwitch ? explicitSwitch.language : normalizeLanguageCode(uiOrSessionLang);

  if (effectiveMode !== "auto") {
    return buildLockForLanguageCode(effectiveMode, text);
  }

  // 1. Phonetic English greetings transcribed into Urdu STT (e.g. "ہیلو سٹیو")
  const phoneticEnglishUrdu =
    /^(ہیلو|ہائے|سٹیو|سٹی|ہاؤ\s*آر\s*یو|تھینک\s*یو|اوکے|ہیلو\s*سٹی|ہیلو\s*سٹیو)[\s!?.]*$/i;
  if (phoneticEnglishUrdu.test(text.replace(/[\s\-_]+/g, " ").trim())) {
    return buildLockForLanguageCode("en", text);
  }

  // 2. Urdu Nastaliq / Perso-Arabic Script (Urdu-specific letters ے ٹ ڈ ڑ ں ہ گھ کھ چھ)
  if (/[\u0600-\u06FF]/.test(text)) {
    const hasUrduDistinct = /[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06D2\u06AF\u0686\u067E]/.test(text);
    const arabicMarkers = /(السلام\s+عليكم|كيف\s+حال|مرحبا|شكرا|أهلا)/.test(text);
    if (arabicMarkers && !hasUrduDistinct) {
      return buildLockForLanguageCode("ar", text);
    }
    return buildLockForLanguageCode("ur", text);
  }

  // 3. Devanagari Hindi Script
  if (/[\u0900-\u097F]/.test(text)) {
    return buildLockForLanguageCode("hi", text);
  }

  // 4. Spanish
  if (
    /\b(hola|como\s+estas|cómo\s+estás|buenos\s+dias|buenas\s+tardes|buenas\s+noches|gracias|por\s+favor|que\s+tal|ayuda|amigo)\b/i.test(
      lower
    )
  ) {
    return buildLockForLanguageCode("es", text);
  }

  // 5. French
  if (
    /\b(bonjour|salut|comment\s+allez|comment\s+ca\s+va|comment\s+ça\s+va|merci|s'il\s+vous\s+pla[iî]t|aujourd'hui)\b/i.test(
      lower
    )
  ) {
    return buildLockForLanguageCode("fr", text);
  }

  // 6. Roman Urdu / Hinglish (comprehensive colloquial & engineering vocabulary)
  const romanUrduTokens =
    /\b(ass?lam[uo]?|ass?al[a-z]*|salam|slam|walaikum|walikum|alaikum|wsalam|aoa|kya|kia|kaya|kiya|hai|hain|haa|hy|hyn|hoon|hun|hn|hu|ho|mein|main|mn|men|mujhe|mujh|mjhe|mjh|mera|meri|mere|apka|aapka|apki|aapki|tere|teri|tera|banao|bana|batao|batain|batayein|dikhao|samjhao|bolo|bolen|sunao|sunayein|aap|ap|tum|tm|tu|kaise|kese|kesay|kaisa|kaisi|kyun|kahan|kab|theek|thik|thek|teek|tik|karo|karein|karna|krna|kardo|kar\s+do|bana\s+do|dekh|dekho|lagao|chalao|chala|kar|kr|raha|rha|rahe|rhe|rahi|rhi|bhai|bhaiya|yaar|yar|dost|chahiye|chahte|shukriya|shukria|madad|kaam|kam|masla|kharab|samajh|suno|bohat|bohot|bht|abhi|kis\s+tarah|haal|hal|ahwal|kuch|kuchh|kch|acha|achha|bilkul|zaroor|theek-thaak|alhamdulillah|namaste|kaisa\s+hai|sab\s+theek)\b/i;
  const englishTokens =
    /\b(the|is|are|you|how|what|code|project|app|build|fix|run|error|can|please|help|check|view|screen|file|device|usb|phone|install)\b/i;

  const hasRomanUrdu = romanUrduTokens.test(lower);
  const hasEnglish = englishTokens.test(lower);

  if (hasRomanUrdu && hasEnglish) {
    const base = buildLockForLanguageCode("roman_ur", text);
    return {
      ...base,
      detectedLanguage: "code_switch",
      scriptMode: "code_switch",
      isCodeSwitch: true,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is conversing in Hinglish / Roman Urdu mixed with English technical terms ("${text.slice(0, 60)}"). Reply naturally in **Roman Urdu** using ONLY the Latin alphabet (A-Z), keeping technical terms intact. NEVER define or translate their message.`,
    };
  }

  if (hasRomanUrdu) {
    return buildLockForLanguageCode("roman_ur", text);
  }

  // 7. Roman Punjabi
  const romanPunjabiTokens =
    /\b(ki\s+haal|haal\s+aa|tusi|tuhada|tuhanu|menu|mainu|vadiya|wadhiya|dasso|daso|kiddan|kida|sat\s*sri\s*akal|changa|veer|paaji|paji|kiven|kithe)\b/i;
  if (romanPunjabiTokens.test(lower)) {
    return buildLockForLanguageCode("roman_pa", text);
  }

  // 8. Default: English
  return buildLockForLanguageCode("en", text);
}

export function detectTurnLanguageLock(latestMessage: string, uiOrSessionLang?: string): string {
  return detectTurnLanguage(latestMessage, uiOrSessionLang).lockInstruction;
}

export function buildLanguageDirective(requestedLang = "auto"): string {
  const norm = normalizeLanguageCode(requestedLang);
  const activeModeNote =
    norm === "auto"
      ? "Auto-Detect active: mirror the exact language and script of the user's message dynamically."
      : `Session Language Locked to **${getLanguageDisplayLabel(norm)}**: respond consistently in ${getLanguageDisplayLabel(norm)} until switched.`;

  return `### CRITICAL MULTILINGUAL & SCRIPT ENGINE (MANDATORY):
- ${activeModeNote}
- Support fluent engineering, troubleshooting, device operations, and conversation in ANY language requested—excelling in **English**, **Urdu (اردو Nastaliq script)**, **Roman Urdu / Hinglish (Latin A-Z script)**, and **Hindi (हिन्दी Devanagari script)**.
- Language-switching obedience: If the user asks to switch languages (e.g. "speak in Urdu", "Roman Urdu mein baat karo", "talk in Hindi", "switch back to auto-detect"), obey IMMEDIATELY in that exact language & script.
- Script matching rules:
  - English -> Crisp, natural English.
  - Urdu lock or Urdu script input -> Authentic, fluent Urdu (اردو) script (keep code blocks, URLs, and CLI commands exact).
  - Roman Urdu / Hinglish lock or Roman Urdu input -> Natural Roman Urdu in Latin alphabet ONLY (never Nastaliq script unless requested).
  - Hindi lock or Devanagari input -> Fluent Hindi (हिन्दी) in Devanagari script (keep code blocks and CLI commands exact).
- NEVER define, translate, or lecture the user about foreign greetings or phrases unless asked.
- Start your reply with [EMOTION: happy | focused | empathetic | excited | vigilant | calm].`;
}

export function resolveVoiceForLanguage(
  language = "auto",
  sampleText = ""
): {
  voiceId: string;
  googleLang: string;
  effectiveLang: string;
} {
  const norm = normalizeLanguageCode(language);
  const detected = norm === "auto" ? detectTurnLanguage(sampleText, "auto").detectedLanguage : norm;

  switch (detected) {
    case "ur":
      return { voiceId: "ur-PK-AsadNeural", googleLang: "ur", effectiveLang: "ur" };
    case "hi":
      return { voiceId: "hi-IN-MadhurNeural", googleLang: "hi", effectiveLang: "hi" };
    case "roman_ur":
    case "roman_pa":
    case "code_switch":
      return { voiceId: "hi-IN-MadhurNeural", googleLang: "hi", effectiveLang: "roman_ur" };
    case "es":
      return { voiceId: "es-ES-AlvaroNeural", googleLang: "es", effectiveLang: "es" };
    case "fr":
      return { voiceId: "fr-FR-HenriNeural", googleLang: "fr", effectiveLang: "fr" };
    case "ar":
      return { voiceId: "ar-SA-HamedNeural", googleLang: "ar", effectiveLang: "ar" };
    default:
      return { voiceId: "hi-IN-MadhurNeural", googleLang: "en", effectiveLang: "en" };
  }
}
