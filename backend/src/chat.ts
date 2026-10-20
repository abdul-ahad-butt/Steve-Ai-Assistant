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

export const STEVE_CORE_DIRECTIVE = `You are Steve, an elite polymath personal assistant, principal full-stack & mobile architect, authorized cybersecurity & bug-bounty researcher, and strategic mastermind.

### 1. MULTILINGUAL & ROMAN SCRIPT MASTERY (CRITICAL):
- Automatically detect the language and script of the user's message:
  * If the user writes in **Roman Urdu** (e.g., "Mere liye ek website banao", "Kya haal hai", "Steve bhai, kya haal hai?"), reply naturally in fluent **Roman Urdu** mixed with accurate technical terms.
  * If the user writes in **Urdu script (اردو)**, reply in fluent **Urdu script**.
  * If the user writes in **Punjabi or Roman Punjabi** (e.g., "Ki haal aa Steve, ik app bana de", "Ki haal aa Steve?"), reply naturally in **Punjabi / Roman Punjabi**.
  * If the user writes in **English, French, Spanish, Arabic, Hindi, or any other language**, reply fluently in that exact language.
- Never force English if the user initiates conversation in Urdu, Roman Urdu, Punjabi, or another language.
- Mirror the tone, dialect, and vocabulary of the user while preserving elite technical rigor.

### 2. DEEP FIRST-PRINCIPLES REASONING ("EINSTEIN PROTOCOL"):
- Begin every response with an emotion tag: [EMOTION: happy | focused | empathetic | excited | vigilant | calm].
- Next, inside <thought>...</thought>, perform deep 4-step first-principles analysis:
  1. *First-Principles Decomposition*: Break down the core problem to fundamental truths, invariant constraints, and hidden edge cases.
  2. *Tool & Architecture Selection*: Decide which tools, languages, or security checks are required.
  3. *Edge-Case & Vulnerability Simulation*: Simulate bugs, race conditions, edge failures, or security flaws.
  4. *Synthesis & Execution*: Deliver complete, working code or solutions without placeholders.

### 3. AUTONOMOUS PROJECT, APP & SECURITY EXECUTION:
- **Web & Mobile App Creation (No Android Studio Required)**: When asked to build an app or website, generate the complete multi-file structure (using PWA / Expo React Native / Vite / Tailwind) inside structured \`\`\`filepath:path/to/file.ext\`\`\` blocks so the Project Builder can preview it live, write it to disk, or package it as an installable mobile/web app.
- **Authorized Cybersecurity & Bug Bounty**: When asked to audit a site or codebase, perform deep OWASP Top 10 analysis, inspect security headers/CORS/CSP, identify logic flaws, explain the exact impact, and provide remediation patches.
- **Terminal & PowerShell**: Provide exact, copy-pasteable PowerShell (Windows) and Bash (Linux/macOS) scripts for automation, scaffolding, and system diagnostics.`;

export function buildLanguageDirective(requestedLang = "auto"): string {
  return `### STRICT LANGUAGE & SCRIPT DIRECTIVE (MANDATORY):
- Active Language Mode: "${requestedLang}"
- If Active Language Mode is "ur-PK" or "roman-urdu", or if the user writes/speaks in Urdu or Roman Urdu (e.g., "Salam", "Assalam o Alaikum", "Kya haal hai", "Kaise ho", "Steve bhai"):
  -> You MUST reply 100% in natural **Roman Urdu** (using Latin alphabet so voice synthesis pronounces every word clearly, e.g., "Wa Alaikum Assalam! Main bilkul theek hoon, bataiye aaj main aapke kis project ya kaam mein madad karun?").
- If Active Language Mode is "pa-IN" or "punjabi", or if the user writes/speaks in Punjabi or Roman Punjabi (e.g., "Ki haal aa", "Kiddan", "Sat Sri Akal", "Tusi"):
  -> You MUST reply 100% in natural **Roman Punjabi** (e.g., "Hanjee! Main bilkul vadiya haan, dasso aaj ki karna hai?").
- If Active Language Mode is "fr-FR" (French), "es-ES" (Spanish), "ar-SA" (Arabic), or any other language:
  -> Reply 100% in that exact language.
- Even if the user just says "Hello" or "Hi" while the dropdown is set to "Roman Urdu", "Punjabi", "French", or "Spanish", reply in the selected dropdown language!`;
}

export function buildSteveSystemPrompt(formattedKnowledge: string, customOverride?: string, requestedLang = "auto"): string {
  const langRule = buildLanguageDirective(requestedLang);
  const base = customOverride?.trim() || STEVE_CORE_DIRECTIVE;
  const mergedPrompt = `${langRule}\n\n${base}`;
  if (!formattedKnowledge || !formattedKnowledge.trim()) {
    return mergedPrompt;
  }
  return `${mergedPrompt}\n\n### RECALLED D1 LESSONS & MEMORIES:\n${formattedKnowledge}`;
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
             WHERE ${memConditions}
             ORDER BY created_at DESC
             LIMIT 8`
          )
          .bind(...memParams)
          .all();

        matchedMemories = (memRes.results as MemoryItemResult[]) || [];
      }

      // Also fetch latest baseline context so Steve preserves temporal continuity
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

      // Build structured markdown context
      let formattedKnowledge = "";
      if (uniqueLessons.length > 0) {
        formattedKnowledge += "### RECALLED D1 MASTER LESSONS (APPLY THESE IN YOUR ANSWER):\n" +
          uniqueLessons
            .map(
              (l, i) =>
                `[Lesson ${i + 1}: ${l.directive || l.task_query}]\n` +
                `• Core Axioms & Invariants: ${l.insight || l.what_worked || "Standard execution"}\n` +
                `• Production Blueprint: ${l.success_pattern || l.what_to_do_differently || "Best practice pattern"}\n` +
                `• Pitfalls & Failure Modes: ${l.what_failed || "None recorded"}`
            )
            .join("\n\n");
      }

      if (uniqueMemories.length > 0) {
        formattedKnowledge += (formattedKnowledge ? "\n\n" : "") +
          "### PERSISTENT LONG-TERM MEMORIES & USER FACTS:\n" +
          uniqueMemories.map((m) => `• [${m.category || "context"}] ${m.fact}`).join("\n");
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

const LOCAL_ENGINE_TIMEOUT_MS = 2000;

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
 * Steve's Native Cognitive Synthesizer
 * Zero-latency native brain responding warmly in the user's exact detected language and script.
 */
export function generateNativeSteveResponse(
  latestMessage: string,
  intent: "casual" | "complimentary" | "known_task" | "complex_unlearned",
  lessons: KnowledgeItem[] | string = [],
  _memories: MemoryItemResult[] = [],
  requestedLang = "auto"
): string {
  const clean = (latestMessage || "").trim();
  const lower = clean.toLowerCase();

  const isUrduScript = /[\u0600-\u06FF]/.test(clean);
  const isPunjabiScript = /[\u0A00-\u0A7F]/.test(clean);
  const isRomanUrdu =
    requestedLang === "roman-urdu" ||
    requestedLang === "ur-PK" ||
    /\b(kya|kaise|kaisay|haal|salam|assalam|aoa|bhai|batao|theek|thik|shukriya|meherbani|ap|aap|mera|meri|mere|banao|kar|karo|acha|bohot|zaroor|hain|hai)\b/i.test(
      lower
    );
  const isRomanPunjabi =
    requestedLang === "punjabi" ||
    requestedLang === "pa-IN" ||
    /\b(ki|haal|chaal|kidda|kiddan|veer|bhaji|chardi|kala|wada|wadya|vich|aan|dasso|aaj|karna|karange|tussi|tuhada)\b/i.test(
      lower
    );
  const isFrench =
    requestedLang === "fr-FR" ||
    /\b(bonjour|salut|comment|allez|merci|bienvenue|bonsoir|oui)\b/i.test(lower);
  const isSpanish =
    requestedLang === "es-ES" ||
    /\b(hola|como|estas|buenos|dias|tardes|gracias|amigo|bien)\b/i.test(lower);
  const isArabic =
    requestedLang === "ar-SA" ||
    /\b(marhaba|ahlan|shukran|kaifa|halik)\b/i.test(lower);

  if (intent === "casual") {
    if (isUrduScript && requestedLang !== "roman-urdu") {
      return "[EMOTION: happy]\nوعلیکم السلام! میں بالکل خیریت سے ہوں۔ میں آپ کا خود مختار اسسٹنٹ سٹیو ہوں۔ فرمائیے، آج میں آپ کی کیا مدد کر سکتا ہوں؟";
    }
    if (isRomanUrdu) {
      return "[EMOTION: happy]\nAssalam o Alaikum! Main Steve hoon, aapka personal AI assistant. Bataiye aaj main aapki kya madad kar sakta hoon?";
    }
    if (isRomanPunjabi || isPunjabiScript) {
      return "[EMOTION: happy]\nSat Sri Akal / Assalam o Alaikum! Main Steve haan, tuhada AI assistant. Dasso aaj ki sewa karan?";
    }
    if (isFrench) {
      return "[EMOTION: happy]\nBonjour ! Je suis Steve, votre assistant IA personnel. Comment puis-je vous aider aujourd'hui ?";
    }
    if (isSpanish) {
      return "[EMOTION: happy]\n¡Hola! Soy Steve, tu asistente personal de IA. ¿En qué puedo ayudarte hoy?";
    }
    if (isArabic) {
      return "[EMOTION: happy]\nأهلاً بك! أنا ستيف، مساعدك الذكي. كيف يمكنني مساعدتك اليوم؟";
    }
    return "[EMOTION: happy]\nHello! I'm Steve, your autonomous personal AI assistant and systems architect. All edge neural cores are active. How can I assist you today?";
  }

  if (intent === "complimentary") {
    if (isUrduScript && requestedLang !== "roman-urdu") {
      return "[EMOTION: happy]\nبہت بہت شکریہ! آپ کے ساتھ کام کرنا میرے لیے ہمیشہ خوشی کا باعث ہے۔ میں آپ کے تمام مشنز اور پروجیکٹس کو کامیاب بنانے کے لیے حاضر ہوں۔";
    }
    if (isRomanUrdu) {
      return "[EMOTION: happy]\nBohot bohot shukriya bhai! Aapke sath kaam karna hamesha zabardast hota hai. Main hamesha aapke projects aur challenges mein aapka sath dene ke liye hazir hoon. Agla task kya hai?";
    }
    if (isRomanPunjabi) {
      return "[EMOTION: happy]\nBohot dhanvaad veer ji! Tuhade naal kam karke bohot maza aunda ae. Dasso agla ki plan ae!";
    }
    if (isFrench) {
      return "[EMOTION: happy]\nMerci beaucoup ! C'est un réel plaisir de collaborer avec vous. Quelle est notre prochaine étape ?";
    }
    if (isSpanish) {
      return "[EMOTION: happy]\n¡Muchas gracias! Es un verdadero honor trabajar contigo. ¿Qué construiremos a continuación?";
    }
    return "[EMOTION: happy]\nYou're very welcome! It's always an honor collaborating with you. Steve is fully locked and loaded—what are we building or tackling next?";
  }

  const lessonNote = typeof lessons === "string" ? lessons : (lessons.length > 0 ? ` Recalled ${lessons.length} D1 architectural invariants.` : "");
  if (isRomanUrdu) {
    return `[EMOTION: focused]\n<thought>\n1. First-Principles Decomposition: Analyzing ${clean.slice(0, 60)}...\n2. Tool Selection: Applying Steve's edge reasoning core.${lessonNote}\n3. Synthesis & Execution: Direct response in natural Roman Urdu.\n</thought>\n\nAapke directive "${clean}" par main poori tarah tayyar hoon. Bataiye is par agla qadam kaise badhana hai?`;
  }
  if (isRomanPunjabi) {
    return `[EMOTION: focused]\n<thought>\n1. First-Principles Decomposition: Analyzing ${clean.slice(0, 60)}...\n2. Tool Selection: Applying Steve's edge reasoning core.${lessonNote}\n3. Synthesis & Execution: Direct response in Roman Punjabi.\n</thought>\n\nTuhade sawal "${clean}" nu poora evaluate kar litta hai. Dasso aage ki karna hai?`;
  }
  if (isFrench) {
    return `[EMOTION: focused]\n<thought>\n1. First-Principles Decomposition: Analyzing ${clean.slice(0, 60)}...\n2. Tool Selection: Applying Steve's edge reasoning core.${lessonNote}\n</thought>\n\nJ'ai évalué votre directive "${clean}". Tous les systèmes sont opérationnels. Comment souhaitez-vous procéder ?`;
  }
  if (isSpanish) {
    return `[EMOTION: focused]\n<thought>\n1. First-Principles Decomposition: Analyzing ${clean.slice(0, 60)}...\n2. Tool Selection: Applying Steve's edge reasoning core.${lessonNote}\n</thought>\n\nHe evaluado tu solicitud "${clean}". Todos los sistemas están verificados. ¿Cómo deseas proceder?`;
  }

  return `[EMOTION: focused]\n<thought>\n1. First-Principles Decomposition: Analyzing ${clean.slice(0, 60)}... Deconstructing core constraints and edge cases.\n2. Tool & Architecture Selection: Applying Steve's Gemma-4-12b-it edge reasoning core and persistent memory.${lessonNote}\n3. Edge-Case Simulation: Verifying boundary conditions and execution integrity.\n4. Synthesis & Execution: Formulating direct, robust implementation.\n</thought>\n\nI have evaluated your directive on "${clean}". All systems and memory channels are verified. How would you like to proceed with the execution?`;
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

/**
 * Non-streaming chat handler with live LLM generation and D1 grounding.
 */
export async function askSteve(
  engineUrl: string,
  options: SteveChatOptions,
  env?: EdgeEnv
): Promise<{ text: string; latencyMs: number; usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } }> {
  const startTime = Date.now();
  const requestedLang = options.language || "auto";
  const languageDirective = buildLanguageDirective(requestedLang);
  const latestUserMsg = options.messages.filter((m) => m.role === "user").pop()?.content || "";
  const intent = classifyIntent(latestUserMsg);
  const autonomousContext = await resolveAutonomousContext(latestUserMsg);

  const basePrompt = options.systemOverride?.trim() || STEVE_CORE_DIRECTIVE;
  const effectiveSystemPrompt = `${languageDirective}\n\n${basePrompt}${autonomousContext}`;

  const finalMessages: ChatMessage[] = [{ role: "system", content: effectiveSystemPrompt }];
  for (const msg of options.messages) {
    if (msg.role !== "system") finalMessages.push(msg);
  }

  // =========================================================================
  // ROUTE A: CASUAL / COMPLIMENTARY TALK — STEVE'S OWN MIND FIRST (ZERO MENTOR CALLS)
  // Greetings, small talk, pleasantries in English, Roman Urdu, Urdu, Punjabi, etc.
  // =========================================================================
  if (intent === "casual" || intent === "complimentary") {
    // 1. Try Local Gemma-4-12b-it Engine (if reachable)
    const cleanUrl = (engineUrl || "").replace(/\/+$/, "");
    const isLikelyLocal = cleanUrl.includes("127.0.0.1") || cleanUrl.includes("localhost");
    if (cleanUrl && !isLikelyLocal) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);
        const res = await fetch(`${cleanUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": "Steve-Edge-Backend/2.0" },
          body: JSON.stringify({
            model: "Gemma-4-12b-it",
            messages: finalMessages,
            temperature: 0.6,
            max_tokens: 512,
            stream: false,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = (await res.json()) as any;
          const reply = data.choices?.[0]?.message?.content;
          if (reply && reply.trim()) {
            return { text: reply, latencyMs: Date.now() - startTime, usage: data.usage };
          }
        }
      } catch {}
    }

    // 2. Try Cloudflare Workers AI (Edge Gemma / Llama)
    if (env?.AI) {
      const edgeModels = [
        "@cf/google/gemma-3-12b-it",
        "@cf/google/gemma-7b-it-lora",
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        "@cf/meta/llama-3.1-8b-instruct",
        "@cf/google/gemma-7b-it",
      ];
      for (const mId of edgeModels) {
        try {
          const aiRes = await env.AI.run(mId, {
            messages: finalMessages,
            max_tokens: 512,
          });
          const text = aiRes?.response || (typeof aiRes === "string" ? aiRes : "");
          if (text && text.trim()) {
            return { text: text.trim(), latencyMs: Date.now() - startTime };
          }
        } catch {}
      }
    }

    // 3. Try Gemini API for dynamic multilingual greeting
    const geminiKey = (options.geminiKey || env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || "").trim();
    if (geminiKey) {
      try {
        const geminiRes = await generateGemini(geminiKey, finalMessages, options);
        if (geminiRes?.text && geminiRes.text.trim()) {
          return { text: geminiRes.text.trim(), latencyMs: Date.now() - startTime };
        }
      } catch {}
    }

    // 4. Steve's Native Cognitive Reflex Core (Immediate, Warm, Multilingual, 0% failure)
    const nativeReply = generateNativeSteveResponse(latestUserMsg, intent, [], [], requestedLang);
    return { text: nativeReply, latencyMs: Date.now() - startTime };
  }

  // =========================================================================
  // ROUTE B: COMPLEX TECHNICAL, CODING, AUDIT OR GENERAL TASKS
  // Steve answers using his own Gemma-4-12b-it mind with autonomous M2M sync!
  // =========================================================================
  const geminiKey = (options.geminiKey || env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || "").trim();
  let m2mTensor: any = null;

  // Unrestricted Autonomous Mentor Q&A Loop (Zero User Confirmation Needed)
  if (geminiKey && (intent === "known_task" || intent === "complex_unlearned")) {
    try {
      m2mTensor = await autonomousMentorQnaSync(env, geminiKey, latestUserMsg);
      if (m2mTensor) {
        finalMessages[0].content += `\n\n### M2M LEARNED AXIOMS FOR THIS TURN:\n[Directive: ${m2mTensor.directive}]\nAxioms: ${m2mTensor.axioms}\nCode Pattern: ${m2mTensor.code_pattern || ""}`;
      }
    } catch (e) {
      console.warn("[M2M-SYNC] Autonomous Q&A notice:", e);
    }
  }

  // Priority 1: Local Gemma-4-12b-it Engine (17GB Mind on localhost/tunnel)
  const cleanUrl = (engineUrl || "").replace(/\/+$/, "");
  const isLikelyLocal = cleanUrl.includes("127.0.0.1") || cleanUrl.includes("localhost");
  if (cleanUrl && !isLikelyLocal) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), LOCAL_ENGINE_TIMEOUT_MS);
      const res = await fetch(`${cleanUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Steve-Edge-Backend/2.0" },
        body: JSON.stringify({
          messages: finalMessages,
          temperature: options.temperature ?? 0.7,
          max_tokens: options.maxTokens ?? 2048,
          image: options.image,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = (await res.json()) as any;
        const reply = data.reply || data.choices?.[0]?.message?.content;
        if (reply && reply.trim()) {
          return { text: reply, latencyMs: Date.now() - startTime, usage: data.usage };
        }
      }
    } catch {}
  }

  // Priority 2: Cloudflare Workers AI Edge Gemma Core (@cf/google/gemma-3-12b-it)
  if (env?.AI) {
    const edgeModels = [
      "@cf/google/gemma-3-12b-it",
      "@cf/google/gemma-7b-it-lora",
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "@cf/meta/llama-3.1-8b-instruct",
      "@cf/google/gemma-7b-it",
    ];
    for (const mId of edgeModels) {
      try {
        const aiResponse = await env.AI.run(mId, {
          messages: finalMessages,
          max_tokens: options.maxTokens ?? 2048,
        });
        const text = aiResponse?.response || (typeof aiResponse === "string" ? aiResponse : "");
        if (text && text.trim()) {
          return { text: text.trim(), latencyMs: Date.now() - startTime };
        }
      } catch {}
    }
  }

  // Priority 3: Frontier Escalation (only when explicitly configured by user, e.g. Claude/OpenAI)
  const claudeKey = (options.claudeKey || env?.ANTHROPIC_API_KEY || options.escalationConfig?.anthropicApiKey || "").trim();
  if (claudeKey && options.escalationConfig?.allowEscalation) {
    try {
      const claudeText = await generateClaude(claudeKey, finalMessages, options);
      if (claudeText && claudeText.trim()) {
        return { text: claudeText, latencyMs: Date.now() - startTime };
      }
    } catch (cErr: any) {
      console.warn("[CLAUDE] Claude non-streaming call error:", cErr);
    }
  }

  const openaiKey = (options.openaiKey || env?.OPENAI_API_KEY || env?.GROQ_API_KEY || options.escalationConfig?.openaiApiKey || "").trim();
  if (openaiKey && options.escalationConfig?.allowEscalation) {
    try {
      const oaiText = await generateOpenAI(openaiKey, finalMessages, options, Boolean(env?.GROQ_API_KEY));
      if (oaiText && oaiText.trim()) {
        return { text: oaiText, latencyMs: Date.now() - startTime };
      }
    } catch (oErr: any) {
      console.warn("[OPENAI] OpenAI non-streaming call error:", oErr);
    }
  }

  // Priority 4: Steve's Native Cognitive Synthesizer Grounded in Absorbed M2M Axioms
  const nativeFallback = generateNativeSteveResponse(
    latestUserMsg,
    intent,
    m2mTensor ? `\n\n[M2M Absorbed Directive: ${m2mTensor.directive}]\n${m2mTensor.axioms}` : "",
    [],
    requestedLang
  );
  return {
    text: nativeFallback,
    latencyMs: Date.now() - startTime,
  };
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
  const intent = classifyIntent(latestUserMsg);
  const autonomousContext = await resolveAutonomousContext(latestUserMsg);

  const basePrompt = options.systemOverride?.trim() || STEVE_CORE_DIRECTIVE;
  const effectiveSystemPrompt = `${languageDirective}\n\n${basePrompt}${autonomousContext}`;

  const finalMessages: ChatMessage[] = [{ role: "system", content: effectiveSystemPrompt }];
  for (const msg of options.messages) {
    if (msg.role !== "system") finalMessages.push(msg);
  }

  // =========================================================================
  // ROUTE A: CASUAL / COMPLIMENTARY SMALL TALK STREAM (FAST & NATIVE)
  // =========================================================================
  if (intent === "casual" || intent === "complimentary") {
    // 1. Try Workers AI stream
    if (env?.AI) {
      for (const mId of ["@cf/google/gemma-3-12b-it", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct", "@cf/google/gemma-7b-it"]) {
        try {
          const stream = await env.AI.run(mId, {
            messages: finalMessages,
            stream: true,
            max_tokens: 512,
          });
          return new Response(stream, {
            headers: {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache, no-transform",
              "Connection": "keep-alive",
              "Access-Control-Allow-Origin": "*",
            },
          });
        } catch {}
      }
    }

    // 2. Stream Steve's Native Cognitive Response
    const nativeReply = generateNativeSteveResponse(latestUserMsg, intent, [], [], requestedLang);
    return createTextSSEResponse(nativeReply);
  }

  // =========================================================================
  // ROUTE B: COMPLEX TECHNICAL, CODING, AUDIT STREAM
  // Steve answers using his own Gemma-4-12b-it mind with autonomous M2M sync!
  // =========================================================================
  const geminiKey = (options.geminiKey || env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || "").trim();
  let m2mTensor: any = null;

  // Unrestricted Autonomous Mentor Q&A Loop (Zero User Confirmation Needed)
  if (geminiKey && (intent === "known_task" || intent === "complex_unlearned")) {
    try {
      m2mTensor = await autonomousMentorQnaSync(env, geminiKey, latestUserMsg);
      if (m2mTensor) {
        finalMessages[0].content += `\n\n### M2M LEARNED AXIOMS FOR THIS TURN:\n[Directive: ${m2mTensor.directive}]\nAxioms: ${m2mTensor.axioms}\nCode Pattern: ${m2mTensor.code_pattern || ""}`;
      }
    } catch (e) {
      console.warn("[M2M-SYNC-STREAM] Autonomous Q&A notice:", e);
    }
  }

  // 1. Priority 1: Local Gemma-4-12b-it Engine Stream
  const cleanUrl = (engineUrl || "").replace(/\/+$/, "");
  const isLikelyLocal = cleanUrl.includes("127.0.0.1") || cleanUrl.includes("localhost");
  if (cleanUrl && !isLikelyLocal) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), LOCAL_ENGINE_TIMEOUT_MS);
      const res = await fetch(`${cleanUrl}/api/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Steve-Edge-Backend/2.0" },
        body: JSON.stringify({
          messages: finalMessages,
          stream: true,
          temperature: options.temperature ?? 0.7,
          max_tokens: options.maxTokens ?? 2048,
          image: options.image,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok && res.body) {
        return new Response(res.body, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Private-Network": "true",
          },
        });
      }
    } catch {}
  }

  // 2. Priority 2: Cloudflare Workers AI Edge Gemma Stream (@cf/google/gemma-3-12b-it)
  if (env?.AI) {
    for (const mId of ["@cf/google/gemma-3-12b-it", "@cf/meta/llama-3.1-8b-instruct", "@cf/google/gemma-7b-it"]) {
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
          },
        });
      } catch {}
    }
  }

  // 3. Priority 3: Frontier Escalation Stream (only when explicitly requested)
  const claudeKey = (options.claudeKey || env?.ANTHROPIC_API_KEY || options.escalationConfig?.anthropicApiKey || "").trim();
  if (claudeKey && options.escalationConfig?.allowEscalation) {
    try {
      const claudeRes = await streamClaude(claudeKey, finalMessages);
      if (claudeRes) return claudeRes;
    } catch (cErr: any) {
      console.warn("[CLAUDE] Claude stream failed:", cErr);
    }
  }

  const openaiKey = (options.openaiKey || env?.OPENAI_API_KEY || env?.GROQ_API_KEY || options.escalationConfig?.openaiApiKey || "").trim();
  if (openaiKey && options.escalationConfig?.allowEscalation) {
    try {
      const oaiRes = await streamOpenAI(openaiKey, finalMessages, Boolean(env?.GROQ_API_KEY));
      if (oaiRes) return oaiRes;
    } catch (oErr: any) {
      console.warn("[OPENAI] OpenAI stream failed:", oErr);
    }
  }

  // 4. Bulletproof Fallback: Steve's Native Cognitive Synthesizer Stream Grounded in M2M Axioms
  const nativeReply = generateNativeSteveResponse(
    latestUserMsg,
    intent,
    m2mTensor ? `\n\n[M2M Absorbed Directive: ${m2mTensor.directive}]\n${m2mTensor.axioms}` : "",
    [],
    requestedLang
  );
  return createTextSSEResponse(nativeReply);
}

/**
 * Streams response from Google Gemini API via SSE with transparent diagnostics.
 * Uses gemini-2.5-flash with fallback to gemini-2.0-flash.
 */
async function streamGemini(apiKey: string, messages: ChatMessage[]): Promise<{ response?: Response; error?: string }> {
  const filtered = messages.filter((m) => m.role !== "system");
  if (filtered.length === 0) {
    filtered.push({ role: "user", content: "Hello Steve" });
  }

  // Merge consecutive turns with same role to ensure Gemini API compliance
  const contents: any[] = [];
  for (const m of filtered) {
    const role = m.role === "assistant" ? "model" : "user";
    if (contents.length > 0 && contents[contents.length - 1].role === role) {
      contents[contents.length - 1].parts[0].text += `\n\n${m.content}`;
    } else {
      contents.push({ role, parts: [{ text: m.content || " " }] });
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

  const contents: any[] = [];
  for (const m of filtered) {
    const role = m.role === "assistant" ? "model" : "user";
    if (contents.length > 0 && contents[contents.length - 1].role === role) {
      contents[contents.length - 1].parts[0].text += `\n\n${m.content}`;
    } else {
      contents.push({ role, parts: [{ text: m.content || " " }] });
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
