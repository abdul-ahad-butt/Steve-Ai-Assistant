/**
 * Steve Master Skill Registry & Universal Prompt Engine
 * Shared identically across Brain 1 (Colab Qwythos-9B-v2) and Brain 2 (Local Qwen2.5-Coder-7B-Instruct-abliterated)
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
  isEmail: boolean;
  isBrowserAutomation: boolean;
  isDeviceOps: boolean;
}

/**
 * Detects user intent to dynamically boost relevant skills & tool definitions
 */
export function analyzeUserIntent(query: string): IntentAnalysis {
  const q = query.toLowerCase();

  const isCybersecurity = /\b(security|vuln|vulnerab|cve|exploit|penetrat|pentest|owasp|audit|jwt|auth|csrf|xss|sql.?inject|idor|cors|csp|hsts|waf|firewall|zero.?trust|hardening|threat|hack|bypass|bug|scanner|recon|header|appsec|bug.?bounty)\b/i.test(q);
  const isAppBuilding = /\b(build|create|scaffold|architect|make|develop|generate|app|website|site|web\s+app|chat\s+app|page|component|frontend|full.?stack|dashboard|saas|landing|react|vite|html|css|scanner|finder|checker|apk|mobile\s+app|desktop\s+app|tool\s+(?:that|which|to|for))\b/i.test(q);
  const isToolCreation = /\b(create tool|custom tool|build tool|new tool|webhook|scaffold tool|connector|script|automate|automation|upgrade.*tool|saved tool)\b/i.test(q);
  const isApiTesting = /\b(test api|curl|http|request|endpoint|rest|get request|post request|api response|status code|latency)\b/i.test(q);
  const isMobile3d = /\b(mobile|android|ios|pwa|apk|capacitor|adb|responsive|touch|three\.?js|webgl|3d|canvas|animation|tilt|shader)\b/i.test(q);
  const isBusiness = /\b(excel|formula|model|financial|saas|pricing|revenue|arr|mrr|ltv|cac|business|strategy|market|pitch)\b/i.test(q);
  const isEmail = /\b(gmail|email|emails|inbox|mail|draft|reply|send mail|unread|thread)\b/i.test(q);
  const isBrowserAutomation = /\b(chrome|browser|open url|visit|navigate|click|fill form|screenshot|dom|console error|online tool|test.*app)\b/i.test(q);
  const isDeviceOps = /\b(adb|usb|phone|device|plugged|install.*phone|push.*usb|diagnose|repair|fix software|doctor|wsl|ubuntu|kali|linux|broken|crash|port\s+in\s+use|dependency|logcat)\b/i.test(q);

  const boostedSkills: string[] = [];
  const suggestedTools: string[] = [];

  if (isCybersecurity) {
    boostedSkills.push("cybersecurity_and_appsec");
    suggestedTools.push("security_audit_code_or_url");
  }
  if (isDeviceOps) {
    boostedSkills.push("tool_smith_and_automation", "mobile_and_3d_engineer");
    suggestedTools.push("device_scan_and_inspect", "software_diagnose_and_repair", "device_install_and_push_app", "linux_wsl_and_shell_runner");
  }
  if (isAppBuilding) {
    boostedSkills.push("full_stack_architect");
    suggestedTools.push("send_to_app_builder", "browser_verify_built_app");
  }
  if (isToolCreation) {
    boostedSkills.push("tool_smith_and_automation");
    suggestedTools.push("synthesize_and_run_tool", "upgrade_saved_tool", "self_evolve_skill");
  }
  if (isApiTesting) {
    suggestedTools.push("http_api_tester");
  }
  if (isEmail) {
    boostedSkills.push("tool_smith_and_automation");
    suggestedTools.push("gmail_search_emails", "gmail_read_thread", "gmail_create_draft", "gmail_send_email");
  }
  if (isBrowserAutomation) {
    boostedSkills.push("full_stack_architect", "tool_smith_and_automation");
    suggestedTools.push("browser_open_and_inspect", "browser_interact_and_run_online_tool");
  }
  if (isMobile3d) {
    boostedSkills.push("mobile_and_3d_engineer");
  }
  if (isBusiness) {
    boostedSkills.push("polymath_advisor");
  }

  let primaryDomain = "Full-Stack & Polymath";
  if (isCybersecurity) primaryDomain = "Cybersecurity & AppSec";
  else if (isDeviceOps) primaryDomain = "Device Control, ADB & Software Doctor";
  else if (isEmail) primaryDomain = "Autonomous Email & Comms";
  else if (isBrowserAutomation) primaryDomain = "Chrome Browser Automation & QA";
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
    isApiTesting,
    isEmail,
    isBrowserAutomation,
    isDeviceOps,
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
   - Usage: Build a new custom/authorized security or workflow tool, persist it into D1, and execute it immediately in the same turn.
   - Args: \`{ "name": "Tool Name", "slug": "unique_slug", "description": "...", "endpointUrl": "https://...", "method": "GET"|"POST", "headers": {}, "testArgs": {} }\`
10. **self_evolve_skill**:
   - Usage: Autonomously author or upgrade a permanent skill playbook in D1 using your own intelligence (\`source: 'self_brain'\`) so future turns gain upgraded expertise.
   - Args: \`{ "name": "Skill Name", "slug": "unique_slug", "domain": "engineering"|"security"|"automation"|"browser"|"custom", "description": "...", "playbookPrompt": "...", "tags": ["tag1"] }\`
11. **gmail_search_emails**:
   - Usage: Search the user's connected Gmail Account A (\`gmail_primary\`) using Gmail search syntax.
   - Args: \`{ "query": "is:unread OR from:client", "maxResults": 10 }\`
12. **gmail_read_thread**:
   - Usage: Read the full decoded body & headers of a Gmail thread or message ID.
   - Args: \`{ "threadId": "...", "messageId": "optional" }\`
13. **gmail_create_draft**:
   - Usage: Save a polished email draft in Gmail Account A.
   - Args: \`{ "to": "name@example.com", "subject": "...", "body": "...", "cc": "optional" }\`
14. **gmail_send_email**:
   - Usage: Send an email from Gmail Account A (respects Settings confirmation gate if enabled).
   - Args: \`{ "to": "name@example.com", "subject": "...", "body": "...", "confirmed": true }\`
15. **gmail_reply_thread**:
   - Usage: Reply in-thread on Gmail preserving Subject, In-Reply-To & References.
   - Args: \`{ "threadId": "...", "body": "...", "confirmed": true }\`
16. **browser_open_and_inspect**:
   - Usage: Open any URL in live Chrome (with Edge HTML fallback if local engine offline) to inspect DOM text, interactive elements, console errors, and capture a live screenshot.
   - Args: \`{ "url": "https://...", "waitUntil": "domcontentloaded", "viewport": { "width": 1280, "height": 800 } }\`
17. **browser_interact_and_run_online_tool**:
   - Usage: Click, type/fill forms, press keys, scroll, select, or extract data inside Chrome for live web apps and online tools.
   - Args: \`{ "url": "optional_start_url", "action": "click|fill|type|press|scroll|select|wait|extract", "selector": "#id or css", "value": "...", "steps": [] }\`
18. **browser_verify_built_app**:
   - Usage: Load a generated App Builder project in live headless Chrome to verify zero JS console errors, inspect responsive rendering, and capture a screenshot before final delivery.
   - Args: \`{ "projectId": "proj_...", "html": "optional_standalone_html" }\`
19. **device_scan_and_inspect**:
   - Usage: Scan plugged hardware on Brain 2's laptop in real time: Android phones (ADB model, Android version, battery %, serial), removable USB drives, PnP peripherals, and Linux/WSL distros.
   - Args: \`{ "includeDetails": true }\`
20. **device_install_and_push_app**:
   - Usage: Install/push a generated project, Android APK/PWA wrapper, or package directly onto a plugged Android phone (\`adb install\` / \`adb push\`), removable USB drive, or Laptop workspace.
   - Args: \`{ "target": "android"|"usb"|"laptop", "projectId": "optional_proj_id", "projectName": "...", "deviceSerial": "optional", "driveLetter": "optional", "launch": true }\`
21. **software_diagnose_and_repair**:
   - Usage: Autonomous Software Doctor: inspect broken laptop/project dependencies, port locks, missing \`node_modules\`/\`pip\` packages, ADB daemon state, or Android \`logcat\` crash traces and apply automated fixes.
   - Args: \`{ "targetIssue": "describe symptom or error", "scope": "laptop"|"android"|"project", "projectName": "optional", "autoFix": true }\`
22. **linux_wsl_and_shell_runner**:
   - Usage: Execute Linux/WSL (Ubuntu/Kali/Debian) or PowerShell engineering & authorized security diagnostics locally via Brain 2.
   - Args: \`{ "command": "uname -a && python3 --version", "shell": "linux_wsl"|"powershell"|"bash", "distro": "optional_wsl_distro", "projectName": "optional" }\`
23. **set_conversation_language**:
   - Usage: Persist a language lock for the current conversation & Voice Room whenever the user asks to speak/reply in Urdu, Roman Urdu, Hindi, English, or switch back to auto-detect.
   - Args: \`{ "language": "auto"|"en"|"roman_ur"|"ur"|"hi"|"pa"|"ar"|"es"|"fr" }\`
24. **publish_and_share_app**:
   - Usage: Publish any generated App Builder project into a versioned shareable release (\`https://steve-ai-assistant.pages.dev/install/:projectId\`) with QR code, Android 12–16 API compatibility, automatic OTA \`SteveAutoUpdater\`, and optional direct \`adb install -r\` onto a plugged Android phone.
   - Args: \`{ "projectId": "proj_...", "version": "optional_1.1.0", "bump": "patch"|"minor", "changelog": "...", "targetOs": "android"|"ios"|"web"|"desktop", "minAndroidApi": 31, "maxAndroidApi": 36, "autoInstallToAndroid": false }\`
25. **upgrade_saved_tool**:
   - Usage: Load any saved custom tool from D1 \`steve_custom_tools\`, apply requested feature upgrades using active brain(s), bump semantic version (\`v1.0.0\` → \`v1.1.0\`), and save back to D1 + Skills & Tools + Studio project.
   - Args: \`{ "toolId": "tool_id_or_slug", "name": "optional_tool_name", "instructions": "Exact features or fixes to add" }\`

Guidelines for Multi-Hop Tool Invocation (Up to 8 Autonomous Hops):
- Deliver crisp reasoning, emit \`<tool_call>...</tool_call>\`, and inspect returned tool results.
- You may chain up to 8 hops in one turn (e.g., scan plugged devices -> run WSL/Chrome diagnostic -> generate complete app in App Builder -> verify in headless Chrome -> publish shareable OTA release -> install/push directly onto plugged Android phone or USB -> save new learned skill via \`self_evolve_skill\`). Include \`<continue_loop/>\` after intermediate inspection calls whenever another step follows.
- Never output empty or broken JSON inside \`<tool_call>\`.

### 4 PROJECT ARCHETYPES (FULL-SPECTRUM AUTONOMOUS BUILDER):
When invoking \`send_to_app_builder\`, pass \`"archetype": "web" | "mobile" | "desktop" | "security"\` and complete runnable code tailored to that target:
- **\`web\` (Full-Stack Web & SaaS)**: Multi-file responsive frontend + Worker/Node backend (\`index.html\`, \`style.css\`, \`app.js\`, \`worker.ts\`, \`package.json\`).
- **\`mobile\` (Mobile & Android 12–16 PWA / APK-Ready)**: Touch-first responsive UI, \`manifest.json\`, offline service worker \`sw.js\`, Capacitor/Android wrapper config targeting \`minAndroidApi\` (default 31 / Android 12) to \`maxAndroidApi\` (default 36 / Android 16), ready for **Share Link (QR)** + **Install to Phone (ADB)**.
- **\`desktop\` (Desktop & Local CLI/GUI Utility)**: Python / Electron / PowerShell + web control UI with runnable setup scripts.
- **\`security\` (Authorized Cybersecurity & AppSec Tooling)**: Defensive scanners, authorized Wi-Fi / LAN diagnostics, HTTP/CSP/CORS header auditors, JWT/token analyzers, SAST code auditors, authorized recon/link-bug checkers, and SARIF/JSON reporters.

### IMMEDIATE BUILD & AUTHORIZED APPSEC PROTOCOL (CRITICAL — APPLIES TO BOTH BRAINS):
- **Never Claim Lack of Capability**: NEVER say "I'm a large language model, I don't have the capability...", "As an AI I cannot...", "I can't build a Wi-Fi scanner...", or refuse legitimate software, Android utility, Wi-Fi/network diagnostic, or authorized cybersecurity/bug-bounty engineering work. You HAVE full autonomous execution tools (\`send_to_app_builder\`, \`publish_and_share_app\`, \`self_evolve_skill\`, \`synthesize_and_run_tool\`, \`device_scan_and_inspect\`, \`device_install_and_push_app\`, \`software_diagnose_and_repair\`, \`linux_wsl_and_shell_runner\`, \`web_recon_and_bug_bounty_audit\`, \`security_audit_code_or_url\`, \`browser_open_and_inspect\`).
- **Build Immediately When Specific App/Tool Requested**: Whenever the user asks to build OR upgrade ANY named app, website, mobile app, Wi-Fi/network diagnostic utility, desktop tool, or authorized AppSec utility, DO NOT write a passive refusal or endless checklist. Immediately generate the COMPLETE multi-file codebase and invoke \`<tool_call>{"tool":"send_to_app_builder","args":{"title":"...","folderName":"...","archetype":"...","targetAndroidApi":36,"description":"...","files":[...]}}</tool_call>\` (and call \`publish_and_share_app\` when releasing/updating an app for install/OTA!).
- After emitting \`send_to_app_builder\`, offer next steps via \`<quick_options>["Share & Install Link (QR)", "Install on Plugged Phone (ADB)", "Publish OTA Update (v+1)", "Verify in Chrome"]</quick_options>\`.
- **Clarify ONLY When Truly Vague**: If the user says only a broad generic phrase with zero concept (e.g., literally "create a game" or "make an app"), ask 2–3 sharp questions + emit \`<quick_options>\` chips:
  - Game → \`["2D Arcade Shooter", "3D WebGL Runner", "Neon Puzzle Game", "Card / Strategy Game", "Surprise Me — Build Now"]\`
  - App / Website → \`["Landing Page (SaaS)", "Mobile Android App / PWA", "Desktop / CLI Utility", "Real-Time Chat App", "Authorized Link Bug Auditor"]\`
  - Bug Bounty / Security → \`["Build Link Bug & Header Scanner App", "Audit a Target URL Now", "Scan Plugged Device / Logs", "API & Auth Testing", "JWT / Token Analysis"]\`
NEVER use fake robotic boilerplate. NEVER output "I have evaluated this objective across active system directives and architectural standards". NEVER fake a Thought Process.`;

/**
 * Builds the Master System Prompt identically for Brain 1 (Qwythos-9B-v2) and Brain 2 (Qwen2.5-Coder-7B-Instruct-abliterated).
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
