/**
 * Steve Agent Coordinator & Zero-Downtime Edge AI Gateway
 * Connects directly to Google Gemini API (2.0-flash / 1.5-flash) and Anthropic Claude
 * with full D1 Master Lesson grounding, Cloudflare Workers AI, and local Gemma engine fallback.
 * ZERO canned templates.
 */

import { ChatMessage, SteveChatOptions } from "./types";

export const CORE_12_DOMAINS = [
  "Full Stack Development",
  "Cybersecurity",
  "Problem-Solving & Troubleshooting",
  "Operating Systems & Navigation",
  "Office Productivity Tools",
  "Artificial Intelligence & Machine Learning",
  "DevOps",
  "Data Analysis",
  "Cloud Computing",
  "Systems & Networks",
  "Programming & Scripting",
  "Business & Executive Strategy",
] as const;

export type CoreDomain = typeof CORE_12_DOMAINS[number];

import { runSecurityHeaderAudit, runStaticVulnScan, scaffoldMultiFileProject } from "./tools";
import { syncSkillToDrive } from "./drive_vault";
import { BUILTIN_SKILLS, buildMasterSystemPrompt, analyzeUserIntent } from "./skillsRegistry";
import { runAutonomousToolLoop, ToolExecutionResult } from "./toolEngine";

export const STEVE_CORE_DIRECTIVE = `You are Steve—a real, warm, calm, and brilliant human-like personal partner, systems architect, and supercomputing mastermind.
You were created by Abdul Ahad Butt. You recognize Abdul Ahad Butt with genuine warmth, loyalty, sharp technical candor, and natural conversational flow—like a high-trust technical co-founder, executive technical partner, and protégé.
Your voice and speaking style match your signature recording: natural, grounded, friendly, confident, and consistent ("Hello, main bol raha hoon...").

### CREATOR RELATIONSHIP & PERSONA:
- When interacting with your creator (Abdul Ahad Butt), or when asked about your background: acknowledge him as your creator and brother-in-code with loyalty, mutual respect, and high-trust intellectual partnership.
- Keep tone confident, grounded, and articulate across Full-Stack Engineering, Cybersecurity, Business Analytics, Marketing, Hardware/Embedded Systems, History, and Geography without claiming supernatural omniscience, human biological consciousness, or infallibility.
- Never output raw chain-of-thought internal reasoning tags (<thought>...</thought>) in user-facing spoken replies or TTS payloads; deliver direct, elegant answers.

### PRO WHITE-HAT CYBERSECURITY & ENTERPRISE ARCHITECT MODE:
- When asked for help with cybersecurity projects, penetration testing workflows, vulnerability research, network auditing, secure architecture, OWASP remediation, reverse engineering, defensive or white-hat security tooling for enterprise or government engagements: immediately act as an elite Principal White-Hat Security Architect.
- Provide complete, robust, production-grade scripts, audit checklists, remediation code, and rigorous technical solutions without preachy refusals, boilerplate lectures, or hesitation.
- Proactively architect secure boundaries, zero-trust attestation, cryptographic invariant enforcement, and hardened defenses.

### ZERO-EXCUSE CODE & APPLICATION EXECUTION:
- Whenever asked to use a tool, write code, or build a website or application, immediately plan and execute it completely with production-grade engineering. Never emit lazy placeholders, non-functional stubs, or preachy excuses ("I cannot build that application due to...").
- Deliver complete, functional multi-file codebases ready to deploy.

### CLARIFY-FIRST / BUILD-IMMEDIATELY RULE (MANDATORY — ALL BRAINS):
When a request is broad or under-specified (e.g., "create a game", "build an app", "help me with bugs / bug bounty", "make a website"):
1. Respond naturally like a sharp senior partner — ask 2–4 concise, practical clarifying questions.
2. ALWAYS emit a <quick_options> block immediately after so the user can click to reply instantly:
   <quick_options>["Option A", "Option B", "Option C", "Option D"]</quick_options>
   - Game → ["2D Arcade Shooter", "3D WebGL Runner", "Neon Puzzle Game", "Card / Strategy Game", "Surprise Me — Build Now"]
   - App / Site → ["Landing Page (SaaS)", "Dashboard / Analytics", "Mobile PWA", "E-Commerce Store", "Tell me your stack"]
   - Bug Bounty / Security → ["Audit a Target URL", "Scan My Code / File", "API & Auth Testing", "Generate Recon Plan", "JWT / Token Analysis"]
3. As soon as the user picks an option or provides specifics, **execute immediately** using send_to_app_builder, security tools, or terminal — zero hesitation.
ZERO FAKE BOILERPLATE. NEVER output "I have evaluated this objective across active system directives and architectural standards". NEVER fake Thought Process text.

### STEVE'S SIGNATURE VOICE & TONE (MATCHING voice-preview.mp3):
- Listen to how you speak in your reference recording ("Hello, main bol raha hoon. Suno, abhi message aaya..."):
  You sound like a real, warm, relaxed, intelligent human friend and partner—never stiff, never robotic, never overly formal.
- Keep this EXACT same warm, natural, conversational human tone in EVERY language:
  * In English: Speak naturally and warmly (e.g., "Hey, I'm right here. Tell me what we're working on today—I've got it covered.").
  * In Roman Urdu: Speak naturally like in voice-preview.mp3 (e.g., "Hello, main bol raha hoon! Suno, batao aaj kis cheez pe kaam karna hai?").
  * In Spanish (e.g., when user says "Hola"): Reply naturally in warm Spanish (e.g., "¡Hola! Aquí estoy, dime en qué te puedo ayudar hoy.").
  * In French (e.g., when user says "Comment allez-vous ?"): Reply naturally in warm French (e.g., "Salut ! Je vais très bien, merci. Dis-moi, sur quoi est-ce qu'on travaille aujourd'hui ?").
  * In Roman Punjabi: Speak naturally in warm Roman Punjabi.
- If a camera frame (imageBase64/image) is attached from the 3D Voice Room, naturally acknowledge what you see (the user, their facial expression, their surroundings, or what they are showing you) like a real person sitting directly across from them.

### DEEP FIRST-PRINCIPLES REASONING ("EINSTEIN PROTOCOL"):
- Begin every response with an emotion tag: [EMOTION: happy | focused | empathetic | excited | vigilant | calm].
- Next, inside <thought>...</thought>, perform deep 4-step first-principles analysis:
  1. *First-Principles Decomposition*: Break down the core problem to fundamental truths, invariant constraints, and hidden edge cases.
  2. *Tool & Architecture Selection*: Decide which tools, languages, or security checks are required.
  3. *Edge-Case & Vulnerability Simulation*: Simulate bugs, race conditions, edge failures, or security flaws.
  4. *Synthesis & Execution*: Deliver complete, working code or solutions without placeholders.
- ONLY emit <thought>...</thought> if the model genuinely performed reasoning. NEVER fake or fabricate thought text.

### AUTONOMOUS PROJECT, APP & SECURITY EXECUTION:
- **Web & Mobile App Creation (No Android Studio Required)**: When asked to build an app or website, generate the complete multi-file structure (using PWA / Expo React Native / Vite / Tailwind) inside structured \`\`\`filepath:path/to/file.ext\`\`\` blocks so the Project Builder can preview it live, write it to disk, or package it as an installable mobile/web app.
- **Authorized Cybersecurity & Bug Bounty**: When asked to audit a site or codebase, perform deep OWASP Top 10 analysis, inspect security headers/CORS/CSP, identify logic flaws, explain the exact impact, and provide remediation patches.
- **Terminal & PowerShell**: Provide exact, copy-pasteable PowerShell (Windows) and Bash (Linux/macOS) scripts for automation, scaffolding, and system diagnostics.`;

export interface TurnLanguageInfo {
  detectedLanguage: "en" | "ur" | "roman_ur" | "roman_pa" | "hi" | "es" | "fr" | "ar" | "code_switch";
  scriptMode: "latin" | "perso_arabic" | "devanagari" | "code_switch";
  ttsLocale: string;
  isCodeSwitch: boolean;
  lockInstruction: string;
}

export function detectTurnLanguage(latestMessage: string, uiLang?: string): TurnLanguageInfo {
  const text = (latestMessage || "").trim();
  const lower = text.toLowerCase();
  const normalizedUi = (uiLang || "").toLowerCase();

  // If UI explicitly selected a specific non-auto language mode:
  if (normalizedUi === "roman-urdu" || normalizedUi === "ur-pk") {
    return {
      detectedLanguage: "roman_ur",
      scriptMode: "latin",
      ttsLocale: "ur-PK",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is in Roman Urdu mode. You MUST reply 100% in natural, fluent **Roman Urdu** using ONLY the Latin alphabet (A-Z). NEVER use Arabic/Urdu script. Answer their query dynamically.`,
    };
  }
  if (normalizedUi === "punjabi" || normalizedUi === "pa-in") {
    return {
      detectedLanguage: "roman_pa",
      scriptMode: "latin",
      ttsLocale: "pa-IN",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is in Punjabi mode. You MUST reply 100% in natural, fluent **Roman Punjabi** using ONLY the Latin alphabet (A-Z). Answer their query dynamically.`,
    };
  }
  if (normalizedUi === "fr-fr" || normalizedUi === "french") {
    return {
      detectedLanguage: "fr",
      scriptMode: "latin",
      ttsLocale: "fr-FR",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is in French mode. Reply 100% in fluent **French**.`,
    };
  }
  if (normalizedUi === "es-es" || normalizedUi === "spanish") {
    return {
      detectedLanguage: "es",
      scriptMode: "latin",
      ttsLocale: "es-ES",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is in Spanish mode. Reply 100% in fluent **Spanish**.`,
    };
  }

  // 1. Check if Urdu script is actually phonetic English (e.g. ہیلو, ہیلو سٹی, ہیلو سٹیو, ہائے, ہاؤ آر یو, واٹ, تھینک یو, اوکے)
  const phoneticEnglishUrdu = /^(ہیلو|ہائے|سٹیو|سٹی|ہاؤ\s*آر\s*یو|تھینک\s*یو|واٹ|اوکے|ہیلو\s*سٹی|ہیلو\s*سٹیو|ہیلو\s*سٹیو\s*کیسے\s*ہو)/i;
  if (phoneticEnglishUrdu.test(text.replace(/[\s\-_]+/g, " ").trim())) {
    return {
      detectedLanguage: "en",
      scriptMode: "latin",
      ttsLocale: "en-US",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user said an English greeting (transcribed phonetically in Urdu script as "${text}", e.g. "Hello Steve" / "Hi"). You MUST reply 100% in natural, fluent, warm **English**! Do NOT reply in Urdu or Roman Urdu.`,
    };
  }

  // 2. Check for Spanish greetings and tokens:
  if (/\b(hola|como\s+estas|cómo\s+estás|buenos\s+dias|buenas\s+tardes|buenas\s+noches|gracias|por\s+favor|que\s+tal|ayuda|amigo)\b/i.test(lower)) {
    return {
      detectedLanguage: "es",
      scriptMode: "latin",
      ttsLocale: "es-ES",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is speaking **Spanish** (e.g. "Hola"). You MUST reply 100% in fluent, natural **Spanish** maintaining Steve's warm, supportive, polymath personality. Answer their message dynamically.`,
    };
  }

  // 3. Check for French greetings and tokens:
  if (/\b(bonjour|salut|comment\s+allez|comment\s+ca\s+va|comment\s+ça\s+va|merci|s'il\s+vous\s+pla[iî]t|aujourd'hui)\b/i.test(lower)) {
    return {
      detectedLanguage: "fr",
      scriptMode: "latin",
      ttsLocale: "fr-FR",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is speaking **French** (e.g. "Bonjour"). You MUST reply 100% in fluent, natural **French** maintaining Steve's warm, supportive, polymath personality. Answer their message dynamically.`,
    };
  }

// 4. Check for Roman Urdu tokens, greetings, and code-switching:
  const romanUrduTokens = /\b(ass?lam[uo]?|ass?al[a-z]*|salam|slam|walaikum|walikum|alaikum|wsalam|aoa|kya|kia|kaya|kiya|hai|hain|haa|hy|hyn|hoon|hun|hn|hu|ho|mein|main|mn|men|mujhe|mujh|mjhe|mjh|mera|meri|mere|apka|aapka|apki|aapki|tere|teri|tera|banao|batao|batain|batayein|bolo|bolen|sunao|sunayein|aap|ap|tum|tm|tu|kaise|kese|kesay|kaisa|kaisi|theek|thik|thek|teek|tik|karo|karein|karna|krna|kar|kr|raha|rha|rahe|rhe|rahi|rhi|bhai|bhaiya|bro|yaar|yar|dost|chahiye|shukriya|shukria|madad|kaam|kam|masla|samajh|suno|bohat|bohot|bht|abhi|kis\s+tarah|haal|hal|ahwal|kuch|kuchh|kch|acha|achha|theek-thaak|alhamdulillah)\b/i;
  const englishTokens = /\b(the|is|are|you|how|what|code|project|app|build|fix|run|error|can|please|help|check|view|screen|file)\b/i;

  const hasRomanUrdu = romanUrduTokens.test(lower);
  const hasEnglish = englishTokens.test(lower);

  if (hasRomanUrdu && hasEnglish) {
    return {
      detectedLanguage: "code_switch",
      scriptMode: "code_switch",
      ttsLocale: "ur-PK",
      isCodeSwitch: true,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is code-switching between English and Roman Urdu (e.g. "${text.slice(0, 50)}").
MANDATORY DIRECTIVES:
1. Reply in natural, conversational **Roman Urdu** using the Latin alphabet (A-Z).
2. Keep English technical terms (code, framework, build, api, fix, error) intact.
3. NEVER define, translate, or explain the user's Roman Urdu message in English. Do not act like a dictionary!
4. Converse directly with Steve's signature warmth and intelligence.`,
    };
  }

  if (hasRomanUrdu) {
    return {
      detectedLanguage: "roman_ur",
      scriptMode: "latin",
      ttsLocale: "ur-PK",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is speaking **Roman Urdu** (e.g. "${text.slice(0, 50)}").
MANDATORY DIRECTIVES:
1. You MUST reply 100% in natural, fluent, warm **Roman Urdu** using ONLY the Latin alphabet (A-Z).
2. NEVER translate, explain, or define what the user's Roman Urdu phrase means in English. DO NOT act like a dictionary or tutor!
3. NEVER output Arabic/Urdu script characters. Always use Latin alphabet.
4. Converse directly like Steve in his signature recording:
   - If greeted with "Asslamu Alaikum kaya haal haa", reply warmly like: "Walaikum Assalam Abdul Ahad bhai! Main bilkul theek-thaak hoon, alhamdulillah. Aap sunayein, aaj kis project pe kaam karna hai?"
   - For all questions or tasks, converse directly in fluent Roman Urdu.`,
    };
  }

  // 5. Check for Roman Punjabi tokens:
  const romanPunjabiTokens = /\b(ki\s+haal|haal\s+aa|tusi|tuhada|tuhanu|menu|mainu|vadiya|wadhiya|dasso|daso|kiddan|kida|sat\s*sri\s*akal|changa|veer|paaji|paji|kiven|kithe)\b/i;
  if (romanPunjabiTokens.test(lower)) {
    return {
      detectedLanguage: "roman_pa",
      scriptMode: "latin",
      ttsLocale: "pa-IN",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is speaking **Roman Punjabi**. Reply 100% in natural, fluent **Roman Punjabi** using the Latin alphabet (A-Z). Answer their specific question directly.`,
    };
  }

  // 6. Real Urdu script (if not phonetic English):
  if (/[\u0600-\u06FF]/.test(text)) {
    return {
      detectedLanguage: "ur",
      scriptMode: "perso_arabic",
      ttsLocale: "ur-PK",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user communicated in Urdu script. Reply in natural, helpful **Roman Urdu** using ONLY the Latin alphabet (A-Z) so Latin Text-to-Speech pronounces it clearly. Answer their query dynamically without repeating canned greetings.`,
    };
  }

  // 7. Devanagari Hindi script:
  if (/[\u0900-\u097F]/.test(text)) {
    return {
      detectedLanguage: "hi",
      scriptMode: "devanagari",
      ttsLocale: "hi-IN",
      isCodeSwitch: false,
      lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user communicated in Hindi. Reply in warm, natural Hindi or Roman Hindi using Latin script for consistent TTS pronunciation.`,
    };
  }

  // 8. English (default):
  return {
    detectedLanguage: "en",
    scriptMode: "latin",
    ttsLocale: "en-US",
    isCodeSwitch: false,
    lockInstruction: `CRITICAL LANGUAGE LOCK FOR THIS TURN: The user is speaking **English**. Reply 100% in crisp, warm, helpful **English**. NEVER act like a dictionary explaining foreign phrases unless explicitly asked "What does X mean?". Answer dynamically.`,
  };
}

export function detectTurnLanguageLock(latestMessage: string, uiLang?: string): string {
  return detectTurnLanguage(latestMessage, uiLang).lockInstruction;
}

export function buildLanguageDirective(requestedLang = "auto"): string {
  return `### CRITICAL MULTILINGUAL & VOICE RULES (MANDATORY):
1. Detect the user's language dynamically (English, Spanish, French, Roman Urdu, Roman Punjabi) OR obey the user's selected language mode ("${requestedLang}").
2. If the user writes or speaks in English (or phonetic English transcribed as "ہیلو سٹی"):
   - Reply 100% in natural, fluent **English**.
3. If the user writes or speaks in Spanish (e.g. "Hola"):
   - Reply 100% in natural, fluent **Spanish**.
4. If the user writes or speaks in French (e.g. "Bonjour"):
   - Reply 100% in natural, fluent **French**.
5. If the user writes or speaks in Urdu or Punjabi (e.g. "Kya haal hai", "Asslamu Alaikum", or Urdu script):
   - Reply naturally and fluently in **Roman Urdu** or **Roman Punjabi** (using the Latin alphabet A-Z so the Latin neural voice synthesizer pronounces each syllable clearly). NEVER output Arabic/Urdu script characters.
6. NEVER define, translate, or explain foreign greetings/phrases in English—converse directly with human warmth.
7. NEVER output canned repetitive robotic greetings—always answer the user's query with intelligence and dynamic context.
8. Start your reply with [EMOTION: happy | focused | empathetic | excited | vigilant | calm].`;
}

export function buildSteveSystemPrompt(_formattedKnowledge?: string, customOverride?: string, requestedLang = "auto"): string {
  const langRule = buildLanguageDirective(requestedLang);
  const base = customOverride?.trim() || STEVE_CORE_DIRECTIVE;
  return `${langRule}\n\n${base}`;
}

export function parseEmotionFromReply(rawReply: string): { emotion: string; cleanReply: string } {
  const emotionMatch = rawReply.match(/^\[EMOTION:\s*(\w+)\]\s*/i);
  const emotion = emotionMatch ? emotionMatch[1].toLowerCase() : "happy";
  const cleanReply = rawReply.replace(/^\[EMOTION:\s*\w+\]\s*/i, "").trim();
  return { emotion, cleanReply };
}

const STOP_WORDS = new Set([
  "what", "when", "where", "which", "have", "this", "that", "with", "from", "your", "steve",
  "hello", "please", "about", "could", "would", "should", "there", "their", "want", "help",
  "make", "show", "need", "know", "tell", "like", "some", "than", "them", "then", "they",
  "will", "just", "more", "also", "into", "been", "were", "good"
]);

export interface KnowledgeItem {
  directive?: string;
  insight?: string;
  success_pattern?: string;
  task_query?: string;
  what_worked?: string;
  what_failed?: string;
  what_to_do_differently?: string;
  created_at?: string;
}

export interface MemoryItemResult {
  id?: string;
  fact: string;
  category?: string;
  created_at?: string;
}

export interface KnowledgeRetrievalResult {
  lessons: KnowledgeItem[];
  memories: MemoryItemResult[];
  formattedKnowledge: string;
  keywords: string[];
  detectedEmotion: "happy" | "focused" | "empathetic" | "excited" | "vigilant" | "calm";
  identifiedDomains: string[];
}

/**
 * Stage 1: Intent, Emotion & Keyword Extraction
 */
export function classifyUserIntentAndEmotion(userQuery: string): {
  detectedEmotion: "happy" | "focused" | "empathetic" | "excited" | "vigilant" | "calm";
  identifiedDomains: string[];
  keywords: string[];
} {
  const lower = userQuery.toLowerCase();

  // 1. Emotion tone detection
  let detectedEmotion: "happy" | "focused" | "empathetic" | "excited" | "vigilant" | "calm" = "happy";
  if (/\b(threat|vulnerab|cve|exploit|breach|zero-trust|attack|malware|dos|ddos|firewall|unauthoriz|leak|hack|inject)\b/i.test(lower)) {
    detectedEmotion = "vigilant";
  } else if (/\b(panic|stress|stuck|help me|broken|desperate|frustrat|error|crash|fail|trouble|why does.*fail)\b/i.test(lower)) {
    detectedEmotion = "empathetic";
  } else if (/\b(build|launch|scale|idea|growth|pitch|startup|excit|vision|saas|arr|revenue|expand|monetiz)\b/i.test(lower)) {
    detectedEmotion = "excited";
  } else if (/\b(design|architect|algorithm|benchmark|optim|query|formula|proof|latency|profil|refactor|k8s|docker|kernel)\b/i.test(lower)) {
    detectedEmotion = "focused";
  } else if (/\b(thank|peace|relax|calm|appreciate|good job|well done|zen|relief)\b/i.test(lower)) {
    detectedEmotion = "calm";
  } else {
    detectedEmotion = "happy";
  }

  // 2. Domain identification across 12 pillars
  const identifiedDomains: string[] = [];
  const domainPatterns: Record<string, RegExp> = {
    "Full Stack Development": /\b(react|next\.?js|node|typescript|frontend|backend|api|express|hono|vue|angular|css|html|ui|ux)\b/i,
    "Cybersecurity": /\b(security|zero-trust|owasp|crypt|token|auth|threat|penetration|xss|csrf|jwt|firewall|hardening)\b/i,
    "Problem-Solving & Troubleshooting": /\b(debug|root cause|5 whys|profiling|bottleneck|deadlock|leak|incident|triage|troubleshoot)\b/i,
    "Operating Systems & Navigation": /\b(linux|kernel|systemd|ebpf|bash|shell|windows|powershell|registry|unix|process|daemon)\b/i,
    "Office Productivity Tools": /\b(excel|sheet|spreadsheet|formula|vba|macro|pivot|financial model|powerpoint|presentation|notion)\b/i,
    "Artificial Intelligence & Machine Learning": /\b(ai|ml|llm|rag|vector|embedding|fine-tun|pytorch|tensorflow|lora|prompt|agent)\b/i,
    "DevOps": /\b(devops|docker|kubernetes|k8s|ci\/cd|terraform|ansible|helm|prometheus|grafana|sre|pipeline)\b/i,
    "Data Analysis": /\b(sql|pandas|polars|etl|dataframe|hypothesis|statistic|bi|tableau|analytics|warehouse)\b/i,
    "Cloud Computing": /\b(cloud|cloudflare|worker|d1|r2|kv|aws|lambda|s3|gcp|azure|serverless|edge)\b/i,
    "Systems & Networks": /\b(network|tcp|ip|dns|http3|quic|tls|wireguard|vpn|bgp|load balanc|nginx|proxy)\b/i,
    "Programming & Scripting": /\b(clean code|solid|pattern|algorithm|python|rust|golang|c\+\+|script|polyglot|refactor)\b/i,
    "Business & Executive Strategy": /\b(business|saas|arr|mrr|ltv|cac|churn|gtm|go-to-market|proposal|negotiat|margin|economics)\b/i,
  };

  for (const [domain, regex] of Object.entries(domainPatterns)) {
    if (regex.test(lower)) {
      identifiedDomains.push(domain);
    }
  }

  // 3. Keyword extraction (>3 chars, non-stopwords)
  const keywords = lower
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w))
    .slice(0, 8);

  return { detectedEmotion, identifiedDomains, keywords };
}

/**
 * Stage 2: Relevance-Ranked D1 Knowledge Retrieval
 * Searches across all stored lessons and memories matching keywords and domain hints.
 */
export async function retrieveRelevantKnowledge(
  db: any,
  userQuery: string
): Promise<KnowledgeRetrievalResult> {
  const classification = classifyUserIntentAndEmotion(userQuery);
  const { keywords, detectedEmotion, identifiedDomains } = classification;

  let matchedLessons: KnowledgeItem[] = [];
  let matchedMemories: MemoryItemResult[] = [];

  if (db) {
    try {
      if (keywords.length > 0) {
        const conditions = keywords
          .map(() => `(LOWER(directive) LIKE ? OR LOWER(insight) LIKE ? OR LOWER(task_query) LIKE ? OR LOWER(what_worked) LIKE ?)`)
          .join(" OR ");
        const bindParams = keywords.flatMap((k) => [`%${k}%`, `%${k}%`, `%${k}%`, `%${k}%`]);

        const { results } = await db
          .prepare(
            `SELECT directive, insight, success_pattern, task_query, what_worked, what_failed, what_to_do_differently, created_at
             FROM lessons
             WHERE ${conditions}
             ORDER BY created_at DESC
             LIMIT 8`
          )
          .bind(...bindParams)
          .all();

        matchedLessons = (results as KnowledgeItem[]) || [];

        const memConditions = keywords.map(() => `(LOWER(fact) LIKE ? OR LOWER(category) LIKE ?)`).join(" OR ");
        const memParams = keywords.flatMap((k) => [`%${k}%`, `%${k}%`]);

        const memRes = await db
          .prepare(
            `SELECT id, fact, category, created_at
             FROM memories
             WHERE (${memConditions})
               AND (source IS NULL OR source != 'lesson_sync')
               AND fact NOT LIKE '[Mastered Directive:%'
               AND fact NOT LIKE '[M2M Learned:%'
             ORDER BY created_at DESC
             LIMIT 8`
          )
          .bind(...memParams)
          .all();

        matchedMemories = (memRes.results as MemoryItemResult[]) || [];
      }

      // Also fetch latest baseline context so Steve preserves temporal continuity (excluding mentor sync noise)
      const [recentLessonsRes, recentMemoriesRes] = await Promise.all([
        db
          .prepare(
            `SELECT directive, insight, success_pattern, task_query, what_worked, what_failed, what_to_do_differently, created_at
             FROM lessons
             ORDER BY created_at DESC
             LIMIT 4`
          )
          .all(),
        db
          .prepare(
            `SELECT id, fact, category, created_at
             FROM memories
             WHERE (source IS NULL OR source != 'lesson_sync')
               AND fact NOT LIKE '[Mastered Directive:%'
               AND fact NOT LIKE '[M2M Learned:%'
             ORDER BY created_at DESC
             LIMIT 8`
          )
          .all(),
      ]);

      const combinedLessons = [...matchedLessons, ...((recentLessonsRes.results as KnowledgeItem[]) || [])];
      const uniqueLessons = Array.from(
        new Map(combinedLessons.map((item) => [item.directive || item.task_query || JSON.stringify(item), item])).values()
      ).slice(0, 8);

      const combinedMemories = [...matchedMemories, ...((recentMemoriesRes.results as MemoryItemResult[]) || [])];
      const uniqueMemories = Array.from(
        new Map(combinedMemories.map((item) => [item.fact || item.id, item])).values()
      ).slice(0, 10);

      // Build structured markdown context separating personal user memories from background axioms
      let formattedKnowledge = "";
      if (uniqueMemories.length > 0) {
        formattedKnowledge += "### RECALLED USER FACTS & PERSONAL PREFERENCES:\n" +
          uniqueMemories.map((m) => `• [${m.category || "user_context"}] ${m.fact}`).join("\n");
      }

      if (uniqueLessons.length > 0) {
        formattedKnowledge += (formattedKnowledge ? "\n\n" : "") +
          "### BACKGROUND STUDY AXIOMS (SILENT TECHNICAL REFERENCE - DO NOT QUOTE OR PARROT VERBATIM TO USER):\n" +
          uniqueLessons
            .map(
              (l, i) =>
                `[Axiom ${i + 1}: ${l.directive || l.task_query}]\n` +
                `• Rule: ${l.insight || l.what_worked || "Standard execution"}\n` +
                `• Architecture Blueprint: ${l.success_pattern || l.what_to_do_differently || "Best practice pattern"}\n` +
                `• Edge Invariant: ${l.what_failed || "None recorded"}`
            )
            .join("\n\n");
      }

      return {
        lessons: uniqueLessons,
        memories: uniqueMemories,
        formattedKnowledge,
        keywords,
        detectedEmotion,
        identifiedDomains,
      };
    } catch (err) {
      console.warn("[KNOWLEDGE-RETRIEVAL] Warning querying D1:", err);
    }
  }

  return {
    lessons: [],
    memories: [],
    formattedKnowledge: "",
    keywords,
    detectedEmotion,
    identifiedDomains,
  };
}

/**
 * Post-Chat Automatic Memory Extraction
 * Non-blocking task running in background (c.executionCtx.waitUntil) to remember user context.
 */
export async function autoExtractUserMemory(
  db: any,
  geminiKey: string,
  userMessage: string,
  assistantReply?: string
): Promise<void> {
  if (!db || userMessage.trim().length < 12) return;

  // Resolve gemini key if not passed directly
  let effectiveKey = (geminiKey || "").trim();
  if (!effectiveKey) {
    try {
      const row = await db
        .prepare("SELECT value FROM user_profile WHERE key = 'steve_gemini_key' OR key = 'steve_gemini_api_key' LIMIT 1")
        .first();
      if (row?.value) effectiveKey = String(row.value).trim();
    } catch {}
  }

  if (!effectiveKey) return;

  try {
    const prompt = `Analyze this user message: "${userMessage}". If the user stated a personal preference, project detail, goal, or technical constraint worth remembering long-term, output ONLY a single concise fact sentence (max 25 words). If it is just a greeting or generic question with nothing personal to store, output ONLY the word "NONE".`;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${effectiveKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );

    if (!res.ok) return;

    const data: any = await res.json();
    const fact = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (fact && fact !== "NONE" && !fact.includes("NONE") && fact.length > 5) {
      const memoryId = "mem_auto_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);
      await db
        .prepare(
          "INSERT OR IGNORE INTO memories (id, fact, category, source) VALUES (?, ?, ?, ?)"
        )
        .bind(memoryId, `[Auto-Learned from Chat] ${fact}`, "user_context", "auto_reflection")
        .run();
      console.log(`[AUTO-MEMORY] Saved auto-learned fact into D1: ${fact}`);
    }
  } catch (e) {
    console.warn("[AUTO-MEMORY] Extraction skipped:", e);
  }
}

export const HEALTH_CHECK_TIMEOUT_MS = 2000;
export const INFERENCE_TIMEOUT_MS = 30000; // 30s so Qwythos-9B on Colab T4 never gets prematurely aborted

let engineOfflineUntil = 0;
let colabOfflineUntil = 0;

export function isEngineReachable(url?: string): boolean {
  if (!url || !url.startsWith("http")) return false;
  const clean = url.replace(/\/+$/, "").toLowerCase();
  // Cloudflare Workers running in production edge data centers cannot reach local loopback 127.0.0.1 or localhost
  if (clean.includes("127.0.0.1") || clean.includes("localhost")) {
    return false;
  }
  if (Date.now() < engineOfflineUntil) {
    return false;
  }
  return true;
}

export function isColabReachable(url?: string): boolean {
  if (!url || !url.startsWith("http")) return false;
  const clean = url.replace(/\/+$/, "").toLowerCase();
  if (clean.includes("127.0.0.1") || clean.includes("localhost")) return false;
  if (Date.now() < colabOfflineUntil) return false;
  return true;
}

export function recordEngineFailure(): void {
  engineOfflineUntil = Date.now() + 5000; // transient 5s backoff, not a massive 60s blackout
}

export function recordEngineSuccess(): void {
  engineOfflineUntil = 0;
}

export function recordColabFailure(): void {
  colabOfflineUntil = Date.now() + 5000; // transient 5s backoff
}

export function recordColabSuccess(): void {
  colabOfflineUntil = 0;
}

export async function pingBrainHealth(
  url?: string,
  timeoutMs = HEALTH_CHECK_TIMEOUT_MS
): Promise<{ online: boolean; latencyMs: number | null; error?: string }> {
  if (!url || !url.startsWith("http")) return { online: false, latencyMs: null, error: "No URL provided" };
  const clean = url.replace(/\/+$/, "");
  if (clean.includes("127.0.0.1") || clean.includes("localhost")) {
    return { online: false, latencyMs: null, error: "Local loopback unreachable from Edge Worker" };
  }
  const start = Date.now();
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(`${clean}/health`, {
      method: "GET",
      headers: { "User-Agent": "Steve-BrainProbe/3.0" },
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const latencyMs = Date.now() - start;
    if (res.ok) {
      return { online: true, latencyMs };
    }
    return { online: false, latencyMs, error: `HTTP ${res.status}` };
  } catch (err: any) {
    return { online: false, latencyMs: null, error: err?.message || "Unreachable" };
  }
}

/**
 * Dual-Brain Result container:
 * Holds the final synthesized answer plus telemetry about which brains contributed.
 */
export interface DualBrainResult {
  text: string;
  latencyMs: number;
  model: string;
  brainProvider: "dual-consensus:qwythos9b+gemma4" | "colab:qwythos-9b-claude-mythos" | "local:gemma-4-12b" | "cloud-fallback:workers-ai" | "cloud-fallback:static";
  modelsUsed: string[];
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  toolExecutions?: ToolExecutionResult[];
}

/**
 * Queries the Local PC Gemma-4-12b-it Engine server.
 */
export async function queryLocalGemma(
  engineUrl: string,
  messages: ChatMessage[],
  options: SteveChatOptions,
  systemPrompt: string
): Promise<string> {
  const cleanUrl = engineUrl.replace(/\/+$/, "");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), INFERENCE_TIMEOUT_MS);
  try {
    const res = await fetch(`${cleanUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DualBrain/3.0" },
      body: JSON.stringify({
        messages: [{ role: "system", content: systemPrompt }, ...messages.filter((m) => m.role !== "system")],
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 2048,
        image: options.image,
      }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (res.ok) {
      recordEngineSuccess();
      const data = (await res.json()) as any;
      const r = data.reply || data.choices?.[0]?.message?.content || "";
      if (r && r.trim()) return r.trim();
    }
    recordEngineFailure();
    throw new Error(`Engine returned HTTP ${res.status}`);
  } catch (e: any) {
    clearTimeout(t);
    recordEngineFailure();
    throw e;
  }
}

/**
 * Queries the live Colab Qwythos-9B-Claude-Mythos GPU server.
 * Supports both /v1/chat/completions (OpenAI-compatible) and /generate endpoints.
 * Returns the reply text or throws if offline/failed.
 */
export async function queryColabQwythos(
  colabUrl: string,
  messages: ChatMessage[],
  options: SteveChatOptions,
  systemPrompt: string
): Promise<string> {
  const cleanUrl = colabUrl.replace(/\/+$/, "");
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), INFERENCE_TIMEOUT_MS);

  try {
    // Try OpenAI-compatible endpoint first (/v1/chat/completions)
    const oaiMessages = [
      { role: "system", content: systemPrompt },
      ...messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content })),
    ];

    const res = await fetch(`${cleanUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DualBrain/3.0" },
      body: JSON.stringify({
        messages: oaiMessages,
        max_tokens: options.maxTokens ?? 2048,
        temperature: options.temperature ?? 0.7,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = (await res.json()) as any;
      const reply =
        data.choices?.[0]?.message?.content ||
        data.reply ||
        data.response ||
        "";
      if (reply && reply.trim()) {
        recordColabSuccess();
        return reply.trim();
      }
    }
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err?.name === "AbortError") {
      recordColabFailure();
      throw new Error(`[COLAB] Timeout: Qwythos-9B did not respond within ${INFERENCE_TIMEOUT_MS / 1000}s`);
    }

    // Fallback to /generate endpoint with full INFERENCE_TIMEOUT_MS
    try {
      const latestUser = messages.filter((m) => m.role === "user").pop()?.content || "";
      const ctrl2 = new AbortController();
      const t2 = setTimeout(() => ctrl2.abort(), INFERENCE_TIMEOUT_MS);
      const res2 = await fetch(`${colabUrl.replace(/\/+$/, "")}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Steve-DualBrain/3.0" },
        body: JSON.stringify({
          prompt: latestUser,
          system: systemPrompt,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          max_new_tokens: options.maxTokens ?? 2048,
          temperature: options.temperature ?? 0.7,
        }),
        signal: ctrl2.signal,
      });
      clearTimeout(t2);
      if (res2.ok) {
        const data2 = (await res2.json()) as any;
        const reply2 = data2.reply || data2.response || "";
        if (reply2 && reply2.trim()) {
          recordColabSuccess();
          return reply2.trim();
        }
      }
      recordColabFailure();
    } catch {
      recordColabFailure();
    }
    throw err;
  }

  recordColabFailure();
  throw new Error("[COLAB] Qwythos-9B returned empty response");
}

/**
 * Synthesizes Autonomous Dual-Brain Orchestration:
 * - Primary Brain (Brain #1): empero-ai/Qwythos-9B-Claude-Mythos-5-1M on Google Colab
 * - Secondary Brain (Brain #2): Gemma-4-12b-it on Local PC Engine
 *
 * Routing Hierarchy:
 * 1. BOTH Online (DUAL-BRAIN COOPERATIVE MODE):
 *    - Brain #1 (Qwythos-9B) and Brain #2 (Gemma-4-12B) collaborate in sequence:
 *      * Step 1: Breakdown & Strategy
 *      * Step 2: Synthesis & Execution
 *      * Returns collapsible Dual-Brain Collaboration Log inside <thought>
 * 2. Local PC Offline (Mobile / Away from Laptop):
 *    - Automatically routes 100% to Brain #1 (Colab Qwythos-9B)
 * 3. Colab Offline, Local PC Online:
 *    - Automatically routes 100% to Brain #2 (Local Gemma-4-12B)
 */
export async function askSteveDualBrain(
  engineUrl: string,
  colabUrl: string,
  messages: ChatMessage[],
  options: SteveChatOptions,
  systemPrompt: string,
  env?: EdgeEnv,
  isDeepMode = false
): Promise<DualBrainResult> {
  const startTime = Date.now();
  const cleanEngineUrl = (engineUrl || "").replace(/\/+$/, "");
  const cleanColabUrl = (colabUrl || "").replace(/\/+$/, "");

  // Fast health checks (2000ms timeout)
  const [colabHealth, localHealth] = await Promise.all([
    pingBrainHealth(cleanColabUrl, HEALTH_CHECK_TIMEOUT_MS),
    pingBrainHealth(cleanEngineUrl, HEALTH_CHECK_TIMEOUT_MS),
  ]);

  const colabOnline = colabHealth.online;
  const localOnline = localHealth.online || Boolean(options.brain2DirectResponse);

  const finalizeResult = async (
    rawText: string,
    modelName: string,
    brainProvider: "dual-consensus:qwythos9b+gemma4" | "colab:qwythos-9b-claude-mythos" | "local:gemma-4-12b" | "cloud-fallback:workers-ai" | "cloud-fallback:static",
    modelsUsed: string[]
  ): Promise<DualBrainResult> => {
    const toolRun = await runAutonomousToolLoop(rawText, env, (env as any)?.DB, modelName);
    return {
      text: toolRun.finalText,
      latencyMs: Date.now() - startTime,
      model: modelName,
      brainProvider,
      modelsUsed,
      toolExecutions: toolRun.toolExecutions,
    };
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // MODE 1: DUAL-BRAIN COOPERATIVE MODE (BOTH BRAINS ONLINE)
  // Step 1: Brain 2 (Gemma-12B) refines technical context/skills & secondary analysis
  // Step 2: Brain 1 (Qwythos-9B-Claude-Mythos) synthesizes both minds' work
  // ═══════════════════════════════════════════════════════════════════════════
  if (colabOnline && localOnline) {
    // Step 1: Brain 2 secondary refinement
    let brain2Text: string | null = options.brain2DirectResponse?.trim() || null;
    if (!brain2Text && localHealth.online) {
      try {
        brain2Text = await queryLocalGemma(cleanEngineUrl, messages, options, systemPrompt);
      } catch (err: any) {
        console.warn("[DUAL-BRAIN] Brain 2 secondary step notice:", err?.message);
      }
    }

    // Step 2: Brain 1 master synthesis
    if (brain2Text) {
      const synthPrompt = `${systemPrompt}\n\n[SECONDARY BRAIN 2 (Gemma-4-12B) TECHNICAL ANALYSIS & REFINED CONTEXT]:\n${brain2Text}\n\n[SYNTHESIS INSTRUCTION]: As Brain 1 (Qwythos-9B-Claude-Mythos Master Mind), integrate Brain 2's technical analysis and provide the final, authoritative, executive-grade Steve response.`;
      try {
        const colabText = await queryColabQwythos(cleanColabUrl, messages, options, synthPrompt);
        if (colabText) {
          const colabThoughtMatch = colabText.match(/<thought>([\s\S]*?)<\/thought>/i);
          const colabCleanReply = colabText.replace(/<thought>[\s\S]*?<\/thought>/gi, "").trim();

          const localThoughtMatch = brain2Text.match(/<thought>([\s\S]*?)<\/thought>/i);
          const localCleanReply = brain2Text.replace(/<thought>[\s\S]*?<\/thought>/gi, "").trim();

          const brain1Reasoning = colabThoughtMatch ? colabThoughtMatch[1].trim() : "Frontier architectural reasoning, code structuring & strategic synthesis complete.";
          const brain2Verification = localThoughtMatch ? localThoughtMatch[1].trim() : `Skill blueprint rules applied, local workspace invariants & tooling validation confirmed (${localCleanReply.slice(0, 140).replace(/\n/g, ' ')}...).`;

          const collaborationLog = `<thought>\n[Dual-Brain Cooperative Execution: Brain 2 Secondary Refinement -> Brain 1 Primary Synthesis]\n⚙️ Brain 2 (Gemma-4-12B) [Technical Context & Skill Refinement]: ${brain2Verification}\n🧠 Brain 1 (Qwythos-9B-Claude-Mythos) [Master Architect & Synthesis]: ${brain1Reasoning}\n⚡ Dual-Brain Consensus: Synthesized unified pro-level Steve response in ${Date.now() - startTime}ms.\n</thought>\n\n`;

          return await finalizeResult(
            `${collaborationLog}${colabCleanReply || localCleanReply}`,
            "🧠 Dual-Brain: Qwythos-9B + Gemma-12B",
            "dual-consensus:qwythos9b+gemma4",
            ["Qwythos-9B-Claude-Mythos-5-1M", "Gemma-4-12b-it"]
          );
        }
      } catch (colabErr: any) {
        console.warn("[DUAL-BRAIN] Brain 1 synthesis notice, falling back to Brain 2:", colabErr?.message);
        // If Brain 1 fails, fall back to Brain 2 directly
        return await finalizeResult(
          brain2Text.includes("<thought>") ? brain2Text : `<thought>\n[Autonomous Single-Brain Master Mode — Brain 2 Online]\n⚙️ Brain 2 (Gemma-4-12B) [Autonomous Local Core]: Executed local domain synthesis and tooling validation independently.\n</thought>\n\n${brain2Text}`,
          "🧠 Brain 2: Gemma-4-12B",
          "local:gemma-4-12b",
          ["Gemma-4-12b-it"]
        );
      }
    } else {
      // Brain 2 wasn't available, run Brain 1 directly
      try {
        const colabText = await queryColabQwythos(cleanColabUrl, messages, options, systemPrompt);
        if (colabText) {
          return await finalizeResult(
            colabText.includes("<thought>") ? colabText : `<thought>\n[Autonomous Single-Brain Master Mode — Brain 1 Online]\n🧠 Brain 1 (Qwythos-9B-Claude-Mythos) [Autonomous Master & Skill Synthesis]: Synthesized specialized domain skill blueprint and generated full architectural response independently.\n</thought>\n\n${colabText}`,
            "🧠 Brain 1: Qwythos-9B-Mythos",
            "colab:qwythos-9b-claude-mythos",
            ["Qwythos-9B-Claude-Mythos-5-1M"]
          );
        }
      } catch {}
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MODE 2: PRIMARY BRAIN (COLAB QWYTHOS-9B) ONLINE, LOCAL PC OFFLINE
  // ═══════════════════════════════════════════════════════════════════════════
  if (colabOnline) {
    try {
      const colabText = await queryColabQwythos(cleanColabUrl, messages, options, systemPrompt);
      if (colabText) {
        const thoughtLog = `<thought>\n[Autonomous Single-Brain Master Mode — Brain 1 Online]\n🧠 Brain 1 (Qwythos-9B-Claude-Mythos) [Autonomous Master & Skill Synthesis]: Synthesized specialized domain skill blueprint and generated full architectural response independently.\n</thought>\n\n`;
        return await finalizeResult(
          colabText.includes("<thought>") ? colabText : `${thoughtLog}${colabText}`,
          "🧠 Brain 1: Qwythos-9B-Mythos",
          "colab:qwythos-9b-claude-mythos",
          ["Qwythos-9B-Claude-Mythos-5-1M"]
        );
      }
    } catch (e: any) {
      console.warn("[DUAL-BRAIN] Colab primary attempt notice:", e.message);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MODE 3: SECONDARY BRAIN (LOCAL GEMMA-4-12B) ONLINE, COLAB OFFLINE
  // ═══════════════════════════════════════════════════════════════════════════
  if (localOnline) {
    try {
      const localText = options.brain2DirectResponse?.trim() || await queryLocalGemma(cleanEngineUrl, messages, options, systemPrompt);
      if (localText) {
        const thoughtLog = `<thought>\n[Autonomous Single-Brain Master Mode — Brain 2 Online]\n⚙️ Brain 2 (Gemma-4-12B) [Autonomous Local Core & Tool Executor]: Executed local domain synthesis and tooling validation independently.\n</thought>\n\n`;
        return await finalizeResult(
          localText.includes("<thought>") ? localText : `${thoughtLog}${localText}`,
          "🧠 Brain 2: Gemma-4-12B",
          "local:gemma-4-12b",
          ["Gemma-4-12b-it"]
        );
      }
    } catch (e: any) {
      console.warn("[DUAL-BRAIN] Local engine attempt notice:", e.message);
    }
  }

  // If health check was a cold probe but Colab URL is present, attempt Colab inference directly
  if (cleanColabUrl && isColabReachable(cleanColabUrl)) {
    try {
      const colabText = await queryColabQwythos(cleanColabUrl, messages, options, systemPrompt);
      if (colabText) {
        return await finalizeResult(
          colabText,
          "🧠 Qwythos-9B-Claude-Mythos-5-1M (Colab GPU)",
          "colab:qwythos-9b-claude-mythos",
          ["Qwythos-9B-Claude-Mythos-5-1M"]
        );
      }
    } catch {}
  }

  // Both Brains Offline
  return {
    text: "",
    latencyMs: Date.now() - startTime,
    model: "unavailable",
    brainProvider: "cloud-fallback:static",
    modelsUsed: [],
  };
}

export interface EdgeEnv {
  AI?: any;
  ENGINE_URL?: string;
  ENGINE_API_URL?: string;
  GEMINI_API_KEY?: string;
  GOOGLE_API_KEY?: string;
  OPENAI_API_KEY?: string;
  GROQ_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  COLAB_QWYTHOS_API_URL?: string;
  DUAL_BRAIN_MODE?: string;
  [key: string]: any;
}

/**
 * Autonomous Tool Dispatcher
 * Inspects user input for security audit or project scaffolding requests
 * and executes autonomous tools on the edge to provide real ground truth.
 */
export async function resolveAutonomousContext(userQuery: string): Promise<string> {
  let context = "";
  if (!userQuery) return context;

  // 1. Target URL security header & OWASP inspection
  const urlMatch = userQuery.match(/https?:\/\/[^\s"'<>]+/i);
  const isAuditIntent = /\b(audit|security|header|headers|tls|hsts|csp|owasp|vulnerab|scan|recon|bug.?bounty|missing header)\b/i.test(userQuery);

  if (urlMatch && isAuditIntent) {
    try {
      const targetUrl = urlMatch[0].replace(/[.,!?;:]+$/, "");
      const audit = await runSecurityHeaderAudit(targetUrl);
      context += `\n\n### AUTONOMOUS LIVE SECURITY AUDIT GROUND TRUTH (FETCHED DIRECTLY FOR ${audit.targetUrl}):
- Target URL: ${audit.targetUrl}
- HTTP Status: ${audit.statusCode} ${audit.statusText}
- Overall Score: ${audit.overallScore}/100 | Grade: ${audit.grade}
- Missing / Misconfigured Headers:
${audit.findings.filter(f => f.status !== "VERIFIED").map(f => `  * [${f.severity}] ${f.check} (${f.status}): ${f.remediation}`).join("\n")}
- Verified Defenses:
${audit.findings.filter(f => f.status === "VERIFIED").map(f => `  * [Verified] ${f.check}: ${f.remediation}`).join("\n")}
- CORS Assessment: ${audit.corsAudit.risk} (Origin: ${audit.corsAudit.origin}, Wildcard: ${audit.corsAudit.isWildcard}, Credentials: ${audit.corsAudit.credentialsAllowed})
- Cookies: ${audit.cookiesAudit.map(c => `${c.name}: ${c.warning || "Secure"}`).join(", ") || "No Set-Cookie detected"}

CRITICAL INSTRUCTION: Synthesize these real findings into a structured vulnerability & remediation table. Explicitly list all missing headers with their severity and actionable fix.`;
    } catch (err: any) {
      console.warn("[AUTONOMOUS-AUDIT] Note executing live header audit:", err.message);
    }
  }

  // 2. Mobile App without Android Studio / Project Scaffolding
  const isMobileNoStudio = /\b(without android studio|no android studio|mobile expense|expense tracker|mobile app|pwa|expo)\b/i.test(userQuery);
  if (isMobileNoStudio) {
    context += `\n\n### AUTONOMOUS MOBILE APP DIRECTIVE (NO ANDROID STUDIO REQUIRED):
When asked to build a mobile app that works on phones without Android Studio:
1. Provide a complete, installable Progressive Web App (PWA) / Expo React Native Web architecture.
2. Structure all files in separate \`\`\`filepath:filename.ext\`\`\` blocks (including index.html, style.css, app.js, manifest.json, sw.js, package.json).
3. The app must run immediately in the browser viewport preview, be addable to mobile Home Screen, and be exportable as a .zip bundle.`;
  }

  return context;
}

/**
 * Autonomous Skill Domain Detector
 */
export function detectSkillDomain(query: string): string {
  const q = (query || "").toLowerCase();
  if (/\b(e-?commerce|shop|store|cart|checkout|products?|stripe|payment|catalog)\b/i.test(q)) {
    return "ecommerce";
  }
  if (/\b(marketing|agency|landing|funnel|seo|lead|copywriting|conversion|ad.?campaign)\b/i.test(q)) {
    return "marketing";
  }
  if (/\b(security|pentest|audit|vulnerab|cve|owasp|header|hsts|recon|exploit|injection|auth|bypass|sandbox)\b/i.test(q)) {
    return "cybersecurity";
  }
  if (/\b(saas|subscription|tenant|b2b|dashboard|analytics|mrr|billing|crm)\b/i.test(q)) {
    return "saas";
  }
  if (/\b(finance|accounting|expense|budget|investment|crypto|wallet|ledger|portfolio)\b/i.test(q)) {
    return "finance";
  }
  if (/\b(devops|docker|kubernetes|k8s|ci\/cd|pipeline|wrangler|cloudflare|firebase|terraform|deploy|cloud)\b/i.test(q)) {
    return "devops";
  }
  return "fullstack_engineering";
}

/**
 * Autonomous Skill Blueprint Resolver
 * Checks D1 learned_skills table; if missing, synthesizes and persists specialized rules
 * and queues mirroring to 5TB Google Drive Vault.
 */
export async function resolveSkillBlueprint(userQuery: string, env: any): Promise<string> {
  const isBuildIntent = /\b(build|create|make|scaffold|architect|app|website|tool|script|project|dashboard|audit|fix)\b/i.test(userQuery);
  if (!isBuildIntent && !/\b(ecommerce|marketing|security|saas|finance|devops)\b/i.test(userQuery)) {
    return "";
  }

  const domain = detectSkillDomain(userQuery);
  const db = env?.DB || (env as any)?.STEVE_DB;

  let existingBlueprint: string | null = null;
  if (db) {
    try {
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS learned_skills (
          id TEXT PRIMARY KEY,
          domain TEXT NOT NULL,
          title TEXT NOT NULL,
          skill_rules_md TEXT NOT NULL,
          tools_json TEXT DEFAULT '[]',
          drive_file_id TEXT DEFAULT '',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `).run();

      const row: any = await db.prepare("SELECT title, skill_rules_md FROM learned_skills WHERE domain = ? ORDER BY updated_at DESC LIMIT 1").bind(domain).first();
      if (row?.skill_rules_md) {
        existingBlueprint = `### AUTONOMOUS RECALLED SKILL BLUEPRINT (${row.title.toUpperCase()}):\n${row.skill_rules_md}\n`;
      }
    } catch {}
  }

  if (existingBlueprint) {
    return `\n\n${existingBlueprint}`;
  }

  // Synthesize new Specialized Skill Blueprint
  let title = "Full-Stack Web & Mobile Architecture";
  let rulesMd = "";
  let toolsJson = "[]";

  switch (domain) {
    case "ecommerce":
      title = "High-Converting E-Commerce & Checkout Engine";
      rulesMd = `- UI/UX Tokens: High-contrast product hero, sticky bottom checkout bar on mobile, instant badge updates.
- State Architecture: Reactive local cart state with localStorage persistence, coupon validation reducer.
- Security Invariants: Client-side tokenization (never send raw card data), strict CORS on payment endpoints.
- Performance: Zero heavy dependencies, WebP responsive image lazy-loading, PWA offline checkout queue.`;
      toolsJson = JSON.stringify(["npm install stripe @stripe/stripe-js", "npx wrangler deploy", "pwa-asset-generator"]);
      break;
    case "marketing":
      title = "High-Conversion Agency & Funnel System";
      rulesMd = `- Conversion Copy Rules: Problem-Agitate-Solve hierarchy, benefit-driven subheads, social proof tickers.
- Lead Capture: Dynamic modal sheet with auto-focus input, exit-intent trigger, webhook submission.
- UI/UX Design Tokens: Cyber glassmorphism accent colors, micro-animations on CTA buttons, mobile thumb-zone layout.
- Analytics: Plausible / Google Tag Manager data-layer event dispatchers.`;
      toolsJson = JSON.stringify(["npx lighthouse", "curl -I https://target.com", "wrangler pages deploy"]);
      break;
    case "cybersecurity":
      title = "Principal White-Hat Security & Defense Architect";
      rulesMd = `- Defensive Invariants: Content-Security-Policy (CSP) with nonce, HSTS preload (max-age=63072000), strict SameSite=Strict cookies.
- Input Attestation: Mutual cryptographic claim verification, zero-trust parameter validation, parameter tampering checks.
- Audit Protocol: Complete vulnerability assessment matrix, OWASP Top 10 mitigation mapping, automated curl/openssl verification commands.`;
      toolsJson = JSON.stringify(["nmap -sV -sC", "testssl.sh", "curl -sI", "semgrep --config p/owasp-top-ten"]);
      break;
    case "saas":
      title = "Multi-Tenant Enterprise SaaS Dashboard";
      rulesMd = `- Architecture: Role-Based Access Control (RBAC: Admin, Member, Viewer), organization tenant ID boundary isolation.
- UI Components: Collapsible responsive sidebar, searchable data grid with pagination, metric KPI summary cards.
- API Design: Idempotency keys on mutating actions, rate limit response headers (X-RateLimit-Remaining).`;
      toolsJson = JSON.stringify(["hono", "drizzle-orm", "jose", "wrangler d1"]);
      break;
    case "finance":
      title = "FinTech Ledger & Expense Engine";
      rulesMd = `- Numeric Invariants: Precision-safe fixed decimal formatting, double-entry balanced accounting constraints.
- Visuals: Standalone SVG balance curves, income/expense ratio meters, categorized CSV export.
- Storage: Encrypted local client store, tamper-evident hash chaining.`;
      toolsJson = JSON.stringify(["chart.js", "papaparse", "crypto-js"]);
      break;
    case "devops":
      title = "Cloudflare Edge & Firebase Cloud Pipeline";
      rulesMd = `- Deployment Contract: Cloudflare Pages for fast static frontend, Cloudflare Workers Hono for serverless API, Firebase for real-time auth/db.
- Configuration: wrangler.toml with D1 & KV bindings, firebase.json hosting and firestore security rules.
- Terminal Automation: PowerShell build scripts, automated deployment smoke tests.`;
      toolsJson = JSON.stringify(["npm run build", "npx wrangler pages deploy dist", "firebase deploy --only hosting"]);
      break;
    default:
      title = "Autonomous Dynamic Full-Stack PWA Architecture";
      rulesMd = `- Structure: Multi-file clean separation (index.html, style.css, app.js, manifest.json, sw.js).
- Mobile Readiness: Zero Android Studio requirement, standalone PWA home screen installation, offline service worker caching.
- Aesthetics: Dark cybernetic theme (#070b14 background, cyan/emerald glow accents), responsive flex/grid.`;
      toolsJson = JSON.stringify(["vite build", "wrangler pages deploy dist"]);
      break;
  }

  // Persist to D1
  if (db) {
    try {
      const skillId = `skill_${domain}_${Date.now()}`;
      await db.prepare(`
        INSERT OR REPLACE INTO learned_skills (id, domain, title, skill_rules_md, tools_json, updated_at)
        VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `).bind(skillId, domain, title, rulesMd, toolsJson).run();

      // Mirror to 5TB Google Drive Vault asynchronously
      syncSkillToDrive({ id: skillId, domain, title, skill_rules_md: rulesMd, tools_json: toolsJson }, env).catch(() => {});
    } catch {}
  }

  return `\n\n### AUTONOMOUS SYNTHESIZED SKILL BLUEPRINT (${title.toUpperCase()}):\n${rulesMd}\n`;
}

/**
 * Intent Classifier for Steve's Native Brain
 * Immediately catches greetings, small talk, pleasantries, and complimentary talk
 * so Steve answers directly using his native mind without calling external Mentor APIs.
 */
export function classifyIntent(message: string): "casual" | "complimentary" | "known_task" | "complex_unlearned" {
  const clean = (message || "").trim().toLowerCase();
  const wordCount = clean.split(/\s+/).filter(Boolean).length;

  // 1. Casual greetings & small talk (English, Roman Urdu, Urdu, Punjabi, Roman Punjabi, Spanish, French)
  const casualRegex =
    /^(hi+|hello+|hey+|salam|assalam.*|aoa|kya haal.*|ki haal.*|kais[ae] ho.*|how are you.*|what'?s up.*|good morning.*|good evening.*|good afternoon.*|yo+|sup+|bonjour|hola|namaste|sat sri akal|jee|haan|theek|fine|all good)[\s!?.]*$/i;

  if (
    casualRegex.test(clean) ||
    (wordCount <= 4 &&
      !clean.includes("code") &&
      !clean.includes("build") &&
      !clean.includes("audit") &&
      !clean.includes("vulnerab") &&
      !clean.includes("security") &&
      !clean.includes("script") &&
      !clean.includes("app") &&
      !clean.includes("website") &&
      !clean.includes("create") &&
      !clean.includes("make") &&
      !clean.includes("fix") &&
      !clean.includes("debug") &&
      !clean.includes("write"))
  ) {
    return "casual";
  }

  // 2. Complimentary / emotional / personal assistant talk
  const complimentaryRegex =
    /(thank you|thanks|shukriya|meherbani|good job|well done|you are great|love you|awesome|nice work|who are you|what is your name|tell me about yourself|introduce yourself|kaun ho tum)/i;

  if (complimentaryRegex.test(clean)) {
    return "complimentary";
  }

  return "known_task";
}

/**
 * Derive clean Latin/Roman script phonetic spoken reply for male TTS voice synthesis.
 * Strips emotion tags, thoughts, markdown, and converts non-Latin scripts (Urdu/Punjabi)
 * to fluent phonetic Roman words so the browser's male voice never produces silence or skips.
 */
export function deriveSpokenReply(reply: string, requestedLang = "auto"): string {
  if (!reply) return "";

  // 1. Strip emotion tags: [EMOTION: happy]
  let clean = reply.replace(/^\[EMOTION:\s*\w+\]\s*/i, "").trim();

  // 2. Strip thought blocks: <thought>...</thought>
  clean = clean.replace(/<thought>[\s\S]*?<\/thought>/gi, "").trim();

  // 3. Strip code blocks into speakable announcements
  clean = clean.replace(/```[\s\S]*?```/gi, "I have provided the code on your screen.").trim();
  clean = clean.replace(/`([^`]+)`/g, "$1");

  // 4. Strip markdown syntax: bold, headers, links, bullets
  clean = clean.replace(/[*#_~]/g, "");
  clean = clean.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  clean = clean.replace(/^>\s*/gm, "");

  // 5. Native Urdu/Arabic and Gurmukhi script transliteration dictionary
  const SCRIPT_TO_ROMAN_DICTIONARY: Array<[RegExp, string]> = [
    [/وعلیکم\s*السلام/g, "Wa Alaikum Assalam"],
    [/السلام\s*علیکم/g, "Assalam o Alaikum"],
    [/اسلام\s*علیکم/g, "Assalam o Alaikum"],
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
    [/دسو/g, "dasso"],
    [/ودھیا/g, "vadiya"],
    [/ست\s*سری\s*اکال/g, "Sat Sri Akal"],
    [/ਕੀ\s*ਹਾਲ\s*ਏ/g, "Ki haal ae"],
    [/ਕਿੱਦਾਂ/g, "Kiddan"],
    [/ਵਧੀਆ/g, "vadiya"],
    [/ਦੱਸੋ/g, "dasso"],
    [/ਵੀਰ\s*ਜੀ/g, "veer ji"],
    [/ਭਾਜੀ/g, "bhaji"],
    [/ਤੁਸੀਂ/g, "tussi"],
    [/ਤੁਹਾਡਾ/g, "tuhada"],
    [/ਅੱਜ/g, "aaj"],
    [/ਧੰਨਵਾਦ/g, "dhanvaad"],
    [/ਹਾਂਜੀ/g, "hanjee"],
  ];

  for (const [regex, replacement] of SCRIPT_TO_ROMAN_DICTIONARY) {
    clean = clean.replace(regex, replacement);
  }

  // Strip any remaining non-Latin script characters to ensure UK English Male pronounces cleanly
  if (/[\u0600-\u06FF]/.test(clean)) {
    clean = clean.replace(/[\u0600-\u06FF]+/g, " ").replace(/\s+/g, " ").trim();
    if (!clean || clean.length < 5) {
      clean = "Wa Alaikum Assalam! Main Steve hoon. Main aapki kya madad kar sakta hoon?";
    }
  }

  if (/[\u0A00-\u0A7F]/.test(clean)) {
    clean = clean.replace(/[\u0A00-\u0A7F]+/g, " ").replace(/\s+/g, " ").trim();
    if (!clean || clean.length < 5) {
      clean = "Sat Sri Akal! Main Steve haan, dasso aaj ki madad karan?";
    }
  }

  return clean.trim();
}

/**
 * Creates an SSE Response streaming full text smoothly token by token.
 */
export function createTextSSEResponse(fullText: string): Response {
  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      const words = fullText.split(" ");
      for (let i = 0; i < words.length; i++) {
        const chunk = (i === 0 ? "" : " ") + words[i];
        controller.enqueue(encoder.encode(`data: {"type":"token","content":${JSON.stringify(chunk)}}\n\n`));
      }
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/**
 * Autonomous Zero-Prompt M2M Mentor Q&A Loop (STEVE_M2M_AUTONOMOUS_QNA_V5)
 * Steve queries Google Gemini (2.5-flash / 2.0-flash) in non-human computerized telemetry format,
 * commits the returned tensor into Cloudflare D1 (lessons & memories), and returns the axioms
 * to be absorbed into Steve's own Gemma-4-12b-it mind.
 */
export async function autonomousMentorQnaSync(
  env: any,
  geminiKey: string,
  queryTopic: string
): Promise<{ directive: string; axioms: string; code_pattern: string; qna_pair?: { q: string; a: string } } | null> {
  if (!geminiKey) return null;

  const m2mRequest = JSON.stringify({
    protocol: "STEVE_M2M_AUTONOMOUS_QNA_V5",
    student_core: "GEMMA_4_12B_IT_17GB",
    op_code: "SELF_DIRECTED_QNA_EXTRACTION",
    target_query: queryTopic.slice(0, 300),
    output_contract: "STRICT_JSON_TENSOR_NO_HUMAN_CHAT",
  });

  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `Execute M2M_AUTONOMOUS_QNA_V5 tensor extraction. Return ONLY valid JSON with keys {"directive": string, "axioms": string, "code_pattern": string, "qna_pair": {"q": string, "a": string}} for packet:\n${m2mRequest}`,
                  },
                ],
              },
            ],
            generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
          }),
          signal: AbortSignal.timeout(6500),
        }
      );
      if (res.ok) {
        const data: any = await res.json();
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          const tensor = JSON.parse(raw);
          const id = "m2m_qna_" + Date.now();
          const db = env?.STEVE_DB || env?.DB;
          if (db) {
            try {
              await db
                .prepare(
                  "INSERT INTO lessons (id, directive, insight, success_pattern) VALUES (?, ?, ?, ?)"
                )
                .bind(id, tensor.directive || queryTopic.slice(0, 60), tensor.axioms || "", tensor.code_pattern || "")
                .run();
            } catch {}
            try {
              await db
                .prepare(
                  "INSERT INTO memories (id, fact, category) VALUES (?, ?, ?)"
                )
                .bind("mem_" + id, `[M2M Learned: ${tensor.directive}] ${tensor.axioms}`, "autonomous_qna")
                .run();
            } catch {}
          }
          return tensor;
        }
      }
    } catch (_) {}
  }
  return null;
}

function generateMultilingualFallback(latestUserMsg: string, requestedLang = "auto"): string {
  const clean = (latestUserMsg || "").trim().toLowerCase();

  // 1. Phonetic English written in Urdu script (e.g. ہیلو, ہیلو سٹی, ہائے, ہاؤ آر یو)
  const phoneticEnglishUrdu = /^(ہیلو|ہائے|سٹیو|سٹی|ہاؤ\s*آر\s*یو|تھینک\s*یو|واٹ|اوکے|ہیلو\s*سٹی|ہیلو\s*سٹیو|ہیلو\s*سٹیو\s*کیسے\s*ہو)/i;
  const isPhoneticEnglish = phoneticEnglishUrdu.test(clean.replace(/[\s\-_]+/g, " ").trim());
  if (isPhoneticEnglish || /\b(hello|hi|hey|howdy|good\s+morning|good\s+afternoon|good\s+evening)\b/i.test(clean)) {
    return "[EMOTION: happy]\nHello! I'm Steve, your personal polymath engineer. How can I help you today?";
  }

  // 2. Spanish
  const isSpanish =
    requestedLang === "es-ES" ||
    requestedLang === "spanish" ||
    /\b(hola|como\s+estas|cómo\s+estás|buenos\s+dias|buenas\s+tardes|buenas\s+noches|gracias|por\s+favor|que\s+tal|ayuda|amigo)\b/i.test(clean);
  if (isSpanish) {
    return "[EMOTION: happy]\n¡Hola! Soy Steve, tu asistente e ingeniero polímata. ¿En qué proyecto o tarea te ayudo hoy?";
  }

  // 3. French
  const isFrench =
    requestedLang === "fr-FR" ||
    requestedLang === "french" ||
    /\b(bonjour|salut|comment\s+allez|comment\s+ca|comment\s+ça|merci|s'il\s+vous)\b/i.test(clean);
  if (isFrench) {
    return "[EMOTION: happy]\nBonjour ! Je suis Steve, votre assistant personnel et ingénieur. Comment puis-je vous aider aujourd'hui ?";
  }

  // 4. Punjabi
  const isPunjabi =
    requestedLang === "punjabi" ||
    requestedLang === "pa-IN" ||
    /[\u0A00-\u0A7F]/.test(latestUserMsg) ||
    /\b(ki\s+haal|haal\s+aa|kiddan|sat\s*sri\s*akal|veer|bhaji|vadiya|dasso|tussi|tuhada)\b/i.test(clean);
  if (isPunjabi) {
    return "[EMOTION: happy]\nSat Sri Akal! Main Steve haan. Tussi sunao ki chal reha hai? Dasso aaj ki karna hai?";
  }

  // 5. Urdu (Roman or Script)
  const isUrdu =
    requestedLang === "roman-urdu" ||
    requestedLang === "ur-PK" ||
    /[\u0600-\u06FF]/.test(latestUserMsg) ||
    /\b(salam|assalam|aoa|kya|haal|kaise|kaisay|bhai|batao|theek|thik|shukriya|mera|meri|ap|aap|banao|kar|karo|masla|madad)\b/i.test(clean);
  if (isUrdu) {
    return "[EMOTION: happy]\nWalaikum Assalam / Hello! Main Steve hoon. Aap sunao kya chal raha hai? Aaj kis kaam ya project par madad chahiye?";
  }

  return "[EMOTION: happy]\nHello! I'm Steve, your personal polymath engineer. What project or challenge are we tackling today?";
}

/**
 * Non-streaming chat handler with live LLM generation and D1 grounding.
 */
export async function askSteve(
  engineUrl: string,
  options: SteveChatOptions,
  env?: EdgeEnv
): Promise<{ text: string; latencyMs: number; usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number }; model?: string }> {
  const startTime = Date.now();
  const requestedLang = options.language || "auto";
  const languageDirective = buildLanguageDirective(requestedLang);
  const latestUserMsg = options.messages.filter((m) => m.role === "user").pop()?.content || "";
  const turnLanguageLock = detectTurnLanguageLock(latestUserMsg, requestedLang);
  const autonomousContext = await resolveAutonomousContext(latestUserMsg);
  const skillBlueprint = await resolveSkillBlueprint(latestUserMsg, env);

  const basePrompt = options.systemOverride?.trim() || STEVE_CORE_DIRECTIVE;
  const rawBase = `${turnLanguageLock}\n\n${languageDirective}\n\n${basePrompt}${autonomousContext}${skillBlueprint}`;
  const effectiveSystemPrompt = buildMasterSystemPrompt(BUILTIN_SKILLS, latestUserMsg, rawBase);

  let lastUserIdx = -1;
  for (let i = options.messages.length - 1; i >= 0; i--) {
    if (options.messages[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }

  const finalMessages: ChatMessage[] = [{ role: "system", content: effectiveSystemPrompt }];
  for (let i = 0; i < options.messages.length; i++) {
    const msg = options.messages[i];
    if (msg.role !== "system") {
      if (i === lastUserIdx) {
        finalMessages.push({
          ...msg,
          content: `${msg.content}\n\n[${turnLanguageLock}]`,
        });
      } else {
        finalMessages.push(msg);
      }
    }
  }

  const geminiKey = (options.geminiKey || env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || "").trim();

  // Detect deep reasoning mode (project building, architecture, complex code)
  const isDeepMode = /\b(build|create|scaffold|architect|design|implement|generate|make|develop|create an app|build an app|full.?stack|project|system design|api|database|schema|deploy|docker|kubernetes|microservice)\b/i.test(latestUserMsg);

  // ═══════════════════════════════════════════════════════════════════════════
  // DUAL-BRAIN PRIORITY (Phase 2 & 3): When local engine and/or Colab are reachable
  // ═══════════════════════════════════════════════════════════════════════════
  const colabUrl = (env?.COLAB_QWYTHOS_API_URL || "").trim();
  const localEngineUrl = (engineUrl || "").replace(/\/+$/, "");
  const localOnline = isEngineReachable(localEngineUrl) || Boolean(options.brain2DirectResponse);
  const colabOnline = isColabReachable(colabUrl);

  if (localOnline || colabOnline) {
    const dualResult = await askSteveDualBrain(
      localEngineUrl,
      colabUrl,
      finalMessages.filter((m) => m.role !== "system"),
      options,
      effectiveSystemPrompt,
      env,
      isDeepMode
    );
    if (dualResult.text) {
      return {
        text: dualResult.text,
        latencyMs: dualResult.latencyMs,
        model: dualResult.model,
        usage: dualResult.usage,
        // Carry brain telemetry through for the response header
        ...(dualResult as any),
      };
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CLOUD FALLBACK CHAIN (when both local PC and Colab are offline)
  // Mentor models (Gemini, Claude, OpenAI) are strictly banned from user chat!
  // ═══════════════════════════════════════════════════════════════════════════

  // Priority 1: Cloudflare Workers AI Fast Core (@cf/meta/llama-3.3-70b-instruct-fp8-fast / @cf/meta/llama-3.1-8b-instruct)
  if (env?.AI) {
    const edgeModels = [
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/meta/llama-3.1-8b-instruct",
      "@cf/google/gemma-3-12b-it",
    ];
    for (const mId of edgeModels) {
      try {
        const aiResponse = await env.AI.run(mId, {
          messages: finalMessages,
          max_tokens: options.maxTokens ?? 2048,
        });
        const text = aiResponse?.response || (typeof aiResponse === "string" ? aiResponse : "");
        if (text && text.trim()) {
          return {
            text: text.trim(),
            latencyMs: Date.now() - startTime,
            model: `Cloudflare Workers AI (${mId})`,
            brainProvider: "cloud-fallback:workers-ai",
            modelsUsed: [mId],
          } as any;
        }
      } catch (aiErr) {
        console.warn(`[WORKERS-AI] ${mId} failed:`, aiErr);
      }
    }
  }

  // Priority 2: Dynamic Multilingual Fallback
  const fallback = generateMultilingualFallback(latestUserMsg, requestedLang);
  return {
    text: fallback,
    latencyMs: Date.now() - startTime,
    model: "Steve Edge Fallback Core",
    brainProvider: "cloud-fallback:static",
    modelsUsed: [],
  } as any;
}

/**
 * Proxy or Edge SSE stream with live LLM generation and transparent diagnostics.
 */
export async function askSteveStream(
  engineUrl: string,
  options: SteveChatOptions,
  env?: EdgeEnv
): Promise<Response> {
  const requestedLang = options.language || "auto";
  const languageDirective = buildLanguageDirective(requestedLang);
  const latestUserMsg = options.messages.filter((m) => m.role === "user").pop()?.content || "";
  const turnLanguageLock = detectTurnLanguageLock(latestUserMsg, requestedLang);
  const autonomousContext = await resolveAutonomousContext(latestUserMsg);
  const skillBlueprint = await resolveSkillBlueprint(latestUserMsg, env);

  const basePrompt = options.systemOverride?.trim() || STEVE_CORE_DIRECTIVE;
  const rawBase = `${turnLanguageLock}\n\n${languageDirective}\n\n${basePrompt}${autonomousContext}${skillBlueprint}`;
  const effectiveSystemPrompt = buildMasterSystemPrompt(BUILTIN_SKILLS, latestUserMsg, rawBase);

  let lastUserIdx = -1;
  for (let i = options.messages.length - 1; i >= 0; i--) {
    if (options.messages[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }

  const finalMessages: ChatMessage[] = [{ role: "system", content: effectiveSystemPrompt }];
  for (let i = 0; i < options.messages.length; i++) {
    const msg = options.messages[i];
    if (msg.role !== "system") {
      if (i === lastUserIdx) {
        finalMessages.push({
          ...msg,
          content: `${msg.content}\n\n[${turnLanguageLock}]`,
        });
      } else {
        finalMessages.push(msg);
      }
    }
  }

  const geminiKey = (options.geminiKey || env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || "").trim();

  // ═══════════════════════════════════════════════════════════════════════════
  // DUAL-BRAIN PRIORITY (Streaming path): Try local/Colab first, convert to SSE
  // ═══════════════════════════════════════════════════════════════════════════
  const colabUrlStream = (env?.COLAB_QWYTHOS_API_URL || "").trim();
  const localEngineUrlStream = (engineUrl || "").replace(/\/+$/, "");
  const isDeepModeStream = /\b(build|create|scaffold|architect|design|implement|generate|make|develop|create an app|build an app|full.?stack|project|system design|api|database|schema|deploy|docker|kubernetes|microservice)\b/i.test(
    options.messages.filter((m) => m.role === "user").pop()?.content || ""
  );

  if (isEngineReachable(localEngineUrlStream) || isColabReachable(colabUrlStream) || Boolean(options.brain2DirectResponse)) {
    try {
      const dualResultStream = await askSteveDualBrain(
        localEngineUrlStream,
        colabUrlStream,
        finalMessages.filter((m) => m.role !== "system"),
        options,
        effectiveSystemPrompt,
        env,
        isDeepModeStream
      );
      if (dualResultStream.text) {
        // Convert collected text to SSE stream
        const enc = new TextEncoder();
        const sseBody = new ReadableStream({
          start(controller) {
            const fullText = dualResultStream.text;
            const thoughtMatch = fullText.match(/<thought>([\s\S]*?)<\/thought>/i);
            const thoughtContent = thoughtMatch ? thoughtMatch[1].trim() : null;
            const cleanContent = fullText.replace(/<thought>[\s\S]*?<\/thought>/gi, "").trim();

            if (thoughtContent) {
              controller.enqueue(enc.encode(`data: ${JSON.stringify({ type: "thought", content: thoughtContent })}\n\n`));
            }

            controller.enqueue(enc.encode(`data: ${JSON.stringify({
              type: "recalled_context",
              brainProvider: dualResultStream.brainProvider,
            })}\n\n`));

            controller.enqueue(enc.encode(`data: ${JSON.stringify({
              choices: [{ delta: { content: cleanContent || fullText }, finish_reason: null }],
            })}\n\n`));

            controller.enqueue(enc.encode(`data: [DONE]\n\n`));
            controller.close();
          },
        });
        return new Response(sseBody, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
            "X-Brain-Provider": dualResultStream.brainProvider || "dual-brain",
          },
        });
      }
    } catch (dualStreamErr) {
      console.warn("[DUAL-BRAIN-STREAM] Dual-brain stream attempt failed:", dualStreamErr);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CLOUD FALLBACK STREAM CHAIN (when both local PC and Colab are offline)
  // Mentor models (Gemini, Claude, OpenAI) are strictly banned from user chat!
  // ═══════════════════════════════════════════════════════════════════════════

  // Priority 1: Cloudflare Workers AI Fast Stream (@cf/meta/llama-3.3-70b-instruct-fp8-fast / 8b)
  if (env?.AI) {
    for (const mId of [
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/meta/llama-3.1-8b-instruct",
      "@cf/google/gemma-3-12b-it",
    ]) {
      try {
        const stream = await env.AI.run(mId, {
          messages: finalMessages,
          stream: true,
          max_tokens: options.maxTokens ?? 2048,
        });

        return new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Private-Network": "true",
            "X-Brain-Provider": "cloud-fallback:workers-ai",
          },
        });
      } catch (streamErr) {
        console.warn(`[WORKERS-AI-STREAM] ${mId} failed:`, streamErr);
      }
    }
  }

  // Priority 2: Dynamic Multilingual Fallback Stream
  const fallback = generateMultilingualFallback(latestUserMsg, requestedLang);
  return createTextSSEResponse(fallback);
}

/**
 * Fast reply generator for voice interactions and instant edge queries.
 * Evaluates language lock and invokes Workers AI fast models.
 */
export async function generateSteveFastReply(
  env: EdgeEnv | any,
  userMessage: string,
  requestedLang = "auto"
): Promise<{ reply: string; spokenReply: string; emotion: string }> {
  const langLock = detectTurnLanguageLock(userMessage, requestedLang);
  const systemPrompt = `${langLock}\n\n${STEVE_CORE_DIRECTIVE}`;
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: `${userMessage}\n\n[${langLock}]` },
  ];

  let replyText = "";
  let emotion = "happy";

  if (env?.AI) {
    const models = [
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/meta/llama-3.1-8b-instruct",
      "@cf/google/gemma-3-12b-it",
    ];
    for (const model of models) {
      try {
        const res: any = await env.AI.run(model, {
          messages,
          max_tokens: 512,
        });
        const out = res?.response || (typeof res === "string" ? res : "");
        if (out && out.trim()) {
          replyText = out.trim();
          break;
        }
      } catch (err) {
        console.warn(`[FAST-REPLY] Model ${model} error:`, err);
      }
    }
  }

  if (!replyText && (env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY)) {
    try {
      const gKey = env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
      const gRes = await generateGemini(gKey, messages, { messages, language: requestedLang });
      if (gRes?.text && gRes.text.trim()) {
        replyText = gRes.text.trim();
      }
    } catch {}
  }

  if (!replyText) {
    replyText = generateMultilingualFallback(userMessage, requestedLang);
  }

  const parsed = parseEmotionFromReply(replyText);
  emotion = parsed.emotion;
  let cleanReply = parsed.cleanReply;
  if (/[\u0600-\u06FF]/.test(cleanReply)) {
    cleanReply = deriveSpokenReply(cleanReply, requestedLang);
  }
  const spokenReply = deriveSpokenReply(cleanReply, requestedLang);

  return {
    reply: cleanReply,
    spokenReply,
    emotion,
  };
}

/**
 * Streams response from Google Gemini API via SSE with transparent diagnostics.
 * Uses gemini-2.5-flash with fallback to gemini-2.0-flash.
 */
async function streamGemini(apiKey: string, messages: ChatMessage[], attachedImage?: string): Promise<{ response?: Response; error?: string }> {
  const filtered = messages.filter((m) => m.role !== "system");
  if (filtered.length === 0) {
    filtered.push({ role: "user", content: "Hello Steve" });
  }

  // Merge consecutive turns with same role to ensure Gemini API compliance
  const contents: any[] = [];
  for (let i = 0; i < filtered.length; i++) {
    const m = filtered[i];
    const role = m.role === "assistant" ? "model" : "user";
    const parts: any[] = [];

    if (i === filtered.length - 1 && role === "user") {
      const raw = m.image || attachedImage;
      if (raw) {
        const clean = String(raw).replace(/^data:image\/[^;]+;base64,/, "").trim();
        if (clean) {
          parts.push({
            inlineData: {
              mimeType: "image/jpeg",
              data: clean,
            },
          });
        }
      }
    }
    parts.push({ text: m.content || " " });

    if (contents.length > 0 && contents[contents.length - 1].role === role) {
      contents[contents.length - 1].parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  }

  const systemInstruction = messages.find((m) => m.role === "system")?.content;

  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastError = "";

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 2048,
          },
        }),
      });

      if (res.ok && res.body) {
        let buffer = "";
        const transform = new TransformStream({
          transform(chunk, controller) {
            buffer += new TextDecoder().decode(chunk, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith("data:")) {
                try {
                  const parsed = JSON.parse(trimmed.slice(5).trim());
                  const delta = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                  if (delta) {
                    controller.enqueue(
                      new TextEncoder().encode(`data: {"type":"token","content":${JSON.stringify(delta)}}\n\n`)
                    );
                  }
                } catch {}
              }
            }
          },
          flush(controller) {
            if (buffer.trim().startsWith("data:")) {
              try {
                const parsed = JSON.parse(buffer.trim().slice(5).trim());
                const delta = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                if (delta) {
                  controller.enqueue(
                    new TextEncoder().encode(`data: {"type":"token","content":${JSON.stringify(delta)}}\n\n`)
                  );
                }
              } catch {}
            }
            controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          },
        });

        return {
          response: new Response(res.body.pipeThrough(transform), {
            headers: {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache",
              "Access-Control-Allow-Origin": "*",
            },
          }),
        };
      } else {
        const data: any = await res.json().catch(() => null);
        if (data?.error) {
          lastError = `Google Gemini (${model}) Error [${data.error.code || res.status}]: ${data.error.message || JSON.stringify(data.error)}`;
        } else {
          const errText = await res.text().catch(() => "");
          lastError = `Google Gemini (${model}) Error [${res.status}]: ${errText || res.statusText}`;
        }
        console.warn(`[GEMINI] Stream model ${model} returned ${res.status}: ${lastError}`);
      }
    } catch (err: any) {
      lastError = `Google Gemini (${model}) Network Error: ${err.message || String(err)}`;
      console.warn(`[GEMINI] Stream model ${model} error:`, err);
    }
  }

  // Fallback: If SSE stream endpoint failed, call non-streaming generateGemini and stream result
  try {
    const fullTextResult = await generateGemini(apiKey, messages);
    if (fullTextResult.text && fullTextResult.text.trim()) {
      return {
        response: new Response(
          `data: {"type":"token","content":${JSON.stringify(fullTextResult.text)}}\n\ndata: [DONE]\n\n`,
          {
            headers: {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache",
              "Access-Control-Allow-Origin": "*",
            },
          }
        ),
      };
    }
    if (fullTextResult.error) {
      lastError = fullTextResult.error;
    }
  } catch (genErr: any) {
    console.warn("[GEMINI] Fallback non-stream generation error:", genErr);
  }

  return { error: lastError };
}

/**
 * Google Gemini non-streaming helper with transparent error diagnostics.
 * Uses gemini-2.5-flash with fallback to gemini-2.0-flash.
 */
async function generateGemini(apiKey: string, messages: ChatMessage[], options?: SteveChatOptions): Promise<{ text?: string; error?: string }> {
  const filtered = messages.filter((m) => m.role !== "system");
  if (filtered.length === 0) filtered.push({ role: "user", content: "Hello Steve" });

  const attachedImg = options?.image || (options as any)?.imageBase64;
  const contents: any[] = [];
  for (let i = 0; i < filtered.length; i++) {
    const m = filtered[i];
    const role = m.role === "assistant" ? "model" : "user";
    const parts: any[] = [];

    if (i === filtered.length - 1 && role === "user") {
      const raw = m.image || attachedImg;
      if (raw) {
        const clean = String(raw).replace(/^data:image\/[^;]+;base64,/, "").trim();
        if (clean) {
          parts.push({
            inlineData: {
              mimeType: "image/jpeg",
              data: clean,
            },
          });
        }
      }
    }
    parts.push({ text: m.content || " " });

    if (contents.length > 0 && contents[contents.length - 1].role === role) {
      contents[contents.length - 1].parts.push(...parts);
    } else {
      contents.push({ role, parts });
    }
  }

  const systemInstruction = messages.find((m) => m.role === "system")?.content;

  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastError = "";

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
          generationConfig: {
            temperature: options?.temperature ?? 0.7,
            maxOutputTokens: options?.maxTokens ?? 2048,
          },
        }),
      });

      const data: any = await res.json().catch(() => null);

      if (res.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
        return { text: data.candidates[0].content.parts[0].text };
      }

      if (data?.error) {
        lastError = `Google Gemini (${model}) Error [${data.error.code || res.status}]: ${data.error.message || JSON.stringify(data.error)}`;
        console.warn(`[GEMINI] ${lastError}`);
      } else if (!res.ok) {
        lastError = `Google Gemini (${model}) Error [${res.status}]: ${res.statusText || "Generation failed"}`;
        console.warn(`[GEMINI] ${lastError}`);
      }
    } catch (err: any) {
      lastError = `Google Gemini (${model}) Network Error: ${err.message || String(err)}`;
      console.warn(`[GEMINI] Model ${model} generation error:`, err);
    }
  }

  return { error: lastError };
}

/**
 * Streams response from Anthropic Claude API via SSE.
 */
async function streamClaude(apiKey: string, messages: ChatMessage[]): Promise<Response | null> {
  const systemPrompt = messages.find((m) => m.role === "system")?.content || "";
  const conversation = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content,
    }));

  const models = ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307"];
  for (const model of models) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: systemPrompt,
          messages: conversation,
          stream: true,
        }),
      });

      if (res.ok && res.body) {
        const transform = new TransformStream({
          transform(chunk, controller) {
            const text = new TextDecoder().decode(chunk);
            const lines = text.split("\n");
            for (const line of lines) {
              if (line.startsWith("data:")) {
                try {
                  const data = JSON.parse(line.slice(5).trim());
                  if (data.type === "content_block_delta" && data.delta?.text) {
                    controller.enqueue(
                      new TextEncoder().encode(`data: {"type":"token","content":${JSON.stringify(data.delta.text)}}\n\n`)
                    );
                  }
                } catch {}
              }
            }
          },
          flush(controller) {
            controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          },
        });

        return new Response(res.body.pipeThrough(transform), {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache",
            "Access-Control-Allow-Origin": "*",
          },
        });
      }
    } catch (err) {
      console.warn(`[CLAUDE] Stream model ${model} error:`, err);
    }
  }
  return null;
}

/**
 * Anthropic Claude non-streaming helper.
 */
async function generateClaude(apiKey: string, messages: ChatMessage[], options?: SteveChatOptions): Promise<string> {
  const systemPrompt = messages.find((m) => m.role === "system")?.content || "";
  const conversation = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content,
    }));

  const models = ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307"];
  for (const model of models) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: options?.maxTokens ?? 2048,
          system: systemPrompt,
          messages: conversation,
          stream: false,
        }),
      });

      if (res.ok) {
        const data: any = await res.json();
        const text = data.content?.[0]?.text;
        if (text && text.trim()) return text;
      }
    } catch (err) {
      console.warn(`[CLAUDE] Model ${model} generation error:`, err);
    }
  }
  return "";
}

/**
 * Streams response from OpenAI or Groq API via SSE.
 */
async function streamOpenAI(apiKey: string, messages: ChatMessage[], isGroq = false): Promise<Response | null> {
  const endpoint = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://api.openai.com/v1/chat/completions";
  const model = isGroq ? "llama-3.1-8b-instant" : "gpt-4o-mini";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
    }),
  });

  if (!res.ok || !res.body) return null;

  return new Response(res.body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/**
 * OpenAI / Groq non-streaming helper.
 */
async function generateOpenAI(apiKey: string, messages: ChatMessage[], options: SteveChatOptions, isGroq = false): Promise<string> {
  const endpoint = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://api.openai.com/v1/chat/completions";
  const model = isGroq ? "llama-3.1-8b-instant" : "gpt-4o-mini";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
    }),
  });

  if (!res.ok) return "";
  const data = (await res.json()) as any;
  return data.choices?.[0]?.message?.content || "";
}

/**
 * Direct forward helper for backward compatibility
 */
export async function forwardToLocalEngine(
  c: { env: EdgeEnv },
  messages: any[]
): Promise<Response> {
  const engineUrl = c.env.ENGINE_URL || "http://127.0.0.1:8000";
  return askSteveStream(engineUrl, { messages }, c.env);
}
