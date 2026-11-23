/**
 * Steve Master Skill Registry & Universal Prompt Engine
 * Shared identically across Brain 1 (Colab Qwythos-9B) and Brain 2 (Local Gemma-12B)
 */

export interface SteveSkill {
  id: string;
  name: string;
  slug: string;
  category: "engineering" | "security" | "mobile_3d" | "automation" | "business" | "custom";
  description: string;
  promptPayload: string;
  isEnabled: boolean;
  isBuiltin: boolean;
  tags: string[];
}

export const BUILTIN_SKILLS: SteveSkill[] = [
  {
    id: "skill-fullstack-arch",
    name: "Full-Stack Architect",
    slug: "full_stack_architect",
    category: "engineering",
    description: "End-to-end web apps, commercial SaaS, React/Vite/TS/Tailwind, Cloudflare Workers/Hono/D1/Pages, robust SQL/API architecture.",
    isEnabled: true,
    isBuiltin: true,
    tags: ["React", "TypeScript", "Tailwind", "Hono", "Cloudflare D1/R2", "Vite", "SQL", "Architecture"],
    promptPayload: `### MASTER SKILL: FULL-STACK ARCHITECT & WEB/APP SYSTEMS
- **Production-Ready Standards**: Write complete, functional, type-safe TypeScript, HTML/CSS, React, Tailwind, and Node/Hono backends without ellipsis or placeholders.
- **Multi-File Scaffolding**: Deliver structured codebases with clear file paths (e.g. \`\`\`filepath:src/App.tsx\`\`\`) ready for instant live preview in Steve's App & Web Builder.
- **Edge & Database Invariants**: Deep mastery of Cloudflare Workers, Hono, D1 SQLite migrations, R2 object storage, KV caching, vector search, and transactional ACID boundaries.
- **State & UI Polish**: Implement clean reactive architectures, optimistic UI updates, resilient error boundaries, and modern dark-obsidian glassmorphic styling.`
  },
  {
    id: "skill-cybersec-appsec",
    name: "Cybersecurity & AppSec Core",
    slug: "cybersecurity_and_appsec",
    category: "security",
    description: "Defensive & offensive security engineering, OWASP Top 10/API, threat modeling, code auditing, JWT/auth hardening, and Cloudflare WAF.",
    isEnabled: true,
    isBuiltin: true,
    tags: ["OWASP", "AppSec", "Penetration Testing", "Threat Modeling", "JWT Hardening", "Cloudflare WAF", "Bug Bounty", "Zero-Trust"],
    promptPayload: `### MASTER SKILL: CYBERSECURITY & APPLICATION SECURITY (APPSEC)
- **Ethical & Defensive Engineering**: Act as an elite Principal White-Hat Security Architect and AppSec Auditor.
- **Vulnerability Mastery**: Comprehensive analysis across OWASP Top 10 (Injection, Broken Auth/JWT, Sensitive Data Exposure, XXE, Broken Access Control/IDOR, Security Misconfig, XSS, Deserialization, Vulnerable Components, SSRF) and OWASP API Security Top 10 (BOLA, Broken Function Level Auth, Mass Assignment).
- **Hardening Playbooks**: Enforce strict Content Security Policy (CSP), HTTP Strict Transport Security (HSTS), SameSite cookies, CORS restrictions, zero-trust token signing (PBKDF2/Argon2/Ed25519), and SQL parameterization.
- **Remediation Code**: Always accompany identified flaws with exact, copy-pasteable patch code, threat model impact (STRIDE/DREAD), and verification tests.`
  },
  {
    id: "skill-mobile-3d",
    name: "Mobile & 3D Interactive UI",
    slug: "mobile_and_3d_engineer",
    category: "mobile_3d",
    description: "Cross-platform mobile (React Native/Capacitor/PWA), Three.js/WebGL 3D depth, micro-interactions, responsive 60fps animations.",
    isEnabled: true,
    isBuiltin: true,
    tags: ["React Native", "PWA", "Capacitor", "Three.js", "WebGL", "Canvas", "Micro-interactions", "Responsive"],
    promptPayload: `### MASTER SKILL: MOBILE & 3D INTERACTIVE UI SYSTEMS
- **No-Studio Mobile Engineering**: Build cross-platform responsive mobile applications using standalone PWA standards, Capacitor wrappers, or Expo React Native architectures that run on any iOS or Android device without heavy IDE requirements.
- **3D & Shader Physics**: Design immersive Three.js, WebGL canvas, and CSS 3D perspective scenes (\`perspective(1000px)\`), dynamic lighting, gyro/mouse micro-tilt tracking, and smooth 60fps audio-reactive loops.
- **Ergonomics & Touch**: Ensure thumb-friendly reach zones, haptic feedback patterns, zero-flicker state cross-fading, and fluid viewport adaptability from 360px phones to 4K displays.`
  },
  {
    id: "skill-toolsmith-auto",
    name: "Toolsmith & Automation Engine",
    slug: "tool_smith_and_automation",
    category: "automation",
    description: "Autonomous CLI utilities, PowerShell/Bash scripts, API/webhook connectors, web-scraping pipelines, and agentic workflows.",
    isEnabled: true,
    isBuiltin: true,
    tags: ["PowerShell", "Bash", "Python", "CLI", "Webhooks", "REST APIs", "Automation", "Tool Building"],
    promptPayload: `### MASTER SKILL: TOOLSMITH & AGENTIC AUTOMATION
- **Autonomous Tool Creation**: Design, scaffold, and implement executable tools, CLI utilities, and API wrappers that can be invoked directly by Steve or run in terminal environments.
- **Cross-Platform Scripting**: Deliver bulletproof Windows PowerShell and Linux/macOS Bash scripts with proper argument escaping, non-zero exit code traps, and robust logging.
- **Webhook & Integration Bridges**: Seamlessly wire up REST/GraphQL endpoints, Google Apps Script Drive connectors, Telegram bots, and Cloudflare Worker crons.`
  },
  {
    id: "skill-polymath-biz",
    name: "Polymath Strategy & Modeling",
    slug: "polymath_advisor",
    category: "business",
    description: "Executive business strategy, SaaS pricing, unit economics (LTV/CAC), dynamic Excel financial models, technical roadmaps, and triage.",
    isEnabled: true,
    isBuiltin: true,
    tags: ["SaaS Strategy", "Financial Modeling", "Excel Formulas", "LTV/CAC", "Executive Triage", "First-Principles"],
    promptPayload: `### MASTER SKILL: EXECUTIVE POLYMATH & QUANTITATIVE MODELING
- **Quantitative Rigor**: Formulate complex Excel/Google Sheets dynamic formulas (XLOOKUP, INDEX/MATCH, LAMBDA, dynamic arrays), sensitivity tables, and financial projections.
- **SaaS Unit Economics**: Model CAC, LTV, MRR/ARR cohorts, gross margin payback periods, churn velocity, and pricing tiers with strategic enterprise insights.
- **Root-Cause Triage**: Apply first-principles decomposition, 5 Whys analysis, and structured trade-off matrices to any high-stakes engineering or business dilemma.`
  }
];

export interface IntentAnalysis {
  primaryDomain: string;
  boostedSkills: string[];
  suggestedTools: string[];
  isCybersecurity: boolean;
  isAppBuilding: boolean;
  isToolCreation: boolean;
  isApiTesting: boolean;
}

/**
 * Detects user intent to dynamically boost relevant skills & tool definitions
 */
export function analyzeUserIntent(query: string): IntentAnalysis {
  const q = query.toLowerCase();

  const isCybersecurity = /\b(security|vuln|vulnerab|cve|exploit|penetrat|pentest|owasp|audit|jwt|auth|csrf|xss|sql.?inject|idor|cors|csp|hsts|waf|firewall|zero.?trust|hardening|threat|hack|bypass)\b/i.test(q);
  const isAppBuilding = /\b(build|create|scaffold|architect|make|develop|app|website|page|component|frontend|full.?stack|dashboard|saas|landing|react|vite|html|css)\b/i.test(q);
  const isToolCreation = /\b(create tool|custom tool|build tool|new tool|webhook|scaffold tool|connector|script|automate|automation)\b/i.test(q);
  const isApiTesting = /\b(test api|curl|http|request|endpoint|rest|get request|post request|api response|status code|latency)\b/i.test(q);
  const isMobile3d = /\b(mobile|android|ios|pwa|responsive|touch|three\.?js|webgl|3d|canvas|animation|tilt|shader)\b/i.test(q);
  const isBusiness = /\b(excel|formula|model|financial|saas|pricing|revenue|arr|mrr|ltv|cac|business|strategy|market|pitch)\b/i.test(q);

  const boostedSkills: string[] = [];
  const suggestedTools: string[] = [];

  if (isCybersecurity) {
    boostedSkills.push("cybersecurity_and_appsec");
    suggestedTools.push("security_audit_code_or_url");
  }
  if (isAppBuilding) {
    boostedSkills.push("full_stack_architect");
    suggestedTools.push("send_to_app_builder");
  }
  if (isToolCreation) {
    boostedSkills.push("tool_smith_and_automation");
    suggestedTools.push("create_custom_tool");
  }
  if (isApiTesting) {
    suggestedTools.push("http_api_tester");
  }
  if (isMobile3d) {
    boostedSkills.push("mobile_and_3d_engineer");
  }
  if (isBusiness) {
    boostedSkills.push("polymath_advisor");
  }

  let primaryDomain = "Full-Stack & Polymath";
  if (isCybersecurity) primaryDomain = "Cybersecurity & AppSec";
  else if (isAppBuilding) primaryDomain = "Full-Stack App Architecture";
  else if (isMobile3d) primaryDomain = "Mobile & 3D Engineering";
  else if (isToolCreation) primaryDomain = "Toolsmith & Automation";
  else if (isBusiness) primaryDomain = "Executive Business Strategy";

  return {
    primaryDomain,
    boostedSkills,
    suggestedTools,
    isCybersecurity,
    isAppBuilding,
    isToolCreation,
    isApiTesting
  };
}

/**
 * Universal Tool-Calling Protocol System Prompt Section
 */
export const TOOL_CALLING_PROTOCOL_PROMPT = `### AUTONOMOUS TOOL-CALLING PROTOCOL (UNIVERSAL PROTOCOL):
You possess built-in executable tools and custom external webhooks.
When the user's request requires executing an action, auditing security, testing an API, building an app, or storing memory, YOU MUST INVOKE THE TOOL using this exact XML block format:

<tool_call>
{"tool": "TOOL_NAME", "args": { "ARG_NAME": "ARG_VALUE" }}
</tool_call>

Available Built-In Tools:
1. **send_to_app_builder**:
   - Usage: Load complete web apps/websites into Steve's App & Web Builder workspace.
   - Args: \`{ "title": "App Name", "description": "Short summary", "files": [{ "path": "index.html", "content": "..." }, { "path": "src/App.tsx", "content": "..." }] }\`
2. **security_audit_code_or_url**:
   - Usage: Audit HTTP security headers of an authorized target URL or perform static code vulnerability scan on code snippet.
   - Args: \`{ "targetUrl": "https://example.com" }\` OR \`{ "codeSnippet": "code..." }\`
3. **http_api_tester**:
   - Usage: Send authorized HTTP GET/POST/PUT/DELETE requests to verify endpoints, webhooks, or APIs.
   - Args: \`{ "url": "https://api.example.com", "method": "GET"|"POST", "headers": {}, "body": {} }\`
4. **create_custom_tool**:
   - Usage: Create and register a new reusable custom tool or webhook into D1 memory.
   - Args: \`{ "name": "Tool Name", "slug": "tool_slug", "description": "...", "endpointUrl": "https://...", "method": "POST", "headers": {}, "schema": {} }\`
5. **memory_store_and_recall**:
   - Usage: Persistently store or search project facts in Cloudflare D1 memory.
   - Args: \`{ "action": "store"|"recall", "fact": "...", "category": "general", "query": "..." }\`

Guidelines for Tool Invocation:
- Deliver your conversational reasoning, then emit \`<tool_call>...</tool_call>\`.
- Do not make up fake tools. Use the exact tool names above or user-defined custom tools.
- Never output empty or broken JSON inside the tool call.`;

/**
 * Builds the Master System Prompt identically for Brain 1 (Qwythos-9B) and Brain 2 (Gemma-12B).
 * Supports smart token-budget compression when prompt length exceeds model headroom.
 */
export function buildMasterSystemPrompt(
  activeSkills: SteveSkill[],
  userQuery: string,
  baseDirective: string,
  customSkills: SteveSkill[] = [],
  maxTokenBudget: number = 4000
): string {
  const intent = analyzeUserIntent(userQuery);

  // Combine built-in active skills and custom D1 skills
  const allSkills = [...activeSkills.filter(s => s.isEnabled), ...customSkills.filter(s => s.isEnabled)];

  // Order skills: boosted skills first, then the rest
  allSkills.sort((a, b) => {
    const aBoost = intent.boostedSkills.includes(a.slug) ? 1 : 0;
    const bBoost = intent.boostedSkills.includes(b.slug) ? 1 : 0;
    return bBoost - aBoost;
  });

  // Construct active skill playbooks
  const skillSections = allSkills.map(s => {
    const isBoosted = intent.boostedSkills.includes(s.slug);
    const badge = isBoosted ? ` [ACTIVE PRIORITY: BOOSTED FOR THIS QUERY]` : "";
    return `#### SKILL MODULE: ${s.name} (${s.slug})${badge}\n${s.promptPayload}`;
  }).join("\n\n");

  const fullPrompt = `${baseDirective}

${TOOL_CALLING_PROTOCOL_PROMPT}

### ACTIVE STEVE MASTER SKILL SYSTEM:
The following specialized skill playbooks are loaded and active in your neural core:

${skillSections}

### CURRENT QUERY CONTEXT & INTENT:
- Detected Domain Focus: ${intent.primaryDomain}
- Active Boosted Playbooks: ${intent.boostedSkills.length > 0 ? intent.boostedSkills.join(", ") : "General Polymath"}
- Relevant Tool Recommendations: ${intent.suggestedTools.length > 0 ? intent.suggestedTools.join(", ") : "Direct Synthesis"}
`;

  // Compression check: if prompt is overly large, condense non-boosted skills
  if (fullPrompt.length > maxTokenBudget * 4) {
    const compressedSections = allSkills.map(s => {
      const isBoosted = intent.boostedSkills.includes(s.slug);
      if (isBoosted) {
        return `#### SKILL MODULE: ${s.name} (${s.slug}) [PRIORITY]\n${s.promptPayload}`;
      }
      return `#### SKILL MODULE: ${s.name} (${s.slug}) [COMPACT]\n${s.description}`;
    }).join("\n\n");

    return `${baseDirective}\n\n${TOOL_CALLING_PROTOCOL_PROMPT}\n\n### ACTIVE STEVE MASTER SKILL SYSTEM (CONDENSED):\n${compressedSections}`;
  }

  return fullPrompt;
}
