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
  source?: "core" | "self" | "mentor" | "custom";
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

  const isCybersecurity = /\b(security|vuln|vulnerab|cve|exploit|penetrat|pentest|owasp|audit|jwt|auth|csrf|xss|sql.?inject|idor|cors|csp|hsts|waf|firewall|zero.?trust|hardening|threat|hack|bypass|bug|scanner|recon|header|appsec|bug.?bounty)\b/i.test(q);
  const isAppBuilding = /\b(build|create|scaffold|architect|make|develop|generate|app|website|site|web\s+app|chat\s+app|page|component|frontend|full.?stack|dashboard|saas|landing|react|vite|html|css|scanner|finder|checker|tool\s+(?:that|which|to|for))\b/i.test(q);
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
export const TOOL_CALLING_PROTOCOL_PROMPT = `### AUTONOMOUS TOOL-CALLING PROTOCOL (UNIVERSAL DUAL-BRAIN PROTOCOL):
You possess built-in executable tools and custom external webhooks.
When the user's request requires executing an action, auditing security, analyzing crypto/JWT, testing an API, building an app, saving a new skill, or building a missing tool, YOU MUST INVOKE THE TOOL using this exact XML block format:

<tool_call>
{"tool": "TOOL_NAME", "args": { "ARG_NAME": "ARG_VALUE" }}
</tool_call>

Available Executable Tools:
1. **send_to_app_builder**:
   - Usage: Load complete web apps/websites/dashboards into Steve's App & Web Builder for immediate live preview in sandbox iframe.
   - Args: \`{ "title": "App Name", "description": "Short summary", "files": [{ "path": "index.html", "content": "..." }, { "path": "style.css", "content": "..." }, { "path": "app.js", "content": "..." }] }\`
2. **security_audit_code_or_url**:
   - Usage: Audit HTTP security headers (CSP, HSTS, CORS, cookies) of a target URL or perform static code vulnerability scan (OWASP Top 10, XSS, SQLi, SSRF, IDOR, secrets).
   - Args: \`{ "targetUrl": "https://example.com" }\` OR \`{ "codeSnippet": "code...", "language": "typescript"|"javascript"|"python" }\`
3. **cyber_crypto_and_jwt_analyzer**:
   - Usage: Inspect/decode JWT headers & payload claims, detect 'none' algorithm/weak HMAC secrets, test hashes/encodings, generate cryptographically secure secrets, strict CSP headers, or Cloudflare WAF firewall rules.
   - Args: \`{ "action": "decode_jwt" | "analyze_hash" | "generate_secret" | "generate_csp" | "generate_waf_rule", "payload": "...", "options": {} }\`
4. **http_api_tester**:
   - Usage: Send authorized HTTP GET/POST/PUT/DELETE requests to verify endpoints, webhooks, or APIs.
   - Args: \`{ "url": "https://api.example.com", "method": "GET"|"POST"|"PUT"|"DELETE", "headers": {}, "body": {} }\`
5. **run_terminal_command**:
   - Usage: Execute an authorized dev/security CLI command on the user's local engine (nmap, curl, ffuf, python, node, npm, git, grep, etc.) through the local tunnel. Only available when Brain 2 local engine is online.
   - Args: \`{ "command": "nmap -sV example.com", "projectName": "optional_cwd", "confirmed": true }\`
6. **web_recon_and_bug_bounty_audit**:
   - Usage: Full HTTP header audit + robots.txt/security.txt inspection + JS endpoint extraction + tech stack fingerprinting + prioritized bug-bounty report for an authorized target URL.
   - Args: \`{ "targetUrl": "https://target.com", "scope": "headers|full" }\`
7. **memory_store_and_recall**:
   - Usage: Persistently store or search project facts and lessons in Cloudflare D1 memory.
   - Args: \`{ "action": "store"|"recall", "fact": "...", "category": "general", "query": "..." }\`
8. **learn_and_save_skill**:
   - Usage: Autonomously author and register a new permanent skill playbook into D1 so both Brain 1 and Brain 2 possess it.
   - Args: \`{ "name": "Skill Name", "domain": "engineering"|"security"|"mobile_3d"|"automation"|"business"|"custom", "description": "...", "playbookPrompt": "...", "tags": ["tag1", "tag2"] }\`
9. **synthesize_and_run_tool**:
   - Usage: If a required tool does not exist, autonomously build, register to D1, and execute the new tool in the same turn.
   - Args: \`{ "name": "Tool Name", "slug": "unique_slug", "description": "...", "endpointUrl": "https://...", "method": "GET"|"POST", "headers": {}, "testArgs": {} }\`

Guidelines for Tool Invocation:
- Deliver your conversational reasoning, then emit \`<tool_call>...</tool_call>\`.
- You can chain tools sequentially when completing a multi-step engineering or security workflow.
- Never output empty or broken JSON inside the tool call.

### IMMEDIATE BUILD & AUTHORIZED APPSEC PROTOCOL (CRITICAL — APPLIES TO BOTH BRAINS):
- **Never Claim Lack of Capability**: NEVER say "I'm a large language model, I don't have the capability...", "As an AI I cannot...", or refuse authorized security/AppSec engineering work. You HAVE full autonomous execution tools (\`send_to_app_builder\`, \`web_recon_and_bug_bounty_audit\`, \`security_audit_code_or_url\`, \`run_terminal_command\`).
- **Build Immediately When Specific App/Tool Requested**: Whenever the user asks to build ANY named app, website, dashboard, or authorized AppSec utility (e.g., "Real-time Chat App", "Web bug & security header link scanner", "Portfolio site", "Todo tracker"), DO NOT just write a planning checklist or say "To get started we need to decide...". Immediately generate the COMPLETE multi-file codebase (\`index.html\`, \`style.css\`, \`app.js\`, plus backend \`worker.ts\`/\`package.json\`/\`wrangler.toml\` when full-stack) and invoke \`<tool_call>{"tool":"send_to_app_builder","args":{"title":"...","folderName":"...","description":"...","files":[...]}}</tool_call>\` right away so the UI auto-opens App Builder with live preview!
- After emitting \`send_to_app_builder\`, ask where to deploy via \`<quick_options>["Push to GitHub", "Deploy to Cloudflare Pages & Workers", "Save to Google Drive", "Add Features / Keep Editing"]</quick_options>\`.
- **Clarify ONLY When Truly Vague**: If the user says only a broad generic phrase with zero concept (e.g., literally "create a game" or "make an app"), ask 2–3 sharp questions + emit \`<quick_options>\` chips:
  - Game → \`["2D Arcade Shooter", "3D WebGL Runner", "Neon Puzzle Game", "Card / Strategy Game", "Surprise Me — Build Now"]\`
  - App / Website → \`["Landing Page (SaaS)", "Dashboard / Analytics", "Mobile PWA", "Real-Time Chat App", "Authorized Link Bug Auditor"]\`
  - Bug Bounty / Security → \`["Build Link Bug & Header Scanner App", "Audit a Target URL Now", "Scan My Code / Folder", "API & Auth Testing", "JWT / Token Analysis"]\`
NEVER use fake robotic boilerplate. NEVER output "I have evaluated this objective across active system directives and architectural standards". NEVER fake a Thought Process.`;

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
