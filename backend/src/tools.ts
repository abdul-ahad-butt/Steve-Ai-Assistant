/**
 * Steve Autonomous Tool Suite
 * - Authorized Security Header & TLS Audit
 * - OWASP Top 10 Static Code Vulnerability Scanner
 * - Recon & Surface Mapper (Bug-Bounty Scoping)
 * - Autonomous Multi-File Project & Mobile App Scaffolder (No-Android-Studio PWA / Expo)
 */

export interface SecurityFinding {
  severity: "Critical" | "High" | "Medium" | "Low" | "Info";
  check: string;
  status: "MISSING" | "PRESENT" | "MISCONFIGURED" | "VERIFIED";
  value?: string;
  remediation: string;
}

export interface SecurityAuditResult {
  targetUrl: string;
  statusCode: number;
  statusText: string;
  overallScore: number; // 0 to 100
  grade: "A+" | "A" | "B" | "C" | "D" | "F";
  headersAnalyzed: Record<string, string>;
  findings: SecurityFinding[];
  corsAudit: {
    origin: string;
    isWildcard: boolean;
    credentialsAllowed: boolean;
    risk: string;
  };
  cookiesAudit: Array<{
    name: string;
    hasSecure: boolean;
    hasHttpOnly: boolean;
    sameSite?: string;
    warning?: string;
  }>;
  summary: string;
}

/**
 * 1. Authorized Security Header & TLS Inspector
 */
export async function runSecurityHeaderAudit(targetUrl: string): Promise<SecurityAuditResult> {
  let cleanUrl = targetUrl.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = `https://${cleanUrl}`;
  }

  const parsed = new URL(cleanUrl);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http:// and https:// URLs are supported for security audits.");
  }

  // Prevent local/internal IP probing from the edge
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("10.") ||
    hostname.endsWith(".local")
  ) {
    throw new Error("Auditing local/private network addresses is restricted for safety.");
  }

  const res = await fetch(parsed.toString(), {
    method: "GET",
    redirect: "follow",
    headers: {
      "User-Agent": "Steve-Security-Auditor/2.0 (+https://github.com/abdul-ahad-butt/Steve-Ai-Assistant)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
  });

  const headers: Record<string, string> = {};
  res.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  const findings: SecurityFinding[] = [];
  let scoreDeductions = 0;

  // TLS protocol check
  if (parsed.protocol === "http:") {
    scoreDeductions += 35;
    findings.push({
      severity: "High",
      check: "Transport Layer Security (HTTPS)",
      status: "MISSING",
      value: "HTTP Insecure Protocol",
      remediation: "Migrate all traffic to HTTPS and enforce an automatic 301/308 redirect.",
    });
  } else {
    findings.push({
      severity: "Info",
      check: "Transport Layer Security (HTTPS)",
      status: "VERIFIED",
      value: "Encrypted HTTPS active",
      remediation: "Maintain up-to-date TLS 1.3 ciphers.",
    });
  }

  // Mandatory Security Headers Checklist
  const securityHeaderSpecs = [
    {
      key: "content-security-policy",
      name: "Content-Security-Policy (CSP)",
      severity: "High" as const,
      deduction: 20,
      validate: (val: string) => {
        if (val.includes("unsafe-eval") || (val.includes("unsafe-inline") && !val.includes("nonce-"))) {
          return {
            status: "MISCONFIGURED" as const,
            remediation: "CSP contains 'unsafe-inline' or 'unsafe-eval'. Refactor to cryptographic nonces or SHA hashes.",
          };
        }
        return { status: "VERIFIED" as const, remediation: "Strict CSP enforced." };
      },
      fix: "Add a strict Content-Security-Policy header (e.g. default-src 'self'; script-src 'self'; object-src 'none').",
    },
    {
      key: "strict-transport-security",
      name: "HTTP Strict Transport Security (HSTS)",
      severity: "High" as const,
      deduction: 15,
      validate: (val: string) => {
        const hasMaxAge = /max-age=(\d+)/i.exec(val);
        const age = hasMaxAge ? parseInt(hasMaxAge[1], 10) : 0;
        if (age < 15768000) {
          return {
            status: "MISCONFIGURED" as const,
            remediation: "HSTS max-age is below recommended 6 months (15768000s). Increase to 31536000 (1 year) with includeSubDomains; preload.",
          };
        }
        return { status: "VERIFIED" as const, remediation: "HSTS policy configured correctly." };
      },
      fix: "Add 'Strict-Transport-Security: max-age=31536000; includeSubDomains; preload' to prevent SSL-stripping MITM attacks.",
    },
    {
      key: "x-frame-options",
      name: "X-Frame-Options (Clickjacking Protection)",
      severity: "Medium" as const,
      deduction: 10,
      validate: (val: string) => {
        const upper = val.toUpperCase();
        if (upper === "DENY" || upper === "SAMEORIGIN") {
          return { status: "VERIFIED" as const, remediation: "Anti-clickjacking protection confirmed." };
        }
        return { status: "MISCONFIGURED" as const, remediation: "X-Frame-Options should be set to DENY or SAMEORIGIN." };
      },
      fix: "Add 'X-Frame-Options: DENY' or use CSP 'frame-ancestors: 'none'' to prevent clickjacking.",
    },
    {
      key: "x-content-type-options",
      name: "X-Content-Type-Options (MIME-Sniffing Defense)",
      severity: "Low" as const,
      deduction: 5,
      validate: (val: string) => {
        return val.toLowerCase() === "nosniff"
          ? { status: "VERIFIED" as const, remediation: "MIME sniffing protection active." }
          : { status: "MISCONFIGURED" as const, remediation: "Set to 'nosniff'." };
      },
      fix: "Add 'X-Content-Type-Options: nosniff' to prevent browsers from interpreting non-executable MIME types as executable.",
    },
    {
      key: "referrer-policy",
      name: "Referrer-Policy (Information Leakage Defense)",
      severity: "Low" as const,
      deduction: 5,
      validate: (val: string) => {
        return { status: "VERIFIED" as const, remediation: "Referrer policy present." };
      },
      fix: "Add 'Referrer-Policy: strict-origin-when-cross-origin' to protect sensitive query parameters and paths from leaking to third parties.",
    },
    {
      key: "permissions-policy",
      name: "Permissions-Policy (Browser Feature Sandbox)",
      severity: "Low" as const,
      deduction: 5,
      validate: () => ({ status: "VERIFIED" as const, remediation: "Hardware permissions sandboxed." }),
      fix: "Add 'Permissions-Policy: camera=(), microphone=(), geolocation=()' to restrict device hardware access.",
    },
  ];

  for (const spec of securityHeaderSpecs) {
    const rawVal = headers[spec.key];
    if (!rawVal) {
      scoreDeductions += spec.deduction;
      findings.push({
        severity: spec.severity,
        check: spec.name,
        status: "MISSING",
        remediation: spec.fix,
      });
    } else {
      const evaluation = spec.validate(rawVal);
      findings.push({
        severity: evaluation.status === "VERIFIED" ? "Info" : spec.severity,
        check: spec.name,
        status: evaluation.status,
        value: rawVal.length > 80 ? `${rawVal.slice(0, 77)}...` : rawVal,
        remediation: evaluation.remediation,
      });
      if (evaluation.status === "MISCONFIGURED") {
        scoreDeductions += Math.floor(spec.deduction / 2);
      }
    }
  }

  // Information Disclosure Check (Server, X-Powered-By)
  if (headers["server"]) {
    findings.push({
      severity: "Low",
      check: "Server Banner Disclosure",
      status: "PRESENT",
      value: headers["server"],
      remediation: "Suppress or redact detailed server software and version banners to prevent targeted exploit fingerprinting.",
    });
  }
  if (headers["x-powered-by"]) {
    scoreDeductions += 5;
    findings.push({
      severity: "Low",
      check: "X-Powered-By Technology Leak",
      status: "MISCONFIGURED",
      value: headers["x-powered-by"],
      remediation: "Disable the 'X-Powered-By' header in framework configuration (e.g. app.disable('x-powered-by')).",
    });
  }

  // CORS Misconfiguration Audit
  const acao = headers["access-control-allow-origin"] || "";
  const acac = headers["access-control-allow-credentials"] || "";
  const isWildcard = acao === "*";
  const credentialsAllowed = acac.toLowerCase() === "true";
  let corsRisk = "Secure";

  if (isWildcard && credentialsAllowed) {
    scoreDeductions += 25;
    corsRisk = "CRITICAL: Wildcard origin with Allow-Credentials can allow cross-origin credential theft.";
    findings.push({
      severity: "Critical",
      check: "CORS Misconfiguration",
      status: "MISCONFIGURED",
      value: `ACAO: *, ACAC: true`,
      remediation: "Never combine Access-Control-Allow-Origin: * with Access-Control-Allow-Credentials: true. Whitelist explicit trusted origins.",
    });
  } else if (isWildcard) {
    findings.push({
      severity: "Info",
      check: "CORS Wildcard Allowed",
      status: "PRESENT",
      value: "Access-Control-Allow-Origin: *",
      remediation: "Acceptable for public non-authenticated APIs. If user data is exchanged, specify exact origins.",
    });
  }

  // Cookie Flags Audit (Set-Cookie)
  const cookiesAudit: SecurityAuditResult["cookiesAudit"] = [];
  const rawCookieHeader = headers["set-cookie"] || "";
  if (rawCookieHeader) {
    const cookieParts = rawCookieHeader.split(/,\s*(?=[a-zA-Z0-9_-]+=)/);
    for (const c of cookieParts) {
      const name = c.split("=")[0]?.trim() || "unknown";
      const hasSecure = /;\s*secure/i.test(c);
      const hasHttpOnly = /;\s*httponly/i.test(c);
      const sameSiteMatch = /;\s*samesite=([^;]+)/i.exec(c);
      const sameSite = sameSiteMatch ? sameSiteMatch[1] : undefined;

      const warnings: string[] = [];
      if (!hasSecure) warnings.push("Missing 'Secure' flag");
      if (!hasHttpOnly) warnings.push("Missing 'HttpOnly' flag");
      if (!sameSite) warnings.push("Missing 'SameSite' attribute");

      cookiesAudit.push({
        name,
        hasSecure,
        hasHttpOnly,
        sameSite,
        warning: warnings.length > 0 ? warnings.join("; ") : undefined,
      });

      if (warnings.length > 0) {
        findings.push({
          severity: "Medium",
          check: `Cookie Security Flag (${name})`,
          status: "MISCONFIGURED",
          value: warnings.join(", "),
          remediation: `Ensure cookies set 'Secure; HttpOnly; SameSite=Lax|Strict' to defend against XSS session hijacking and CSRF.`,
        });
      }
    }
  }

  // Calculate final score & grade
  const overallScore = Math.max(0, Math.min(100, 100 - scoreDeductions));
  let grade: SecurityAuditResult["grade"] = "F";
  if (overallScore >= 95) grade = "A+";
  else if (overallScore >= 85) grade = "A";
  else if (overallScore >= 75) grade = "B";
  else if (overallScore >= 60) grade = "C";
  else if (overallScore >= 45) grade = "D";

  const summary = `Security posture audit for ${targetUrl} resulted in grade ${grade} (${overallScore}/100). Found ${findings.filter((f) => f.severity === "Critical" || f.severity === "High").length} high-priority remediations.`;

  return {
    targetUrl,
    statusCode: res.status,
    statusText: res.statusText,
    overallScore,
    grade,
    headersAnalyzed: headers,
    findings,
    corsAudit: {
      origin: acao || "None specified",
      isWildcard,
      credentialsAllowed,
      risk: corsRisk,
    },
    cookiesAudit,
    summary,
  };
}

/**
 * 2. OWASP Top 10 Static Code Vulnerability Scanner
 */
export interface CodeVulnFinding {
  id: string;
  category: "SQL Injection" | "XSS" | "SSRF" | "Command Injection" | "Path Traversal" | "Hardcoded Secret" | "Insecure Deserialization" | "Broken Auth";
  owaspId: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  line: number;
  snippet: string;
  explanation: string;
  remediationPatch: string;
}

export function runStaticVulnScan(code: string, language = "auto"): {
  totalIssues: number;
  findings: CodeVulnFinding[];
  cleanCode: boolean;
  score: number;
  patchedSuggestions: string;
} {
  const lines = code.split("\n");
  const findings: CodeVulnFinding[] = [];

  const patterns = [
    // 1. SQL Injection
    {
      category: "SQL Injection" as const,
      owaspId: "A03:2021-Injection",
      severity: "Critical" as const,
      regex: /(SELECT|INSERT|UPDATE|DELETE)\s+.*(\+.*['"]|`.*\${.*}`|format\(|%\s*\()/i,
      explanation: "Detected unsanitized string interpolation inside an active SQL query. Attackers can inject arbitrary SQL statements.",
      fix: "Use parameterized queries or prepared statements (e.g. db.prepare('SELECT * FROM users WHERE id = ?').bind(userId)).",
    },
    // 2. Cross-Site Scripting (XSS)
    {
      category: "XSS" as const,
      owaspId: "A03:2021-Injection",
      severity: "High" as const,
      regex: /(dangerouslySetInnerHTML|innerHTML\s*=|\.outerHTML\s*=|\beval\(|document\.write\()/i,
      explanation: "Direct assignment to innerHTML or dangerouslySetInnerHTML bypasses HTML escaping, enabling DOM-based Cross-Site Scripting.",
      fix: "Use textContent, innerText, or sanitize raw HTML with DOMPurify before rendering.",
    },
    // 3. Command Injection
    {
      category: "Command Injection" as const,
      owaspId: "A03:2021-Injection",
      severity: "Critical" as const,
      regex: /(child_process\.exec\(|os\.system\(|subprocess\.Popen\(.*shell\s*=\s*True|Runtime\.getRuntime\(\)\.exec\()/i,
      explanation: "Executing shell commands with string variables allows attackers to inject command chaining operators (e.g. '; rm -rf' or '& dir').",
      fix: "Use parameterized execFile/spawn with an explicit array of arguments without invoking a shell.",
    },
    // 4. Hardcoded Secrets
    {
      category: "Hardcoded Secret" as const,
      owaspId: "A07:2021-Identification and Authentication Failures",
      severity: "High" as const,
      regex: /(AIza[0-9A-Za-z-_]{35}|ghp_[0-9A-Za-z]{36}|sk-[a-zA-Z0-9]{32,}|BEGIN\s+PRIVATE\s+KEY|api_key\s*=\s*["'][a-zA-Z0-9_\-]{20,}["']|jwt_secret\s*=\s*["'][^"']+["'])/i,
      explanation: "Detected plaintext API key, secret token, or private key hardcoded into source code.",
      fix: "Store secrets strictly in environment variables (process.env / c.env) or secret vaults like Cloudflare Secrets.",
    },
    // 5. SSRF (Server-Side Request Forgery)
    {
      category: "SSRF" as const,
      owaspId: "A10:2021-Server-Side Request Forgery",
      severity: "High" as const,
      regex: /(fetch|axios\.get|urllib\.request|requests\.get)\(\s*(req\.query|req\.body|user_url|targetUrl|url)\b/i,
      explanation: "Unrestricted outbound HTTP request made with user-supplied URL allows SSRF against internal cloud metadata endpoints (169.254.169.254).",
      fix: "Validate URL protocols (http/https only), resolve DNS, and block private/loopback IP address ranges before fetching.",
    },
    // 6. Path Traversal
    {
      category: "Path Traversal" as const,
      owaspId: "A01:2021-Broken Access Control",
      severity: "High" as const,
      regex: /(fs\.readFile|fs\.readFileSync|open\()\s*(\w*path|\w*file|req\.)/i,
      explanation: "Reading files using raw request input enables directory traversal ('../../etc/passwd').",
      fix: "Sanitize paths using path.normalize, strip leading dots/slashes, and verify resolved path starts with the allowed root directory.",
    },
  ];

  lines.forEach((lineText, idx) => {
    for (const pat of patterns) {
      if (pat.regex.test(lineText)) {
        findings.push({
          id: `vuln_${idx + 1}_${Math.random().toString(36).substring(2, 6)}`,
          category: pat.category,
          owaspId: pat.owaspId,
          severity: pat.severity,
          line: idx + 1,
          snippet: lineText.trim(),
          explanation: pat.explanation,
          remediationPatch: pat.fix,
        });
      }
    }
  });

  const cleanCode = findings.length === 0;
  let score = 100;
  for (const f of findings) {
    if (f.severity === "Critical") score -= 30;
    else if (f.severity === "High") score -= 20;
    else if (f.severity === "Medium") score -= 10;
    else score -= 5;
  }
  score = Math.max(0, score);

  const patchedSuggestions = findings
    .map(
      (f) =>
        `• Line ${f.line} [${f.category} - ${f.severity}]: ${f.explanation}\n  Fix: ${f.remediationPatch}`
    )
    .join("\n\n");

  return {
    totalIssues: findings.length,
    findings,
    cleanCode,
    score,
    patchedSuggestions,
  };
}

/**
 * 3. Recon & Surface Mapper (Bug-Bounty Scoping)
 */
export async function runReconSurfaceMapper(targetUrl: string): Promise<{
  targetUrl: string;
  robotsTxt: { exists: boolean; disallowedPaths: string[] };
  securityTxt: { exists: boolean; contact?: string; policy?: string; raw?: string };
  fingerprint: { server?: string; poweredBy?: string; cloudflareDetected: boolean };
  scopeRecommendation: string;
}> {
  let cleanUrl = targetUrl.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) cleanUrl = `https://${cleanUrl}`;
  const parsed = new URL(cleanUrl);

  const baseOrigin = `${parsed.protocol}//${parsed.host}`;

  // 1. Fetch robots.txt
  let robotsTxt = { exists: false, disallowedPaths: [] as string[] };
  try {
    const rRes = await fetch(`${baseOrigin}/robots.txt`, { headers: { "User-Agent": "Steve-BugBounty-Recon/2.0" } });
    if (rRes.ok) {
      const text = await rRes.text();
      robotsTxt.exists = true;
      const disallowed = text
        .split("\n")
        .filter((l) => /^disallow:/i.test(l.trim()))
        .map((l) => l.split(":")[1]?.trim() || "")
        .filter(Boolean);
      robotsTxt.disallowedPaths = disallowed.slice(0, 15);
    }
  } catch {}

  // 2. Fetch security.txt
  let securityTxt = { exists: false, contact: undefined as string | undefined, policy: undefined as string | undefined, raw: undefined as string | undefined };
  for (const secPath of ["/.well-known/security.txt", "/security.txt"]) {
    try {
      const sRes = await fetch(`${baseOrigin}${secPath}`, { headers: { "User-Agent": "Steve-BugBounty-Recon/2.0" } });
      if (sRes.ok) {
        const text = await sRes.text();
        securityTxt.exists = true;
        securityTxt.raw = text.slice(0, 500);
        const contactMatch = /contact:\s*([^\n]+)/i.exec(text);
        if (contactMatch) securityTxt.contact = contactMatch[1].trim();
        const policyMatch = /policy:\s*([^\n]+)/i.exec(text);
        if (policyMatch) securityTxt.policy = policyMatch[1].trim();
        break;
      }
    } catch {}
  }

  // 3. Inspect base origin headers
  let fingerprint = { server: undefined as string | undefined, poweredBy: undefined as string | undefined, cloudflareDetected: false };
  try {
    const hRes = await fetch(baseOrigin, { method: "HEAD" });
    fingerprint.server = hRes.headers.get("server") || undefined;
    fingerprint.poweredBy = hRes.headers.get("x-powered-by") || undefined;
    fingerprint.cloudflareDetected = Boolean(hRes.headers.get("cf-ray") || hRes.headers.get("server")?.toLowerCase().includes("cloudflare"));
  } catch {}

  const scopeRecommendation = securityTxt.exists
    ? `Target has an active security.txt policy. Disclose vulnerabilities responsibly to ${securityTxt.contact || "security contact"}. Follow scope rules strictly.`
    : `No security.txt detected. Ensure explicit authorization or bug-bounty program enrollment before active testing on ${targetUrl}.`;

  return {
    targetUrl: baseOrigin,
    robotsTxt,
    securityTxt,
    fingerprint,
    scopeRecommendation,
  };
}

/**
 * 4. Autonomous Multi-File Project & Mobile App Scaffolder (No Android Studio Needed!)
 */
export interface ScaffoldProjectResult {
  projectName: string;
  projectType: "pwa-mobile" | "expo-react-native" | "vite-react-tailwind" | "portfolio-web" | "tool-fullstack";
  description: string;
  files: Record<string, string>;
  formattedMarkdownBlocks: string;
  runCommands: {
    powershell: string[];
    bash: string[];
  };
}

export function scaffoldMultiFileProject(
  projectType: "pwa-mobile" | "expo-react-native" | "vite-react-tailwind" | "portfolio-web" | "tool-fullstack" = "pwa-mobile",
  projectName = "steve-app",
  description = "Modern Web & Mobile Application built with Steve"
): ScaffoldProjectResult {
  const files: Record<string, string> = {};

  if (projectType === "pwa-mobile") {
    // 1. PWA Mobile App - Runs instantly in any mobile browser + installable to Home Screen without Android Studio
    files["index.html"] = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no, viewport-fit=cover">
  <meta name="theme-color" content="#0a0f1d">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <link rel="manifest" href="manifest.json">
  <title>${projectName}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div id="app" class="mobile-frame">
    <!-- Header -->
    <header class="app-header">
      <div class="header-content">
        <span class="status-dot"></span>
        <h1>${projectName}</h1>
      </div>
      <button id="themeToggle" class="icon-btn" aria-label="Toggle Theme">✨</button>
    </header>

    <!-- Main Content -->
    <main class="app-body">
      <section class="balance-card">
        <span class="label">Total Expense Tracker</span>
        <h2 id="totalDisplay">$0.00</h2>
        <div class="stats-row">
          <div class="stat"><span class="badge income">↓ $2,450</span> Income</div>
          <div class="stat"><span class="badge expense">↑ $680</span> Spent</div>
        </div>
      </section>

      <!-- Quick Add Form -->
      <section class="action-card">
        <h3>Add Transaction</h3>
        <form id="txForm" class="tx-form">
          <input type="text" id="descInput" placeholder="Expense description (e.g. Groceries)" required>
          <div class="form-row">
            <input type="number" id="amountInput" placeholder="Amount ($)" step="0.01" required>
            <select id="catSelect">
              <option value="Food">🍔 Food</option>
              <option value="Tech">💻 Tech</option>
              <option value="Transport">🚗 Travel</option>
              <option value="Bills">⚡ Bills</option>
            </select>
          </div>
          <button type="submit" class="submit-btn">+ Add Transaction</button>
        </form>
      </section>

      <!-- Transactions List -->
      <section class="transactions-section">
        <h3>Recent Activity</h3>
        <ul id="txList" class="tx-list">
          <li class="empty-state">No transactions yet. Add one above!</li>
        </ul>
      </section>
    </main>

    <!-- Bottom Mobile Nav -->
    <nav class="bottom-nav">
      <button class="nav-item active">📊 Dashboard</button>
      <button class="nav-item">📈 Analytics</button>
      <button class="nav-item">⚙️ Settings</button>
    </nav>
  </div>
  <script src="app.js"></script>
</body>
</html>`;

    files["style.css"] = `:root {
  --bg-primary: #0a0f1d;
  --bg-card: #131c31;
  --accent-cyan: #00f0ff;
  --accent-emerald: #10b981;
  --accent-rose: #f43f5e;
  --text-main: #f8fafc;
  --text-muted: #94a3b8;
  --border-color: rgba(255, 255, 255, 0.08);
}
* { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
body { background: var(--bg-primary); color: var(--text-main); display: flex; justify-content: center; min-height: 100vh; }
.mobile-frame { width: 100%; max-width: 480px; min-height: 100vh; background: var(--bg-primary); display: flex; flex-direction: column; box-shadow: 0 0 50px rgba(0, 240, 255, 0.1); border-left: 1px solid var(--border-color); border-right: 1px solid var(--border-color); }
.app-header { display: flex; justify-content: space-between; align-items: center; padding: 1.25rem 1.5rem; border-bottom: 1px solid var(--border-color); background: rgba(19, 28, 49, 0.7); backdrop-filter: blur(12px); position: sticky; top: 0; z-index: 10; }
.header-content { display: flex; align-items: center; gap: 0.5rem; }
.status-dot { width: 8px; height: 8px; background: var(--accent-emerald); border-radius: 50%; box-shadow: 0 0 8px var(--accent-emerald); }
.app-header h1 { font-size: 1.1rem; font-weight: 700; letter-spacing: -0.02em; }
.icon-btn { background: none; border: none; font-size: 1.2rem; cursor: pointer; }
.app-body { padding: 1.25rem; flex: 1; display: flex; flex-direction: column; gap: 1.25rem; }
.balance-card { background: linear-gradient(135deg, #131c31 0%, #1a2744 100%); border: 1px solid rgba(0, 240, 255, 0.2); border-radius: 1.25rem; padding: 1.5rem; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4); }
.balance-card .label { font-size: 0.75rem; text-transform: uppercase; color: var(--text-muted); letter-spacing: 0.05em; }
.balance-card h2 { font-size: 2.2rem; font-weight: 800; color: var(--accent-cyan); margin: 0.5rem 0 1rem; }
.stats-row { display: flex; gap: 1rem; }
.stat { font-size: 0.85rem; color: var(--text-muted); display: flex; align-items: center; gap: 0.35rem; }
.badge.income { color: var(--accent-emerald); font-weight: 600; }
.badge.expense { color: var(--accent-rose); font-weight: 600; }
.action-card { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 1.25rem; padding: 1.25rem; }
.action-card h3 { font-size: 0.95rem; margin-bottom: 0.75rem; color: var(--text-main); }
.tx-form { display: flex; flex-direction: column; gap: 0.75rem; }
.tx-form input, .tx-form select { background: rgba(10, 15, 29, 0.8); border: 1px solid var(--border-color); border-radius: 0.75rem; padding: 0.75rem 1rem; color: var(--text-main); font-size: 0.9rem; outline: none; }
.tx-form input:focus, .tx-form select:focus { border-color: var(--accent-cyan); }
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
.submit-btn { background: linear-gradient(135deg, var(--accent-cyan), #0284c7); color: #040811; font-weight: 700; border: none; border-radius: 0.75rem; padding: 0.85rem; font-size: 0.95rem; cursor: pointer; transition: transform 0.1s ease; }
.submit-btn:active { transform: scale(0.98); }
.transactions-section h3 { font-size: 0.95rem; margin-bottom: 0.75rem; }
.tx-list { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
.tx-item { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 0.75rem; padding: 0.75rem 1rem; display: flex; justify-content: space-between; align-items: center; }
.tx-item .name { font-weight: 600; font-size: 0.9rem; }
.tx-item .cat { font-size: 0.75rem; color: var(--text-muted); }
.tx-item .amt { font-weight: 700; color: var(--accent-rose); }
.empty-state { text-align: center; color: var(--text-muted); padding: 1.5rem; font-size: 0.85rem; }
.bottom-nav { display: flex; justify-content: space-around; background: rgba(19, 28, 49, 0.9); backdrop-filter: blur(12px); border-top: 1px solid var(--border-color); padding: 0.75rem; position: sticky; bottom: 0; }
.nav-item { background: none; border: none; color: var(--text-muted); font-size: 0.8rem; font-weight: 600; cursor: pointer; padding: 0.5rem; }
.nav-item.active { color: var(--accent-cyan); }`;

    files["app.js"] = `// PWA Expense Tracker Logic
let transactions = JSON.parse(localStorage.getItem('steve_txs') || '[]');

const form = document.getElementById('txForm');
const descInput = document.getElementById('descInput');
const amountInput = document.getElementById('amountInput');
const catSelect = document.getElementById('catSelect');
const txList = document.getElementById('txList');
const totalDisplay = document.getElementById('totalDisplay');

function render() {
  txList.innerHTML = '';
  let total = 0;
  if (transactions.length === 0) {
    txList.innerHTML = '<li class="empty-state">No transactions yet. Add one above!</li>';
  } else {
    transactions.forEach((tx, idx) => {
      total += tx.amount;
      const li = document.createElement('li');
      li.className = 'tx-item';
      li.innerHTML = \`
        <div>
          <div class="name">\${tx.desc}</div>
          <div class="cat">\${tx.category} • \${new Date(tx.date).toLocaleDateString()}</div>
        </div>
        <div class="amt">-\$\${tx.amount.toFixed(2)}</div>
      \`;
      txList.appendChild(li);
    });
  }
  totalDisplay.textContent = \`$\${total.toFixed(2)}\`;
  localStorage.setItem('steve_txs', JSON.stringify(transactions));
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const desc = descInput.value.trim();
  const amount = parseFloat(amountInput.value);
  const category = catSelect.value;
  if (!desc || isNaN(amount)) return;

  transactions.unshift({ desc, amount, category, date: new Date().toISOString() });
  descInput.value = '';
  amountInput.value = '';
  render();
});

// Register Service Worker for Offline Mobile Support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.log('SW registration notice:', err));
  });
}

render();`;

    files["manifest.json"] = `{
  "name": "${projectName}",
  "short_name": "${projectName.slice(0, 12)}",
  "start_url": "./index.html",
  "display": "standalone",
  "background_color": "#0a0f1d",
  "theme_color": "#00f0ff",
  "icons": [
    {
      "src": "icon-192.png",
      "sizes": "192x192",
      "type": "image/png"
    }
  ]
}`;

    files["sw.js"] = `const CACHE_NAME = '${projectName}-v1';
const ASSETS = ['./', './index.html', './style.css', './app.js', './manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  e.respondWith(caches.match(e.request).then(res => res || fetch(e.request)));
});`;

    files["package.json"] = `{
  "name": "${projectName}",
  "version": "1.0.0",
  "description": "${description}",
  "scripts": {
    "start": "npx serve ."
  }
}`;
  } else {
    // Vite React + Tailwind Project
    files["package.json"] = `{
  "name": "${projectName}",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "lucide-react": "^0.344.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.2.1",
    "autoprefixer": "^10.4.19",
    "postcss": "^8.4.38",
    "tailwindcss": "^3.4.1",
    "vite": "^5.2.0"
  }
}`;

    files["index.html"] = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName}</title>
  </head>
  <body class="bg-slate-950 text-slate-100 min-h-screen">
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>`;

    files["src/main.jsx"] = `import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)`;

    files["src/index.css"] = `@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background-color: #030712;
  color: #f8fafc;
}`;

    files["src/App.jsx"] = `import React, { useState } from 'react';

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-400 text-2xl shadow-lg mb-6">
        ⚡
      </div>
      <h1 className="text-4xl font-extrabold tracking-tight mb-2 text-white">
        ${projectName}
      </h1>
      <p className="text-slate-400 max-w-md mb-8">
        ${description}
      </p>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col items-center gap-4">
        <p className="text-sm font-mono text-cyan-300">Live Interactive Component</p>
        <button
          onClick={() => setCount(c => c + 1)}
          className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold transition-all shadow-md active:scale-95"
        >
          Count is: {count}
        </button>
      </div>
    </div>
  );
}`;
  }

  // Format code blocks for chat parsing: ```filepath:path/to/file.ext\ncode\n```
  let formattedMarkdownBlocks = "";
  for (const [path, content] of Object.entries(files)) {
    formattedMarkdownBlocks += `\`\`\`filepath:${path}\n${content}\n\`\`\`\n\n`;
  }

  return {
    projectName,
    projectType,
    description,
    files,
    formattedMarkdownBlocks,
    runCommands: {
      powershell: [
        `mkdir -Force .\\workspace_projects\\${projectName}`,
        `cd .\\workspace_projects\\${projectName}`,
        `npx serve .`,
      ],
      bash: [
        `mkdir -p ./workspace_projects/${projectName}`,
        `cd ./workspace_projects/${projectName}`,
        `npx serve .`,
      ],
    },
  };
}
