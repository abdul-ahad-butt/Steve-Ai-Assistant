/**
 * Steve Edge Backend - Cloudflare Worker Entry Point
 * Powered by Hono with Web Crypto Auth, Dual-Brain Engine Gateway (Mythos + Qwen2.5-Coder-7B) & Telegram Bot Integration.
 */

import { Hono } from "hono";
import { cors } from "hono/cors";
import { verifyPassword, createJwt, verifyJwt, JWTPayload } from "./auth";
import {
  askSteve,
  askSteveStream,
  autonomousMentorQnaSync,
  classifyIntent,
  STEVE_CORE_DIRECTIVE,
  parseEmotionFromReply,
  deriveSpokenReply,
  retrieveRelevantKnowledge,
  autoExtractUserMemory,
  buildSteveSystemPrompt,
  generateSteveFastReply,
  pingBrainHealth,
  KnowledgeItem,
  MemoryItemResult,
} from "./chat";
import {
  handleTelegramWebhook,
  setTelegramWebhook,
  getTelegramWebhookInfo,
  TelegramUpdate,
} from "./telegram";
import { getSearchProvider } from "./tools/search";
import { fetchWebPage } from "./tools/fetch";
import { SSRFError } from "./tools/ssrf";
import { MemoryService, SensitiveDataError } from "./tools/memory";
import { SelfImprovementService } from "./tools/self_improve";
import { checkRateLimit } from "./ratelimit";
import {
  runSecurityHeaderAudit,
  runStaticVulnScan,
  runReconSurfaceMapper,
  scaffoldMultiFileProject,
} from "./tools";
import { synthesizeNeuralAudio } from "./tts";
import { scrubSecrets, timingSafeEqualStr, validateEnvironmentSecurity, getEngineSecretHeader } from "./security";
import {
  resolveDriveWebhookUrl,
  setActiveDriveWebhookUrl,
  testDriveConnection,
  syncProjectToDrive,
  syncSkillToDrive,
  syncChatSessionToDrive,
  syncVaultItemToDrive,
  getDriveVaultQuota,
  DEFAULT_DRIVE_VAULT_URL,
  GOOGLE_APPS_SCRIPT_VAULT_TEMPLATE,
  DriveSyncResult,
} from "./drive_vault";
import {
  buildLanguageDirective,
  detectTurnLanguage,
  getLanguageDisplayLabel,
  normalizeLanguageCode,
  parseExplicitLanguageSwitch,
} from "./languageEngine";
import { BUILTIN_SKILLS, SteveSkill } from "./skillsRegistry";
import {
  executeToolCall,
  ToolExecutionResult,
  SteveCustomTool,
  extractFilesFromMarkdown,
  extractFilesFromResponse,
  ensureCustomToolsColumns,
  autoSaveCustomToolAndSkill,
  isToolArchetypePrompt,
  upgradeCustomToolById,
} from "./toolEngine";
import {
  getBrainTopology,
  orchestrateChat,
  orchestrateChatStream,
  BrainTopology,
  resolveDynamicBrainUrls,
  resolveDynamicBrainRecords,
  sanitizeBrainUrl,
  invalidateBrainUrl,
  markBrainOffline,
} from "./brainOrchestrator";
import {
  buildStandaloneBundleHtml,
  ensureAppReleasesSchema,
  getLatestAppManifest,
  publishProjectRelease,
} from "./releaseEngine";
import {
  pushProjectToGitHub,
  deployToCloudflare,
  saveProjectToGoogleDriveAndPurgeD1,
  getStoredDeploySecrets,
  getMaskedDeploySecrets,
  saveDeploySecrets,
} from "./deployEngine";
import {
  checkVaultStartupConfig,
  decryptSecret,
  decryptSecretOrLegacyPlaintext,
  encryptJsonPayload,
  encryptSecret,
  isEncryptedPayload,
  maskSecret,
} from "./cryptoVault";
import {
  assertValidGoogleSlot,
  disconnectGoogleSlot,
  ensureGoogleOAuthTable,
  exchangeGoogleCodeForTokens,
  getGoogleSlotStatus,
  saveGoogleOAuthSlot,
} from "./googleOAuth";
import {
  gmailCreateDraft,
  gmailReadThread,
  gmailReplyThread,
  gmailSearchEmails,
  gmailSendEmail,
} from "./gmailEngine";

export interface Env {
  ENVIRONMENT: string;
  ENGINE_API_URL?: string;
  ENGINE_URL?: string;
  ENGINE_SHARED_SECRET?: string;
  ENCRYPTION_MASTER_KEY?: string;
  ADMIN_USERNAME: string;
  ADMIN_PASSWORD_HASH: string;
  JWT_SECRET: string;
  STEVE_CANONICAL_VOICE_ID?: string;
  ALLOWED_ORIGINS?: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_ALLOWED_CHAT_IDS: string;
  TELEGRAM_SECRET_TOKEN: string;
  // Phase 2 Search Provider Secrets
  GOOGLE_API_KEY?: string;
  GOOGLE_CSE_ID?: string;
  BRAVE_API_KEY?: string;
  SERPER_API_KEY?: string;
  // Phase 3 D1 & KV Memory Bindings
  DB?: any;
  STEVE_DB?: any;
  KV_MEMORY?: any;
  // Cloudflare Native Workers AI Binding
  AI?: any;
  // Cloud Model Fallback API Keys
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  // Phase 5 Frontier Model Escalation
  ALLOW_FRONTIER_ESCALATION?: string | boolean;
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  API?: any;
  // Phase 7 Dual-Brain Colab Architecture
  COLAB_QWYTHOS_API_URL?: string;
  DUAL_BRAIN_MODE?: string;
  BRAIN_SYNC_KEY?: string;
  // Tier 2: 5TB Google Drive Storage Vault
  GOOGLE_DRIVE_VAULT_WEBHOOK_URL?: string;
}

export interface AppVariables {
  user: JWTPayload;
}

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function getAllowedOrigin(origin: string | undefined, env: Env): string {
  if (!origin) return "*";

  // Local development origins always allowed
  const localPatterns = [
    /^http:\/\/localhost(:\d+)?$/,
    /^http:\/\/127\.0\.0\.1(:\d+)?$/,
    /^http:\/\/\[::1\](:\d+)?$/,
  ];
  if (localPatterns.some((pattern) => pattern.test(origin))) {
    return origin;
  }

  // Check explicit ALLOWED_ORIGINS in env
  const configured = (env as any).ALLOWED_ORIGINS || "";
  if (configured) {
    const list = configured.split(",").map((s: string) => s.trim().toLowerCase());
    if (list.includes(origin.toLowerCase()) || list.includes("*")) {
      return origin;
    }
  }

  // In development mode, allow the origin for testing
  if (env.ENVIRONMENT !== "production") {
    return origin;
  }

  // In production without configured whitelist match, reject wildcard reflection
  return "null";
}

// Global CORS Middleware (Preflight & Whitelist Verification)
app.use("*", async (c, next) => {
  const origin = getAllowedOrigin(c.req.header("Origin"), c.env);

  c.header("Access-Control-Allow-Origin", origin);
  c.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  c.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, x-mentor-keys, X-Mentor-Keys, x-auth-token, X-Auth-Token, x-sync-key, X-Sync-Key, x-brain-secret, X-Telegram-Bot-Api-Secret-Token"
  );
  c.header("Access-Control-Expose-Headers", "Content-Length, X-Steve-Latency, X-RateLimit-Remaining, X-Voice-Provider, X-Voice-Id, X-Voice-Fallback");
  c.header("Access-Control-Max-Age", "86400");

  // Handle browser preflight OPTIONS immediately with HTTP 204
  if (c.req.method === "OPTIONS") {
    return c.body(null, 204);
  }

  await next();

  // Ensure CORS headers persist on response (even if errors occurred downstream)
  c.header("Access-Control-Allow-Origin", origin);
  c.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  c.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, x-mentor-keys, X-Mentor-Keys, x-auth-token, X-Auth-Token, x-sync-key, X-Sync-Key, x-brain-secret, X-Telegram-Bot-Api-Secret-Token"
  );
});

// Explicit OPTIONS wildcard route to catch any preflight requests immediately
app.options("*", (c) => {
  const origin = getAllowedOrigin(c.req.header("Origin"), c.env);
  c.header("Access-Control-Allow-Origin", origin);
  c.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  c.header(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, x-mentor-keys, X-Mentor-Keys, x-auth-token, X-Auth-Token, x-sync-key, X-Sync-Key, x-brain-secret, X-Telegram-Bot-Api-Secret-Token"
  );
  c.header("Access-Control-Max-Age", "86400");
  return c.body(null, 204);
});

// Normalize Cloudflare Dashboard D1, KV, and Engine aliases + resolve dynamic tunnel URLs
app.use("*", async (c, next) => {
  const envAny = c.env as any;
  if (!c.env.DB && envAny["STEVE_DB"]) {
    c.env.DB = envAny["STEVE_DB"];
  }
  if (!c.env.DB && envAny["Steve-D1"]) {
    c.env.DB = envAny["Steve-D1"];
  }
  if (!c.env.KV_MEMORY && envAny["Steve-KV"]) {
    c.env.KV_MEMORY = envAny["Steve-KV"];
  }

  const reqPath = new URL(c.req.url).pathname;
  const fresh = c.req.query("fresh") === "1";
  if (!reqPath.includes("/register-brain") && !reqPath.includes("/brain/register")) {
    const { colabUrl, engineUrl } = await resolveDynamicBrainUrls(c.env, fresh);
    c.env.COLAB_QWYTHOS_API_URL = colabUrl;
    c.env.ENGINE_URL = engineUrl;
    c.env.ENGINE_API_URL = engineUrl;
  }

  await next();
});

// Hardened Security Headers Middleware (Phase 8 CSP & Zero-Trust)
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
  c.header("X-XSS-Protection", "1; mode=block");
  c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  c.header(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; media-src 'self' data: blob:; connect-src 'self' https://*.trycloudflare.com https://*.pages.dev https://*.workers.dev https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com https://gmail.googleapis.com https://api.openai.com https://api.anthropic.com; frame-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com;"
  );
});

// Edge Rate Limiting Middleware (Phase 8 Sliding Window Protection)
app.use("/api/*", async (c, next) => {
  const path = c.req.path;
  // Exclude health checks, brain heartbeats/tests, tunnel config, and Telegram webhooks from rate limit blocks
  if (
    path.startsWith("/api/health") ||
    path === "/api/engine/health" ||
    path === "/api/engine/config" ||
    path === "/api/settings/brains" ||
    path === "/api/system/register-brain" ||
    path === "/api/brain/register" ||
    path === "/api/brain/live-status" ||
    path === "/api/brain/test-endpoint" ||
    path === "/api/brains/test" ||
    path === "/api/telegram/webhook"
  ) {
    await next();
    return;
  }

  const ip =
    c.req.header("cf-connecting-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "127.0.0.1";

  const rateCheck = checkRateLimit(ip, path);

  c.header("X-RateLimit-Limit", String(rateCheck.limit));
  c.header("X-RateLimit-Remaining", String(rateCheck.remaining));
  c.header("X-RateLimit-Reset", String(Math.ceil(rateCheck.resetAt / 1000)));

  if (!rateCheck.allowed) {
    c.header("Retry-After", String(rateCheck.retryAfterSeconds || 60));
    return c.json(
      {
        error: "Too Many Requests",
        message: `Rate limit exceeded for ${path}. Please retry after ${rateCheck.retryAfterSeconds}s.`,
        retry_after_seconds: rateCheck.retryAfterSeconds,
      },
      429
    );
  }

  await next();
});


// Auth Verification Middleware
async function requireAuth(c: any, next: () => Promise<void>) {
  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Missing or malformed Authorization header" }, 401);
  }

  const token = authHeader.substring(7).trim();
  const isProd = String(c.env.ENVIRONMENT || "").trim() === "production";
  const jwtSecret = String(c.env.JWT_SECRET || "").trim();

  if (!jwtSecret && isProd) {
    console.error("[SECURITY] Critical error: JWT_SECRET missing in production environment.");
    return c.json({ error: "Server authentication configuration error: Missing JWT secret" }, 500);
  }

  const effectiveSecret = jwtSecret || "steve-edge-super-secure-jwt-secret-key-32chars-minimum-needed!";
  const payload = await verifyJwt(token, effectiveSecret);

  if (!payload) {
    return c.json({ error: "Invalid or expired session token" }, 401);
  }

  c.set("user", payload);
  await next();
}

// Optional Auth Middleware: Verifies session token if present, but permits guest / same-origin calls
async function optionalAuth(c: any, next: () => Promise<void>) {
  const authHeader = c.req.header("Authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7).trim();
    const isProd = String(c.env.ENVIRONMENT || "").trim() === "production";
    const jwtSecret = String(c.env.JWT_SECRET || "").trim();
    if (!jwtSecret && isProd) {
      await next();
      return;
    }
    const effectiveSecret = jwtSecret || "steve-edge-super-secure-jwt-secret-key-32chars-minimum-needed!";
    try {
      const payload = await verifyJwt(token, effectiveSecret);
      if (payload) {
        c.set("user", payload);
      }
    } catch {}
  }
  await next();
}

// ----------------------------------------------------
// Public Routes
// ----------------------------------------------------

app.get("/api/health", optionalAuth, (c) => {
  const isAdmin = Boolean(c.get("user"));
  const engineUrl = c.env.ENGINE_URL || c.env.ENGINE_API_URL || "";
  const vaultEnc = checkVaultStartupConfig(c.env);
  return c.json({
    status: "healthy",
    service: "Steve Edge Backend (Cloudflare Workers)",
    environment: c.env.ENVIRONMENT || "development",
    engineGateway: isAdmin ? (engineUrl || "Tunnel via D1/KV") : "Tunnel via D1/KV",
    model: "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M",
    d1_connected: Boolean(c.env.DB || (c.env as any).STEVE_DB),
    kv_connected: Boolean(c.env.KV_MEMORY),
    encryption: vaultEnc,
    timestamp: new Date().toISOString(),
  });
});

// Deep Operational Health Check Probe (D1, KV, Colab, Telegram, Workers AI)
app.get("/api/health/deep", optionalAuth, async (c) => {
  const isAdmin = Boolean(c.get("user"));
  const startTime = Date.now();
  const checks: Record<string, any> = {};
  let overallHealthy = true;

  // 1. D1 Database Connection Probe
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (db) {
    const d1Start = Date.now();
    try {
      await db.prepare("SELECT 1 as alive").first();
      checks.d1 = { status: "healthy", latencyMs: Date.now() - d1Start, connected: true };
    } catch (err: any) {
      checks.d1 = { status: "unhealthy", latencyMs: Date.now() - d1Start, error: scrubSecrets(err?.message || "D1 probe error") };
      overallHealthy = false;
    }
  } else {
    checks.d1 = { status: "not_configured", connected: false };
  }

  // 2. KV Memory Namespace Probe
  if (c.env.KV_MEMORY) {
    const kvStart = Date.now();
    try {
      await c.env.KV_MEMORY.get("_health_probe");
      checks.kv = { status: "healthy", latencyMs: Date.now() - kvStart, connected: true };
    } catch (err: any) {
      checks.kv = { status: "unhealthy", latencyMs: Date.now() - kvStart, error: scrubSecrets(err?.message || "KV probe error") };
      overallHealthy = false;
    }
  } else {
    checks.kv = { status: "not_configured", connected: false };
  }

  // 3. Colab Qwythos-9B Brain Probe
  const colabUrl = (c.env.COLAB_QWYTHOS_API_URL || "").trim();
  if (colabUrl && !colabUrl.includes("127.0.0.1") && !colabUrl.includes("localhost")) {
    const colabStart = Date.now();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${colabUrl}/health`, { signal: controller.signal, headers: { "User-Agent": "Steve-Health-Probe/1.0" } });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        checks.colab = isAdmin
          ? { status: "online", latencyMs: Date.now() - colabStart, url: colabUrl, details: data }
          : { status: "online", latencyMs: Date.now() - colabStart };
      } else {
        checks.colab = { status: "degraded", latencyMs: Date.now() - colabStart, httpStatus: res.status };
      }
    } catch {
      checks.colab = { status: "offline", latencyMs: Date.now() - colabStart, note: "Circuit breaker ready" };
    }
  } else {
    checks.colab = { status: "not_configured" };
  }

  // 4. Telegram Webhook Status
  if (c.env.TELEGRAM_BOT_TOKEN) {
    checks.telegram = {
      status: "configured",
      hasAllowedChatIds: Boolean(c.env.TELEGRAM_ALLOWED_CHAT_IDS),
    };
  } else {
    checks.telegram = { status: "unconfigured" };
  }

  // 5. Workers AI Status
  checks.workersAi = {
    status: Boolean(c.env.AI) ? "available" : "unavailable",
  };

  // 6. Security Hygiene Audit
  checks.securityAudit = validateEnvironmentSecurity(c.env);

  const totalLatencyMs = Date.now() - startTime;
  return c.json({
    status: overallHealthy ? "healthy" : "degraded",
    totalLatencyMs,
    timestamp: new Date().toISOString(),
    subsystems: checks,
  });
});

app.get("/api/engine/health", optionalAuth, async (c) => {
  const isAdmin = Boolean(c.get("user"));
  const { engineUrl: resolvedEngineUrl } = await resolveDynamicBrainUrls(c.env, c.req.query("fresh") === "1");
  const engineUrl = sanitizeBrainUrl(resolvedEngineUrl, (c.env as any).ALLOW_LOOPBACK_IN_TESTS === "1");
  const hasRemoteTunnel = Boolean(engineUrl);

  if (hasRemoteTunnel) {
    const startTime = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);

    try {
      const res = await fetch(`${engineUrl}/health`, {
        method: "GET",
        headers: { "User-Agent": "Steve-Edge-Backend/5.0" },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const latencyMs = Date.now() - startTime;
      if (res.ok) {
        const data: any = await res.json().catch(() => ({}));
        return c.json({
          status: "online",
          online: true,
          connected: true,
          mode: "tunnel",
          engineUrl: isAdmin ? engineUrl : "",
          latencyMs,
          model: data?.model || "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M",
          backendMode: data?.backend_mode || "",
          driver: data?.driver || data?.backend || "",
          details: data,
        });
      }
      if (res.status === 530) {
        markBrainOffline("brain2", true, c.env, false, "Cloudflare tunnel returned HTTP 530");
      }
    } catch {
      clearTimeout(timeoutId);
    }
  }

  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({
    status: "offline",
    online: false,
    connected: false,
    mode: "offline",
    model: "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M",
    engineUrl: isAdmin ? (engineUrl || "") : "",
    latencyMs: 0,
    error: engineUrl ? "Local engine health check did not respond" : "No public Brain 2 Quick Tunnel registered",
    instructions: "Start your laptop engine (wake_gemma_brain2.py) to bring Brain 2 online.",
  }, 200);
});

async function migrateBrainEndpointsTable(db: any): Promise<void> {
  if (!db) return;
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS brain_endpoints (id TEXT PRIMARY KEY, url TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)"
  ).run().catch(() => {});
  for (const colSql of [
    "ALTER TABLE brain_endpoints ADD COLUMN model TEXT DEFAULT ''",
    "ALTER TABLE brain_endpoints ADD COLUMN git_commit TEXT DEFAULT ''",
    "ALTER TABLE brain_endpoints ADD COLUMN status TEXT DEFAULT 'online'",
    "ALTER TABLE brain_endpoints ADD COLUMN last_heartbeat INTEGER DEFAULT 0",
    "ALTER TABLE brain_endpoints ADD COLUMN source TEXT DEFAULT 'register'",
  ]) {
    await db.prepare(colSql).run().catch(() => {});
  }
}

async function persistBrainRegistration(
  env: any,
  params: {
    brainKey: "brain1" | "brain2";
    url: string;
    model: string;
    gitCommit?: string;
    statusText?: string;
    source: string;
    nowMs: number;
  }
): Promise<void> {
  const { brainKey, url, model, gitCommit = "", statusText = "online", source, nowMs } = params;
  const endpointId = brainKey === "brain1" ? "brain1_qwythos" : "brain2_gemma";
  const cfgKey = brainKey === "brain1" ? "STEVE_COLAB_URL" : "STEVE_TUNNEL_URL";
  const recKey = brainKey === "brain1" ? "STEVE_BRAIN1_RECORD" : "STEVE_BRAIN2_RECORD";

  if (brainKey === "brain1") {
    env.COLAB_QWYTHOS_API_URL = url;
  } else {
    env.ENGINE_URL = url;
    env.ENGINE_API_URL = url;
  }

  const recordJson = JSON.stringify({
    url,
    model,
    gitCommit,
    status: statusText,
    lastHeartbeat: nowMs,
    source,
  });

  if (env.KV_MEMORY) {
    await Promise.allSettled([
      env.KV_MEMORY.put(cfgKey, url),
      env.KV_MEMORY.put(recKey, recordJson),
    ]);
  }

  const db = env.DB || env.STEVE_DB;
  if (db) {
    await ensureDatabaseSchema(db).catch(() => {});
    const upsertEndpoint = () =>
      db.prepare(
        "INSERT OR REPLACE INTO brain_endpoints (id, url, model, git_commit, status, last_heartbeat, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
      ).bind(endpointId, url, model, gitCommit, statusText, nowMs, source).run();

    try {
      await upsertEndpoint();
    } catch {
      await migrateBrainEndpointsTable(db);
      await upsertEndpoint().catch(() => {});
    }

    await db.prepare(
      "INSERT OR REPLACE INTO system_config (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)"
    ).bind(cfgKey, url).run().catch(() => {});
  }

  invalidateBrainUrl(brainKey);
}

// Dynamic Engine Tunnel URL Configuration (Get current / Update active tunnel)
const handleGetBrainConfig = async (c: any) => {
  const isAdmin = Boolean(c.get("user"));
  const records = await resolveDynamicBrainRecords(c.env, true);
  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({
    tunnelUrl: isAdmin ? records.brain2.url : "",
    engineUrl: isAdmin ? records.brain2.url : "",
    isCustomTunnel: Boolean(records.brain2.url && !records.brain2.url.includes("127.0.0.1")),
    colabApiUrl: isAdmin ? records.brain1.url : "",
    brain1Meta: isAdmin ? records.brain1 : { ...records.brain1, url: "" },
    brain2Meta: isAdmin ? records.brain2 : { ...records.brain2, url: "" },
    dualBrainMode: c.env.DUAL_BRAIN_MODE || "consensus",
  });
};

const handlePostBrainConfig = async (c: any) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const allowLoopback = (c.env as any).ALLOW_LOOPBACK_IN_TESTS === "1";
    const testResults: Record<string, any> = {};
    const nowMs = Date.now();

    const saveBrainConfig = async (brainKey: "brain1" | "brain2", rawInput: string) => {
      const cleanUrl = sanitizeBrainUrl(rawInput, allowLoopback);
      if (!cleanUrl) return null;
      const modelName = brainKey === "brain1" ? "empero-ai/Qwythos-9B-v2" : "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M";
      await persistBrainRegistration(c.env, {
        brainKey,
        url: cleanUrl,
        model: modelName,
        source: "manual-settings",
        nowMs,
      });
      return pingBrainHealth(cleanUrl, 6000);
    };

    const rawColab = body.colabApiUrl !== undefined ? body.colabApiUrl : body.brain1Url;
    if (rawColab !== undefined && String(rawColab).trim()) {
      const probe1 = await saveBrainConfig("brain1", String(rawColab).trim());
      if (!probe1) return c.json({ error: "Invalid public Colab URL format (loopback disallowed in Edge Worker)" }, 400);
      testResults.brain1 = probe1;
    }

    const rawEngine = body.tunnelUrl !== undefined ? body.tunnelUrl : (body.engineUrl ?? body.brain2Url);
    if (rawEngine !== undefined && String(rawEngine).trim()) {
      const probe2 = await saveBrainConfig("brain2", String(rawEngine).trim());
      if (!probe2) return c.json({ error: "Invalid public Brain 2 Tunnel URL format (loopback disallowed in Edge Worker)" }, 400);
      testResults.brain2 = probe2;
    }

    const topology = await getBrainTopology(c.env, true);
    const currentUrls = await resolveDynamicBrainUrls(c.env, true);
    c.header("Cache-Control", "no-store, max-age=0");

    return c.json({
      success: true,
      message: "Brain endpoints saved to KV + D1 with instant global activation",
      colabApiUrl: currentUrls.colabUrl,
      engineUrl: currentUrls.engineUrl,
      tunnelUrl: currentUrls.engineUrl,
      topology,
      health: testResults,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to update brain endpoint configuration", details: errorMsg }, 500);
  }
};

app.get("/api/engine/config", optionalAuth, handleGetBrainConfig);
app.post("/api/engine/config", requireAuth, handlePostBrainConfig);
app.get("/api/settings/brains", optionalAuth, handleGetBrainConfig);
app.post("/api/settings/brains", requireAuth, handlePostBrainConfig);

// POST /api/brain/register & /api/system/register-brain - Zero-Touch Auto-Registration Webhook for Colab & Local Engine
const handleBrainRegister = async (c: any) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    let brain = String(body.brain || body.brainId || body.id || "").trim().toLowerCase();
    if (brain === "brain1" || brain === "brain1_qwythos" || brain.includes("qwythos") || brain.includes("mythos")) {
      brain = "brain1_qwythos";
    } else if (brain === "brain2" || brain === "brain2_gemma" || brain.includes("gemma") || brain.includes("local")) {
      brain = "brain2_gemma";
    }

    const rawUrl = String(body.url || "").trim();
    const syncKey = String(
      body.syncKey || body.secret || c.req.header("x-sync-key") || c.req.header("x-brain-secret") || ""
    ).trim();

    const authUser = c.get("user");
    const expectedSyncKey = String(c.env.BRAIN_SYNC_KEY || "").trim();
    const hasValidSyncKey =
      Boolean(syncKey) &&
      Boolean(expectedSyncKey) &&
      timingSafeEqualStr(syncKey, expectedSyncKey);
    if (!authUser && !hasValidSyncKey) {
      return c.json({ error: "Unauthorized: Valid admin JWT or matching BRAIN_SYNC_KEY is required" }, 401);
    }

    if (!brain || (brain !== "brain1_qwythos" && brain !== "brain2_gemma")) {
      return c.json({ error: "Invalid brain identifier. Must be 'brain1'/'brain1_qwythos' or 'brain2'/'brain2_gemma'" }, 400);
    }

    const allowLoopback = (c.env as any).ALLOW_LOOPBACK_IN_TESTS === "1";
    const cleanUrl = sanitizeBrainUrl(rawUrl, allowLoopback);
    if (!cleanUrl) {
      return c.json({ error: "Valid external https:// URL is required" }, 400);
    }

    const brainKey: "brain1" | "brain2" = brain === "brain1_qwythos" ? "brain1" : "brain2";
    const defaultModel = brainKey === "brain1" ? "empero-ai/Qwythos-9B-v2" : "hf.co/criscar22/Qwen2.5-Coder-7B-Instruct-abliterated:Q4_K_M";
    const modelName = String(body.model || defaultModel).trim() || defaultModel;
    const gitCommit = String(body.git_commit || body.gitCommit || "").trim();
    const statusText = String(body.status || "online").trim() || "online";
    const nowMs = Date.now();

    const [probe] = await Promise.all([
      pingBrainHealth(cleanUrl, 6000),
      persistBrainRegistration(c.env, {
        brainKey,
        url: cleanUrl,
        model: modelName,
        gitCommit,
        statusText,
        source: "auto-register",
        nowMs,
      }),
    ]);

    c.header("Cache-Control", "no-store, max-age=0");
    return c.json({
      ok: true,
      success: true,
      brain,
      brainId: brain,
      url: cleanUrl,
      model: modelName,
      gitCommit,
      status: statusText,
      lastHeartbeat: nowMs,
      verified: probe.online,
      latencyMs: probe.latencyMs,
      probeError: probe.error,
      message: `${brain === "brain1_qwythos" ? "Brain 1 (" + modelName + ")" : "Brain 2 (" + modelName + ")"} registered & synced globally`,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error("[BRAIN-REGISTER] Error:", errorMsg);
    return c.json({ error: "Failed to register brain endpoint", details: errorMsg }, 500);
  }
};

app.post("/api/brain/register", optionalAuth, handleBrainRegister);
app.post("/api/system/register-brain", optionalAuth, handleBrainRegister);

// POST /api/brain/test-endpoint & /api/brains/test - Test any brain endpoint live from edge server
const handleTestBrainEndpoint = async (c: any) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const rawUrl = String(body.url || "").trim();
    if (!rawUrl) {
      return c.json({ error: "URL is required" }, 400);
    }
    const cleanUrl = sanitizeBrainUrl(rawUrl, (c.env as any).ALLOW_LOOPBACK_IN_TESTS === "1");
    if (!cleanUrl) {
      return c.json({
        success: true,
        url: rawUrl,
        online: false,
        latencyMs: 0,
        error: "Loopback 127.0.0.1/localhost cannot be reached from Cloudflare Edge — use a trycloudflare.com URL.",
      });
    }

    const probe = await pingBrainHealth(cleanUrl, 4000);
    return c.json({
      success: true,
      url: cleanUrl,
      online: probe.online,
      latencyMs: probe.latencyMs,
      error: probe.error,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Test failed", details: errorMsg }, 500);
  }
};

app.post("/api/brain/test-endpoint", requireAuth, handleTestBrainEndpoint);
app.post("/api/brains/test", requireAuth, handleTestBrainEndpoint);

// ═════════════════════════════════════════════════════════════════════════════
// CENTRAL D1 DATABASE SCHEMA INITIALIZER (TIER 1 PERSISTENT STORAGE)
// ═════════════════════════════════════════════════════════════════════════════
let isSchemaInitialized = false;

export async function ensureDatabaseSchema(db: any) {
  if (!db || isSchemaInitialized) return;
  try {
    await db.batch([
      db.prepare(`
        CREATE TABLE IF NOT EXISTS chat_sessions (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          active_project_id TEXT DEFAULT '',
          preferred_language TEXT DEFAULT 'auto',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          thought_process TEXT DEFAULT '',
          brain_used TEXT DEFAULT '',
          latency_ms INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS saved_projects (
          id TEXT PRIMARY KEY,
          session_id TEXT DEFAULT '',
          name TEXT NOT NULL,
          slug TEXT NOT NULL,
          framework TEXT DEFAULT 'vanilla-pwa',
          files_json TEXT NOT NULL,
          drive_file_id TEXT DEFAULT '',
          drive_sync_status TEXT DEFAULT 'pending',
          deploy_status TEXT DEFAULT 'draft',
          deploy_url TEXT DEFAULT '',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `),
      db.prepare(`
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
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS brain_endpoints (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS system_config (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS steve_skills (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          slug TEXT UNIQUE NOT NULL,
          category TEXT DEFAULT 'engineering',
          description TEXT NOT NULL,
          prompt_payload TEXT NOT NULL,
          is_enabled INTEGER DEFAULT 1,
          is_builtin INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `),
      db.prepare(`
        CREATE TABLE IF NOT EXISTS steve_custom_tools (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          slug TEXT UNIQUE NOT NULL,
          description TEXT NOT NULL,
          endpointUrl TEXT NOT NULL,
          method TEXT DEFAULT 'POST',
          headersJson TEXT DEFAULT '{}',
          schemaJson TEXT DEFAULT '{}',
          isEnabled INTEGER DEFAULT 1,
          createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `),
    ]);

    // Hard-bind and seed default 5TB Google Drive Vault Webhook URL if missing
    await db.prepare(`
      INSERT OR IGNORE INTO system_config (key, value, updated_at)
      VALUES ('GOOGLE_DRIVE_VAULT_WEBHOOK_URL', ?, CURRENT_TIMESTAMP)
    `).bind(DEFAULT_DRIVE_VAULT_URL).run().catch(() => {});

    // Migration columns for autonomous skills, tool execution history, brain telemetry, OTA releases & encrypted vault
    await db.prepare("ALTER TABLE steve_skills ADD COLUMN source TEXT DEFAULT 'custom'").run().catch(() => {});
    await db.prepare("ALTER TABLE chat_sessions ADD COLUMN preferred_language TEXT DEFAULT 'auto'").run().catch(() => {});
    await db.prepare("ALTER TABLE chat_messages ADD COLUMN tool_executions_json TEXT DEFAULT '[]'").run().catch(() => {});
    await db.prepare("ALTER TABLE notes ADD COLUMN is_encrypted INTEGER DEFAULT 0").run().catch(() => {});
    await db.prepare("ALTER TABLE brain_endpoints ADD COLUMN model TEXT DEFAULT ''").run().catch(() => {});
    await db.prepare("ALTER TABLE brain_endpoints ADD COLUMN git_commit TEXT DEFAULT ''").run().catch(() => {});
    await db.prepare("ALTER TABLE brain_endpoints ADD COLUMN status TEXT DEFAULT 'online'").run().catch(() => {});
    await db.prepare("ALTER TABLE brain_endpoints ADD COLUMN last_heartbeat INTEGER DEFAULT 0").run().catch(() => {});
    await db.prepare("ALTER TABLE brain_endpoints ADD COLUMN source TEXT DEFAULT 'register'").run().catch(() => {});
    await ensureCustomToolsColumns(db).catch(() => {});
    await ensureAppReleasesSchema(db).catch(() => {});
    await ensureGoogleOAuthTable(db).catch(() => {});

    isSchemaInitialized = true;
  } catch (err: any) {
    console.warn("[D1-SCHEMA] Schema initialization note:", err.message);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. PERSISTENT CHAT SESSIONS & INSTANT EDGE RESTORE (TIER 1: CLOUDFLARE D1)
// ═════════════════════════════════════════════════════════════════════════════

// GET /api/sessions - List all saved chat sessions with counts & active project
app.get("/api/sessions", optionalAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ sessions: [] });
  await ensureDatabaseSchema(db);

  try {
    const res: any = await db.prepare(`
      SELECT s.id, s.title, s.active_project_id, s.created_at, s.updated_at,
             COUNT(m.id) as message_count,
             (SELECT content FROM chat_messages WHERE session_id = s.id ORDER BY created_at DESC, rowid DESC LIMIT 1) as last_message
      FROM chat_sessions s
      LEFT JOIN chat_messages m ON s.id = m.session_id
      GROUP BY s.id
      ORDER BY s.updated_at DESC
      LIMIT 100
    `).all();

    return c.json({ sessions: res?.results || [] });
  } catch (err: any) {
    return c.json({ error: "Failed to list sessions", details: err.message }, 500);
  }
});

// GET /api/sessions/:id - Load full session history + linked project snapshot
app.get("/api/sessions/:id", optionalAuth, async (c) => {
  const sessionId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const session: any = await db.prepare("SELECT * FROM chat_sessions WHERE id = ? LIMIT 1").bind(sessionId).first();
    if (!session) return c.json({ error: "Session not found" }, 404);

    const msgs: any = await db.prepare("SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC").bind(sessionId).all();

    let project: any = null;
    if (session.active_project_id) {
      project = await db.prepare("SELECT * FROM saved_projects WHERE id = ? LIMIT 1").bind(session.active_project_id).first();
      if (project && project.files_json) {
        try { project.files = JSON.parse(project.files_json); } catch {}
      }
    }

    const parsedMessages = (msgs?.results || []).map((m: any) => {
      let toolExecutions: any[] = [];
      if (m.tool_executions_json) {
        try { toolExecutions = JSON.parse(m.tool_executions_json); } catch {}
      }
      return {
        ...m,
        toolExecutions,
      };
    });

    return c.json({
      session,
      messages: parsedMessages,
      activeProject: project,
    });
  } catch (err: any) {
    return c.json({ error: "Failed to load session", details: err.message }, 500);
  }
});

// GET /api/history - Direct alias for /api/sessions (Real-Time History Sync)
app.get("/api/history", optionalAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ sessions: [] });
  await ensureDatabaseSchema(db);

  try {
    const res: any = await db.prepare(`
      SELECT s.id, s.title, s.active_project_id, s.created_at, s.updated_at,
             COUNT(m.id) as message_count,
             (SELECT content FROM chat_messages WHERE session_id = s.id ORDER BY created_at DESC, rowid DESC LIMIT 1) as last_message
      FROM chat_sessions s
      LEFT JOIN chat_messages m ON s.id = m.session_id
      GROUP BY s.id
      ORDER BY s.updated_at DESC
      LIMIT 100
    `).all();

    return c.json({ sessions: res?.results || [] });
  } catch (err: any) {
    return c.json({ error: "Failed to list sessions", details: err.message }, 500);
  }
});

// GET /api/history/:id - Direct alias for /api/sessions/:id
app.get("/api/history/:id", optionalAuth, async (c) => {
  const sessionId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const session: any = await db.prepare("SELECT * FROM chat_sessions WHERE id = ? LIMIT 1").bind(sessionId).first();
    if (!session) return c.json({ error: "Session not found" }, 404);

    const msgs: any = await db.prepare("SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC").bind(sessionId).all();

    let project: any = null;
    if (session.active_project_id) {
      project = await db.prepare("SELECT * FROM saved_projects WHERE id = ? LIMIT 1").bind(session.active_project_id).first();
      if (project && project.files_json) {
        try { project.files = JSON.parse(project.files_json); } catch {}
      }
    }

    const parsedMessages = (msgs?.results || []).map((m: any) => {
      let toolExecutions: any[] = [];
      if (m.tool_executions_json) {
        try { toolExecutions = JSON.parse(m.tool_executions_json); } catch {}
      }
      return {
        ...m,
        toolExecutions,
      };
    });

    return c.json({
      session,
      messages: parsedMessages,
      activeProject: project,
    });
  } catch (err: any) {
    return c.json({ error: "Failed to load session", details: err.message }, 500);
  }
});

// DELETE /api/history/:id - Direct alias for deleting session
app.delete("/api/history/:id", requireAuth, async (c) => {
  const sessionId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (db) {
    try {
      await db.prepare("DELETE FROM chat_messages WHERE session_id = ?").bind(sessionId).run();
      await db.prepare("DELETE FROM chat_sessions WHERE id = ?").bind(sessionId).run();
    } catch {}
  }
  return c.json({ success: true, id: sessionId });
});

// POST /api/sessions - Create or update a session
app.post("/api/sessions", optionalAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const id = String(body.id || `session_${Date.now()}`).trim();
    const title = String(body.title || "New Chat Session").trim();
    const activeProjectId = String(body.activeProjectId || body.active_project_id || "").trim();

    await db.prepare(`
      INSERT OR REPLACE INTO chat_sessions (id, title, active_project_id, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    `).bind(id, title, activeProjectId).run();

    return c.json({ success: true, session: { id, title, activeProjectId } });
  } catch (err: any) {
    return c.json({ error: "Failed to save session", details: err.message }, 500);
  }
});

// PATCH /api/sessions/:id/language - Lock or reset persistent session language preference
app.patch("/api/sessions/:id/language", requireAuth, async (c) => {
  const sessionId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const normalized = normalizeLanguageCode(body.preferred_language || body.language || "auto");
    await db.prepare("INSERT OR IGNORE INTO chat_sessions (id, title, preferred_language, updated_at) VALUES (?, 'Active Chat', ?, CURRENT_TIMESTAMP)")
      .bind(sessionId, normalized).run();
    await db.prepare("UPDATE chat_sessions SET preferred_language = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .bind(normalized, sessionId).run();
    return c.json({
      success: true,
      sessionId,
      preferred_language: normalized,
      label: getLanguageDisplayLabel(normalized),
    });
  } catch (err: any) {
    return c.json({ error: "Failed to update session language", details: err.message }, 500);
  }
});

// DELETE /api/sessions/:id - Delete session and associated messages
app.delete("/api/sessions/:id", requireAuth, async (c) => {
  const sessionId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (db) {
    try {
      await db.prepare("DELETE FROM chat_messages WHERE session_id = ?").bind(sessionId).run();
      await db.prepare("DELETE FROM chat_sessions WHERE id = ?").bind(sessionId).run();
    } catch {}
  }
  return c.json({ success: true, id: sessionId });
});

// POST /api/sessions/:id/messages - Save message directly
app.post("/api/sessions/:id/messages", optionalAuth, async (c) => {
  const sessionId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const id = String(body.id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    const role = String(body.role || "user");
    const content = String(body.content || "");
    const thoughtProcess = String(body.thoughtProcess || body.thought_process || "");
    const brainUsed = String(body.brainUsed || body.brain_used || "");
    const latencyMs = Number(body.latencyMs || body.latency_ms || 0);

    // Ensure session exists and upgrade generic title from first user prompt
    const autoTitle = content.replace(/\s+/g, " ").trim().slice(0, 52) || "Active Chat";
    await db.prepare("INSERT OR IGNORE INTO chat_sessions (id, title, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)").bind(sessionId, autoTitle).run();
    if (role === "user" && content.trim()) {
      await db.prepare(`
        UPDATE chat_sessions SET title = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND (title = 'New Conversation' OR title = 'New Chat Session' OR title = 'Active Chat' OR title = '')
      `).bind(autoTitle, sessionId).run().catch(() => {});
    }

    await db.prepare(`
      INSERT INTO chat_messages (id, session_id, role, content, thought_process, brain_used, latency_ms, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).bind(id, sessionId, role, content, thoughtProcess, brainUsed, latencyMs).run();

    await db.prepare("UPDATE chat_sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(sessionId).run();

    return c.json({ success: true, id });
  } catch (err: any) {
    return c.json({ error: "Failed to persist message", details: err.message }, 500);
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. SAVED MULTI-FILE PROJECTS (EDGE D1 + 5TB GOOGLE DRIVE VAULT MIRROR)
// ═════════════════════════════════════════════════════════════════════════════

// GET /api/projects - List saved projects with parsed file maps from Cloudflare D1
app.get("/api/projects", optionalAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ projects: [] });
  await ensureDatabaseSchema(db);

  try {
    const res: any = await db.prepare(`
      SELECT id, session_id, name, slug, framework, files_json, drive_file_id, drive_sync_status, deploy_status, deploy_url, created_at, updated_at
      FROM saved_projects
      ORDER BY updated_at DESC
      LIMIT 100
    `).all();

    const projects = (res?.results || []).map((p: any) => {
      let files: Record<string, string> = {};
      if (p.files_json) {
        try { files = JSON.parse(p.files_json); } catch {}
      }
      return {
        ...p,
        files,
      };
    });

    return c.json({ projects });
  } catch (err: any) {
    return c.json({ error: "Failed to list projects", details: err.message }, 500);
  }
});

// GET /api/projects/:id - Load single project with files
app.get("/api/projects/:id", optionalAuth, async (c) => {
  const projectId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const proj: any = await db.prepare("SELECT * FROM saved_projects WHERE id = ? OR slug = ? LIMIT 1").bind(projectId, projectId).first();
    if (!proj) return c.json({ error: "Project not found" }, 404);

    let files: Record<string, string> = {};
    if (proj.files_json) {
      try { files = JSON.parse(proj.files_json); } catch {}
    }

    return c.json({
      project: {
        ...proj,
        files,
      },
    });
  } catch (err: any) {
    return c.json({ error: "Failed to load project", details: err.message }, 500);
  }
});

// POST /api/projects - Save/update project in Cloudflare D1 (D1 Default — Drive offload happens explicitly via Save to Drive)
app.post("/api/projects", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const name = String(body.name || "steve-app").trim();
    const slug = String(body.slug || name.toLowerCase().replace(/[^a-z0-9_-]/g, "-")).slice(0, 50) || "steve-app";
    const id = String(body.id || `proj_${slug}_${Date.now()}`);
    const sessionId = String(body.sessionId || body.session_id || "").trim();
    const framework = String(body.framework || "pwa").trim();
    const files = body.files && typeof body.files === "object" ? body.files : {};
    const filesJson = JSON.stringify(files);
    const deployStatus = String(body.deployStatus || body.deploy_status || "ready");
    const deployUrl = String(body.deployUrl || body.deploy_url || "");

    await db.prepare(`
      INSERT OR REPLACE INTO saved_projects (id, session_id, name, slug, framework, files_json, deploy_status, deploy_url, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).bind(id, sessionId, name, slug, framework, filesJson, deployStatus, deployUrl).run();

    if (sessionId) {
      await db.prepare("UPDATE chat_sessions SET active_project_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(id, sessionId).run().catch(() => {});
    }

    return c.json({
      success: true,
      project: { id, sessionId, name, slug, framework, files, deployStatus, deployUrl },
    });
  } catch (err: any) {
    return c.json({ error: "Failed to save project", details: err.message }, 500);
  }
});

// PUT /api/projects/:id - Rename folder, update files, or update deployment metadata in D1
app.put("/api/projects/:id", requireAuth, async (c) => {
  const projectId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const existing: any = await db.prepare("SELECT * FROM saved_projects WHERE id = ? OR slug = ? LIMIT 1").bind(projectId, projectId).first();
    if (!existing) return c.json({ error: "Project not found" }, 404);

    const body = await c.req.json().catch(() => ({}));
    const newName = body.name !== undefined ? String(body.name).trim() : existing.name;
    const newSlug = newName.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || existing.slug;
    const filesJson = body.files && typeof body.files === "object" ? JSON.stringify(body.files) : existing.files_json;
    const deployStatus = body.deployStatus || body.deploy_status || existing.deploy_status;
    const deployUrl = body.deployUrl || body.deploy_url || existing.deploy_url;

    await db.prepare(`
      UPDATE saved_projects
      SET name = ?, slug = ?, files_json = ?, deploy_status = ?, deploy_url = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(newName, newSlug, filesJson, deployStatus, deployUrl, existing.id).run();

    let filesObj = {};
    try { filesObj = JSON.parse(filesJson); } catch {}

    return c.json({
      success: true,
      project: {
        id: existing.id,
        name: newName,
        slug: newSlug,
        framework: existing.framework,
        files: filesObj,
        deployStatus,
        deployUrl,
      },
    });
  } catch (err: any) {
    return c.json({ error: "Failed to update project", details: err.message }, 500);
  }
});

// POST /api/projects/:id/save-to-drive - Upload project to Google Drive & automatically purge from Cloudflare D1 upon confirmation
app.post("/api/projects/:id/save-to-drive", requireAuth, async (c) => {
  const projectId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    let projName = String(body.name || "").trim();
    let framework = String(body.framework || "pwa").trim();
    let files: Record<string, string> = body.files && typeof body.files === "object" ? body.files : {};

    const existing: any = await db.prepare("SELECT * FROM saved_projects WHERE id = ? OR slug = ? LIMIT 1").bind(projectId, projectId).first();
    if (existing) {
      if (!projName) projName = existing.name;
      if (!framework) framework = existing.framework;
      if (Object.keys(files).length === 0 && existing.files_json) {
        try { files = JSON.parse(existing.files_json); } catch {}
      }
    }

    if (Object.keys(files).length === 0) {
      return c.json({ success: false, error: "No project files to upload to Google Drive" }, 400);
    }

    const result = await saveProjectToGoogleDriveAndPurgeD1({
      projectId: existing?.id || projectId,
      projectName: projName || "steve-project",
      framework,
      files,
      driveAccessToken: body.driveAccessToken,
      db,
      env: c.env,
    });

    if (result.success && result.purgedFromD1) {
      await db.prepare("UPDATE chat_sessions SET active_project_id = '' WHERE active_project_id = ?").bind(existing?.id || projectId).run().catch(() => {});
    }

    return c.json(result, result.success ? 200 : 400);
  } catch (err: any) {
    return c.json({ success: false, purgedFromD1: false, error: err?.message || String(err) }, 500);
  }
});

// DELETE /api/projects/:id - Purge project completely from Cloudflare D1 (and unlink chat sessions)
app.delete("/api/projects/:id", requireAuth, async (c) => {
  const projectId = c.req.param("id");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (db) {
    try {
      await db.prepare("DELETE FROM saved_projects WHERE id = ? OR slug = ?").bind(projectId, projectId).run();
      await db.prepare("UPDATE chat_sessions SET active_project_id = '' WHERE active_project_id = ?").bind(projectId).run();
    } catch {}
  }
  return c.json({ success: true, purgedFromD1: true, id: projectId });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. MASTER SKILLS REGISTRY & D1 PERSISTENCE
// ═════════════════════════════════════════════════════════════════════════════

app.get("/api/skills", optionalAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);

  let customSkills: any[] = [];
  if (db) {
    try {
      const res: any = await db.prepare("SELECT * FROM steve_skills ORDER BY created_at DESC").all();
      customSkills = (res?.results || []).map((r: any) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        category: r.category,
        description: r.description,
        promptPayload: r.prompt_payload,
        isEnabled: Boolean(r.is_enabled),
        isBuiltin: Boolean(r.is_builtin),
        source: r.source || "custom",
        tags: [r.category, r.source === "mentor" ? "Mentor-Upgraded" : r.source === "self" ? "Self-Learned" : "Custom"],
      }));
    } catch {}
  }

  // Combine builtin skills with custom skills
  const allSkills = [
    ...BUILTIN_SKILLS.map(s => ({ ...s, source: "core" as const })),
    ...customSkills,
  ];

  return c.json({ skills: allSkills });
});

app.post("/api/skills", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const name = String(body.name || "Custom Skill").trim();
    const slug = String(body.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "_")).trim();
    const category = String(body.category || "engineering").trim();
    const description = String(body.description || "").trim();
    const promptPayload = String(body.promptPayload || body.prompt_payload || body.rulesMd || "").trim();
    const id = String(body.id || `skill_${slug}_${Date.now()}`);

    await db.prepare(`
      INSERT INTO steve_skills (id, name, slug, category, description, prompt_payload, is_enabled, is_builtin, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT(slug) DO UPDATE SET
        name = excluded.name,
        category = excluded.category,
        description = excluded.description,
        prompt_payload = excluded.prompt_payload,
        updated_at = CURRENT_TIMESTAMP
    `).bind(id, name, slug, category, description, promptPayload).run();

    return c.json({
      success: true,
      skill: { id, name, slug, category, description, promptPayload, isEnabled: true, isBuiltin: false, tags: [category, "Custom"] }
    });
  } catch (err: any) {
    return c.json({ error: "Failed to save skill", details: err.message }, 500);
  }
});

app.put("/api/skills/:id", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const id = c.req.param("id");
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const isEnabled = typeof body.isEnabled === "boolean" ? (body.isEnabled ? 1 : 0) : 1;

    await db.prepare(`
      UPDATE steve_skills SET is_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? OR slug = ?
    `).bind(isEnabled, id, id).run();

    return c.json({ success: true, id, isEnabled: Boolean(isEnabled) });
  } catch (err: any) {
    return c.json({ error: "Failed to update skill", details: err.message }, 500);
  }
});

app.delete("/api/skills/:id", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const id = c.req.param("id");
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    await db.prepare("DELETE FROM steve_skills WHERE id = ? OR slug = ?").bind(id, id).run();
    return c.json({ success: true, id });
  } catch (err: any) {
    return c.json({ error: "Failed to delete skill", details: err.message }, 500);
  }
});

// POST /api/skills/mentor-upgrade - Mentor-Assisted Skill Evolution (Strictly Isolated to Offline Upgrading)
app.post("/api/skills/mentor-upgrade", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const topic = String(body.topic || "Full-Stack Cybersecurity & Cloud Architecture").trim();

    // Call Mentor model strictly for offline skill synthesis (never answers live user chat)
    let mentorApiKey = c.env.GEMINI_API_KEY || c.env.GOOGLE_API_KEY || "";
    let providerUsed = "Gemini Flash Mentor";
    let rawJson = "";

    const mentorPrompt = `You are Steve AI's Master Mentor Model. Steve's active dual brains (Brain 1: Qwythos-9B, Brain 2: Gemma-12B) require a production-grade, authoritative skill module on the topic: "${topic}".
Analyze skill gaps, best practices, security invariants, and edge cases. Produce a high-density technical and cybersecurity playbook.
Format your response as strict raw JSON only (no markdown, no quotes around json) with this exact schema:
{
  "name": "Concise Human-Readable Skill Name",
  "slug": "unique_snake_case_slug",
  "category": "engineering",
  "description": "One sentence summary of the skill capabilities",
  "promptPayload": "### MASTER SKILL: ...\\n- Detailed engineering standards and instructions for Steve's active brains...\\n- Deep execution rules and invariants...",
  "tags": ["Tag1", "Tag2", "Tag3"]
}`;

    if (mentorApiKey) {
      try {
        const gUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${mentorApiKey}`;
        const gRes = await fetch(gUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: mentorPrompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        });
        if (gRes.ok) {
          const data: any = await gRes.json();
          rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        }
      } catch (gErr: any) {
        console.warn("[MENTOR-SKILL] Gemini call notice:", gErr?.message);
      }
    }

    if (!rawJson) {
      providerUsed = "Active Steve Brains";
      try {
        const brainRes = await orchestrateChat(
          { messages: [{ role: "user", content: mentorPrompt }], temperature: 0.4, maxTokens: 1500 },
          c.env
        );
        rawJson = brainRes.reply || brainRes.text || "";
      } catch (bErr: any) {
        console.warn("[MENTOR-SKILL] Active brain synthesis notice:", bErr?.message);
      }
    }

    let parsed: any = null;
    try {
      const clean = rawJson.replace(/```json/gi, "").replace(/```/g, "").trim();
      parsed = JSON.parse(clean);
    } catch {
      const slug = topic.toLowerCase().replace(/[^a-z0-9]+/g, "_");
      parsed = {
        name: topic,
        slug: `mentor_${slug}`,
        category: "engineering",
        description: `Mentor-upgraded playbook for ${topic}`,
        promptPayload: `### MASTER SKILL: ${topic.toUpperCase()}\n- Master ${topic} with enterprise invariants, zero-trust security, and type-safe architectures.\n- Prioritize scalable patterns, error handling, and robust edge deployments.`,
        tags: [topic, "Mentor-Upgraded"],
      };
    }

    const id = `skill_mentor_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const category = parsed.category || "engineering";
    const tags = Array.isArray(parsed.tags) ? parsed.tags : [category, "Mentor-Upgraded"];

    try {
      await db.prepare(`
        INSERT INTO steve_skills (id, name, slug, category, description, prompt_payload, is_enabled, is_builtin, source, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, 0, 'mentor', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT(slug) DO UPDATE SET
          name = excluded.name,
          category = excluded.category,
          description = excluded.description,
          prompt_payload = excluded.prompt_payload,
          source = 'mentor',
          updated_at = CURRENT_TIMESTAMP
      `).bind(id, parsed.name, parsed.slug, category, parsed.description, parsed.promptPayload).run();
    } catch {
      await db.prepare(`
        INSERT INTO steve_skills (id, name, slug, category, description, prompt_payload, is_enabled, is_builtin, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT(slug) DO UPDATE SET
          name = excluded.name,
          category = excluded.category,
          description = excluded.description,
          prompt_payload = excluded.prompt_payload,
          updated_at = CURRENT_TIMESTAMP
      `).bind(id, parsed.name, parsed.slug, category, parsed.description, parsed.promptPayload).run().catch(() => {});
    }

    return c.json({
      success: true,
      providerUsed,
      skill: {
        id,
        name: parsed.name,
        slug: parsed.slug,
        category,
        description: parsed.description,
        promptPayload: parsed.promptPayload,
        isEnabled: true,
        isBuiltin: false,
        source: "mentor",
        tags,
      },
    });
  } catch (err: any) {
    return c.json({ error: "Failed to upgrade skill with mentor", details: err?.message }, 500);
  }
});

// POST /api/skills/self-evolve - Steve's own Active Brains author/upgrade a D1 skill (zero Mentor hijacking)
app.post("/api/skills/self-evolve", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const topic = String(body.topic || "Full-Stack Architecture & AppSec").trim();
    const evolvePrompt = `Using your own active engineering & security capabilities, synthesize a concise, high-signal reusable skill playbook for: "${topic}".
Return strictly JSON (no markdown fences):
{
  "name": "Skill Name",
  "slug": "unique_snake_case_slug",
  "category": "engineering|security|automation|browser|custom",
  "description": "Concise 1-sentence summary",
  "promptPayload": "### MASTER SKILL: ...\\n- Actionable architectural and security rules...",
  "tags": ["Tag1", "Tag2"]
}`;

    const brainRes = await orchestrateChat(
      { messages: [{ role: "user", content: evolvePrompt }], temperature: 0.35, maxTokens: 1600 },
      c.env
    );
    const raw = (brainRes.reply || brainRes.text || "").replace(/```json/gi, "").replace(/```/g, "").trim();
    let parsed: any = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const m = raw.match(/\{[\s\S]*\}/);
      if (m) {
        try { parsed = JSON.parse(m[0]); } catch {}
      }
    }

    const fallbackSlug = topic.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 42) || "self_skill";
    const name = String(parsed?.name || topic).trim();
    const slug = String(parsed?.slug || `self_${fallbackSlug}`).trim();
    const category = String(parsed?.category || "engineering").trim();
    const description = String(parsed?.description || `Active-brain evolved skill for ${topic}`).trim();
    const promptPayload = String(
      parsed?.promptPayload ||
      `### SELF-EVOLVED SKILL: ${name.toUpperCase()}\n- Domain focus: ${topic}\n- Enforce strict validation, clean modular helpers, error boundaries, and zero-trust security hygiene.`
    ).trim();

    const saveRes = await executeToolCall(
      {
        tool: "self_evolve_skill",
        args: { name, slug, domain: category, description, playbookPrompt: promptPayload, source: "self_brain" },
      },
      c.env,
      db,
      brainRes.brainProvider
    );

    return c.json({
      success: saveRes.status === "success",
      providerUsed: brainRes.brainProvider,
      skill: {
        id: saveRes.output?.skillId || slug,
        name,
        slug,
        category,
        description,
        promptPayload,
        isEnabled: true,
        isBuiltin: false,
        source: "self_brain",
        tags: Array.isArray(parsed?.tags) ? parsed.tags : [category, "self_brain"],
      },
    });
  } catch (err: any) {
    return c.json({ error: err?.message || "Failed self-evolving skill" }, err?.status || 500);
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 3B. AUTONOMOUS CUSTOM TOOLS & TOOL EXECUTION API
// ═════════════════════════════════════════════════════════════════════════════

app.get("/api/custom-tools", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);

  const builtinTools = [
    {
      name: "App & Web Builder Bridge",
      slug: "send_to_app_builder",
      description: "Generates and dispatches complete multi-file HTML/React/Tailwind projects directly into Steve's live App Builder.",
      category: "Builder",
      isBuiltin: true
    },
    {
      name: "Real-Time Chrome Browser Inspector",
      slug: "browser_open_and_inspect",
      description: "Opens live URLs in headless Chrome (with Edge fallback) to inspect DOM, console errors, and stream screenshots.",
      category: "Browser",
      isBuiltin: true
    },
    {
      name: "Chrome Form & Online Tool Automator",
      slug: "browser_interact_and_run_online_tool",
      description: "Clicks, fills inputs, extracts elements, and operates online tools interactively in Chrome.",
      category: "Browser",
      isBuiltin: true
    },
    {
      name: "Live App Chrome QA Verifier",
      slug: "browser_verify_built_app",
      description: "Loads newly built App Builder apps in Chrome to catch runtime JS/CSS errors before delivery.",
      category: "Browser",
      isBuiltin: true
    },
    {
      name: "Gmail Search / Read / Draft / Send / Reply",
      slug: "gmail_search_emails",
      description: "Isolated Account A Gmail REST suite (search, read thread, draft, send, in-thread reply).",
      category: "Gmail",
      isBuiltin: true
    },
    {
      name: "Security & AppSec Auditor",
      slug: "security_audit_code_or_url",
      description: "Audits HTTP security headers (CSP, HSTS, CORS, cookies) or runs OWASP static vulnerability scanning on source code.",
      category: "Security",
      isBuiltin: true
    },
    {
      name: "Cryptographic & JWT Analyzer",
      slug: "cyber_crypto_and_jwt_analyzer",
      description: "Audits JWT tokens for signature flaws/weak algorithms, generates CSP/WAF policies, and inspects cryptographic hashes.",
      category: "Security",
      isBuiltin: true
    },
    {
      name: "Edge HTTP / API Tester",
      slug: "http_api_tester",
      description: "Dispatches authorized GET/POST/PUT/DELETE requests to verify endpoints, webhooks, or Cloudflare Workers with latency tracking.",
      category: "Network",
      isBuiltin: true
    },
    {
      name: "D1 Memory & Recall Store",
      slug: "memory_store_and_recall",
      description: "Stores and retrieves persistent project facts, architectural decisions, and credentials-free config in Cloudflare D1.",
      category: "Memory",
      isBuiltin: true
    },
    {
      name: "Active-Brain Self-Evolving Skill",
      slug: "self_evolve_skill",
      description: "Allows Steve's active brains to author and upgrade permanent D1 skill playbooks autonomously.",
      category: "Autonomous",
      isBuiltin: true
    },
    {
      name: "Autonomous Tool Synthesizer",
      slug: "synthesize_and_run_tool",
      description: "Dynamically authors missing custom tools with encrypted headers, saves to D1, executes immediately, and returns telemetry.",
      category: "Autonomous",
      isBuiltin: true
    },
    {
      name: "Iterative Tool Upgrader",
      slug: "upgrade_saved_tool",
      description: "Loads any saved D1 tool, applies feature/security upgrades via active brain(s), bumps semantic version, and re-saves to Studio.",
      category: "Autonomous",
      isBuiltin: true
    }
  ];

  let customTools: any[] = [];
  if (db) {
    try {
      await ensureCustomToolsColumns(db);
      const res: any = await db.prepare("SELECT * FROM steve_custom_tools ORDER BY updatedAt DESC, createdAt DESC").all();
      customTools = (res?.results || []).map((t: any) => {
        let parsedFiles: Record<string, string> | undefined;
        if (t.source_files_json) {
          try {
            const p = JSON.parse(String(t.source_files_json));
            if (p && typeof p === "object" && Object.keys(p).length > 0) parsedFiles = p;
          } catch {}
        }
        return {
          ...t,
          category: t.category || "custom",
          version: t.version || "1.0.0",
          entrypoint: t.entrypoint || "",
          projectId: t.project_id || "",
          sourceFiles: parsedFiles,
          isEnabled: t.isEnabled !== 0,
          headersEncrypted: isEncryptedPayload(t.headersJson),
          headersJson: isEncryptedPayload(t.headersJson) ? '{"encrypted":"AES-256-GCM"}' : (t.headersJson && t.headersJson !== "{}" ? '{"masked":true}' : "{}"),
        };
      });
    } catch {}
  }

  return c.json({ builtinTools, customTools });
});

app.post("/api/custom-tools", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const name = String(body.name || "Custom Tool").trim();
    const slug = String(body.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "_")).trim();
    const description = String(body.description || "").trim();
    const endpointUrl = String(body.endpointUrl || "").trim();
    const sourceFiles =
      body.sourceFiles && typeof body.sourceFiles === "object"
        ? body.sourceFiles
        : (() => {
            try { return JSON.parse(String(body.source_files_json || "{}")); } catch { return {}; }
          })();

    if (!endpointUrl && (!sourceFiles || Object.keys(sourceFiles).length === 0)) {
      return c.json({ error: "endpointUrl or sourceFiles is required" }, 400);
    }

    const rawHeaders = typeof body.headers === "object" ? body.headers : (() => { try { return JSON.parse(String(body.headersJson || "{}")); } catch { return {}; } })();
    const rawSchema = typeof body.schema === "object" ? body.schema : (() => { try { return JSON.parse(String(body.schemaJson || "{}")); } catch { return {}; } })();
    const saved = await autoSaveCustomToolAndSkill(db, c.env, {
      id: body.id ? String(body.id) : undefined,
      name,
      slug,
      description: description || `${name} autonomous tool`,
      category: String(body.category || "custom"),
      version: String(body.version || "1.0.0"),
      endpointUrl: endpointUrl || "internal:studio",
      method: String(body.method || "POST").toUpperCase(),
      headers: rawHeaders || {},
      schema: rawSchema || {},
      sourceFiles,
      entrypoint: body.entrypoint ? String(body.entrypoint) : undefined,
      projectId: body.projectId ? String(body.projectId) : undefined,
    });

    return c.json({
      success: true,
      tool: {
        id: saved.id,
        name,
        slug: saved.slug,
        description,
        endpointUrl: endpointUrl || "internal:studio",
        method: String(body.method || "POST").toUpperCase(),
        category: String(body.category || "custom"),
        version: saved.version,
        sourceFiles,
        projectId: body.projectId || "",
        isEnabled: true,
        encrypted: true,
      },
    });
  } catch (err: any) {
    return c.json({ error: "Failed to create custom tool", details: err.message }, 500);
  }
});

app.post("/api/custom-tools/:id/upgrade", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const instructions = String(body.instructions || body.prompt || "").trim();
    if (!instructions) {
      return c.json({ error: "Upgrade instructions are required" }, 400);
    }

    const result = await upgradeCustomToolById(db, c.env, {
      idOrSlug: id,
      instructions,
      targetAndroidApi: body.targetAndroidApi ? Number(body.targetAndroidApi) : 36,
      overrideFiles: body.files && typeof body.files === "object" ? body.files : undefined,
    });

    return c.json({ success: true, ...result });
  } catch (err: any) {
    const status = err?.status || (err?.offline ? 503 : 400);
    return c.json({ success: false, error: err?.message || "Failed to upgrade tool" }, status as any);
  }
});

app.put("/api/custom-tools/:id", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const id = c.req.param("id");
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    const body = await c.req.json().catch(() => ({}));
    const isEnabled = typeof body.isEnabled === "boolean" ? (body.isEnabled ? 1 : 0) : 1;

    await db.prepare(`
      UPDATE steve_custom_tools SET isEnabled = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ? OR slug = ?
    `).bind(isEnabled, id, id).run();

    return c.json({ success: true, id, isEnabled: Boolean(isEnabled) });
  } catch (err: any) {
    return c.json({ error: "Failed to update custom tool", details: err.message }, 500);
  }
});

app.delete("/api/custom-tools/:id", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const id = c.req.param("id");
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);

  try {
    await db.prepare("DELETE FROM steve_custom_tools WHERE id = ? OR slug = ?").bind(id, id).run();
    return c.json({ success: true, id });
  } catch (err: any) {
    return c.json({ error: "Failed to delete custom tool", details: err.message }, 500);
  }
});

app.post("/api/tools/execute", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const body = await c.req.json().catch(() => ({}));
  const tool = String(body.tool || "").trim();
  const args = body.args || {};

  if (!tool) {
    return c.json({ error: "Tool name is required" }, 400);
  }

  const result = await executeToolCall({ tool, args }, c.env, db, "Direct Runner");
  return c.json(result);
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. 5TB GOOGLE DRIVE VAULT BRIDGE ENDPOINTS
// ═════════════════════════════════════════════════════════════════════════════

// GET /api/drive/status - Check Drive Vault linkage & latency
app.get("/api/drive/status", requireAuth, async (c) => {
  const webhookUrl = await resolveDriveWebhookUrl(c.env);
  const db = c.env.DB || (c.env as any).STEVE_DB;

  let totalProjectsSynced = 0;
  let totalSkillsSynced = 0;
  if (db) {
    try {
      const pCount: any = await db.prepare("SELECT COUNT(*) as cnt FROM saved_projects WHERE drive_sync_status = 'synced'").first();
      totalProjectsSynced = pCount?.cnt || 0;
      const sCount: any = await db.prepare("SELECT COUNT(*) as cnt FROM learned_skills WHERE drive_file_id != ''").first();
      totalSkillsSynced = sCount?.cnt || 0;
    } catch {}
  }

  const quotaInfo = await getDriveVaultQuota(db, c.env);

  if (!webhookUrl && !quotaInfo.connected) {
    return c.json({
      linked: false,
      webhookConfigured: false,
      vaultFolder: "Steve_AI_5TB_Vault",
      totalProjectsSynced,
      totalSkillsSynced,
      quota: quotaInfo,
      message: "Connect Account B (5TB Google Drive Vault) or configure Webhook in Settings.",
    });
  }

  const probe = webhookUrl ? await testDriveConnection(webhookUrl) : { connected: quotaInfo.connected, latencyMs: 0, folder: "Steve AI Projects" };
  return c.json({
    linked: quotaInfo.connected || probe.connected,
    webhookConfigured: Boolean(webhookUrl),
    vaultFolder: probe.folder || "Steve_AI_5TB_Vault",
    latencyMs: probe.latencyMs,
    totalProjectsSynced,
    totalSkillsSynced,
    quota: quotaInfo,
    error: quotaInfo.connected ? undefined : probe.error,
  });
});

// GET /api/drive/quota - Query live storage quota strictly from 'drive_5tb_vault' slot
app.get("/api/drive/quota", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  const quota = await getDriveVaultQuota(db, c.env);
  return c.json(quota);
});

// POST /api/drive/config - Configure Google Drive Webhook URL (encrypted at rest)
app.post("/api/drive/config", requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const rawUrl = String(body.webhookUrl || body.url || "").trim();
    if (!rawUrl) {
      return c.json({ error: "webhookUrl is required" }, 400);
    }

    const encUrl = await encryptSecret(rawUrl, c.env);
    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (db) {
      await db.prepare("CREATE TABLE IF NOT EXISTS system_config (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)").run();
      await db.prepare("INSERT OR REPLACE INTO system_config (key, value, updated_at) VALUES ('GOOGLE_DRIVE_VAULT_WEBHOOK_URL', ?, CURRENT_TIMESTAMP)").bind(encUrl).run();
    }
    if (c.env.KV_MEMORY) {
      try { await c.env.KV_MEMORY.put("GOOGLE_DRIVE_VAULT_WEBHOOK_URL", encUrl); } catch {}
    }

    setActiveDriveWebhookUrl(rawUrl);
    c.env.GOOGLE_DRIVE_VAULT_WEBHOOK_URL = rawUrl;

    const probe = await testDriveConnection(rawUrl);
    return c.json({
      success: true,
      linked: probe.connected,
      encrypted: true,
      latencyMs: probe.latencyMs,
      message: probe.connected ? "5TB Google Drive Vault connected & encrypted cleanly!" : "Saved URL (encrypted), but test ping failed.",
      error: probe.error,
    });
  } catch (err: any) {
    return c.json({ error: "Failed to configure Drive webhook", details: err.message }, 500);
  }
});

// POST /api/drive/sync-all - Bulk mirror all projects & skills to Drive Vault
app.post("/api/drive/sync-all", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);

  try {
    const projects: any = await db.prepare("SELECT * FROM saved_projects ORDER BY updated_at DESC LIMIT 20").all();
    const skills: any = await db.prepare("SELECT * FROM learned_skills ORDER BY updated_at DESC LIMIT 20").all();
    const sessions: any = await db.prepare("SELECT * FROM chat_sessions ORDER BY updated_at DESC LIMIT 20").all().catch(() => ({ results: [] }));

    let syncedProjects = 0;
    let syncedSkills = 0;
    let syncedChats = 0;

    for (const p of projects?.results || []) {
      try {
        const files = p.files_json ? JSON.parse(p.files_json) : {};
        const res = await syncProjectToDrive({ id: p.id, name: p.name, slug: p.slug, framework: p.framework, files }, c.env);
        if (res.success) {
          syncedProjects++;
          await db.prepare("UPDATE saved_projects SET drive_sync_status = 'synced', drive_file_id = ? WHERE id = ?").bind(res.driveFileId, p.id).run();
        }
      } catch {}
    }

    for (const s of skills?.results || []) {
      try {
        const res = await syncSkillToDrive({ id: s.id, domain: s.domain, title: s.title, skill_rules_md: s.skill_rules_md, tools_json: s.tools_json }, c.env);
        if (res.success) {
          syncedSkills++;
          await db.prepare("UPDATE learned_skills SET drive_file_id = ? WHERE id = ?").bind(res.driveFileId, s.id).run();
        }
      } catch {}
    }

    for (const cs of sessions?.results || []) {
      try {
        const msgs: any = await db.prepare("SELECT role, content, thought_process, created_at FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC").bind(cs.id).all().catch(() => ({ results: [] }));
        const res = await syncChatSessionToDrive({ id: cs.id, title: cs.title, messages: msgs?.results || [] }, c.env);
        if (res.success) syncedChats++;
      } catch {}
    }

    return c.json({
      success: true,
      syncedProjects,
      syncedSkills,
      syncedChats,
      vaultFolder: "Steve_AI_5TB_Vault",
    });
  } catch (err: any) {
    return c.json({ error: "Failed to execute bulk sync", details: err.message }, 500);
  }
});

// GET /api/drive/template - Download Google Apps Script code for 5TB Google Drive setup
app.get("/api/drive/template", requireAuth, (c) => {
  return c.text(GOOGLE_APPS_SCRIPT_VAULT_TEMPLATE, 200, {
    "Content-Type": "text/plain; charset=utf-8",
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4B. DUAL-ACCOUNT GOOGLE OAUTH, GMAIL ENGINE, LIVE BROWSER & ENCRYPTED VAULT
// ═════════════════════════════════════════════════════════════════════════════

// GET /api/google/accounts - Isolated Account A (Gmail) & Account B (5TB Drive Vault) status
app.get("/api/google/accounts", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  const [gmail, drive, quota] = await Promise.all([
    getGoogleSlotStatus(db, "gmail_primary"),
    getGoogleSlotStatus(db, "drive_5tb_vault"),
    getDriveVaultQuota(db, c.env),
  ]);
  return c.json({ gmail, drive, quota, encrypted: true });
});

// POST /api/google/oauth/connect - Save or exchange OAuth code STRICTLY for requested slot
app.post("/api/google/oauth/connect", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  try {
    const body = await c.req.json().catch(() => ({}));
    const slot = assertValidGoogleSlot(String(body.slot || ""));

    let accessToken = String(body.accessToken || "").trim();
    let refreshToken = String(body.refreshToken || "").trim();
    let scopes = String(body.scopes || "").trim();
    let expiresInSeconds = Number(body.expiresIn || 3600);

    if (!accessToken && body.code && body.clientId && body.redirectUri) {
      const exchanged = await exchangeGoogleCodeForTokens({
        code: String(body.code),
        clientId: String(body.clientId),
        clientSecret: body.clientSecret ? String(body.clientSecret) : undefined,
        redirectUri: String(body.redirectUri),
        codeVerifier: body.codeVerifier ? String(body.codeVerifier) : undefined,
      });
      accessToken = exchanged.accessToken;
      refreshToken = exchanged.refreshToken || refreshToken;
      scopes = exchanged.scope || scopes;
      expiresInSeconds = exchanged.expiresIn;
    }

    if (!accessToken && !refreshToken) {
      return c.json({ error: "Provide an OAuth accessToken, refreshToken, or authorization code." }, 400);
    }

    const status = await saveGoogleOAuthSlot(db, c.env, {
      slot,
      accessToken,
      refreshToken,
      clientId: body.clientId ? String(body.clientId) : undefined,
      clientSecret: body.clientSecret ? String(body.clientSecret) : undefined,
      scopes,
      expiresInSeconds,
    });

    return c.json({ success: true, account: status });
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || "Google OAuth slot connection failed" }, 400);
  }
});

// POST /api/google/oauth/disconnect - Disconnect ONLY the specified slot
app.post("/api/google/oauth/disconnect", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  try {
    const body = await c.req.json().catch(() => ({}));
    const slot = assertValidGoogleSlot(String(body.slot || ""));
    await disconnectGoogleSlot(db, slot);
    return c.json({ success: true, slot, disconnected: true });
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || "Invalid slot" }, 400);
  }
});

// Gmail Routes (Strictly bound to 'gmail_primary')
app.get("/api/gmail/messages", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  try {
    const query = c.req.query("q") || "in:inbox";
    const maxResults = parseInt(c.req.query("maxResults") || "10", 10);
    const res = await gmailSearchEmails(db, c.env, { query, maxResults });
    return c.json({ success: true, ...res });
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || "Gmail search failed" }, 400);
  }
});

app.get("/api/gmail/threads/:id", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  try {
    const res = await gmailReadThread(db, c.env, { threadId: c.req.param("id") });
    return c.json({ success: true, ...res });
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || "Gmail thread read failed" }, 400);
  }
});

app.post("/api/gmail/drafts", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  try {
    const body = await c.req.json().catch(() => ({}));
    const res = await gmailCreateDraft(db, c.env, body);
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || "Gmail draft failed" }, 400);
  }
});

app.post("/api/gmail/send", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  try {
    const body = await c.req.json().catch(() => ({}));
    const res = await gmailSendEmail(db, c.env, body);
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || "Gmail send failed" }, 400);
  }
});

app.post("/api/gmail/reply", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  try {
    const body = await c.req.json().catch(() => ({}));
    const res = await gmailReplyThread(db, c.env, body);
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || "Gmail reply failed" }, 400);
  }
});

// Encrypted Vault Notes Routes (AES-256-GCM encrypted at rest in D1 notes)
app.get("/api/vault/notes", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ notes: [] });
  await ensureDatabaseSchema(db);
  const res: any = await db.prepare("SELECT id, title, content, tags, is_encrypted, created_at, updated_at FROM notes ORDER BY updated_at DESC LIMIT 50").all().catch(() => ({ results: [] }));
  const notes = await Promise.all(
    (res?.results || []).map(async (row: any) => {
      const dec = await decryptSecretOrLegacyPlaintext(row.content, c.env).catch(() => ({ value: "[Decryption key mismatch]", needsMigration: false }));
      return {
        id: row.id,
        title: row.title,
        content: dec.value,
        tags: row.tags || "",
        encrypted: isEncryptedPayload(row.content) || Boolean(row.is_encrypted),
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    })
  );
  return c.json({ notes, encrypted: true });
});

app.post("/api/vault/notes", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await ensureDatabaseSchema(db);
  const body = await c.req.json().catch(() => ({}));
  const title = String(body.title || "Encrypted Note").trim();
  const plaintext = String(body.content || "");
  if (!plaintext.trim()) return c.json({ error: "Content is required" }, 400);
  const id = String(body.id || `note_${crypto.randomUUID()}`);
  const encContent = await encryptSecret(plaintext, c.env);
  await db
    .prepare("INSERT OR REPLACE INTO notes (id, title, content, tags, is_encrypted, updated_at) VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)")
    .bind(id, title, encContent, String(body.tags || ""))
    .run();
  return c.json({ success: true, note: { id, title, tags: body.tags || "", encrypted: true } });
});

app.delete("/api/vault/notes/:id", requireAuth, async (c) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  if (!db) return c.json({ error: "Database not connected" }, 500);
  await db.prepare("DELETE FROM notes WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ success: true });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. TERMINAL EXECUTION, BROWSER AGENT PROXY & INTERACTIVE CLOUD DEPLOYMENT
// ═════════════════════════════════════════════════════════════════════════════

// Helper: Proxy safely to Brain 2 laptop tunnel, intercepting HTTP 530/502/503 stale tunnels cleanly
async function proxyToBrain2Engine(env: any, path: string, payload?: unknown, method: "GET" | "POST" = "POST") {
  const { engineUrl } = await resolveDynamicBrainUrls(env);
  const cleanEngine = (engineUrl || "").replace(/\/+$/, "");

  if (!cleanEngine || cleanEngine.includes("127.0.0.1") || cleanEngine.includes("localhost")) {
    return {
      status: 200,
      data: {
        ok: false,
        success: false,
        offline: true,
        exit_code: 1,
        stderr: "Brain 2 tunnel is offline or not registered yet. Start your laptop engine (wake_gemma_brain2.py).",
        error: "Brain 2 tunnel is offline or refreshing—restarting heartbeat...",
      },
    };
  }

  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 30000);
    const res = await fetch(`${cleanEngine}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Steve-Edge/5.0",
        ...getEngineSecretHeader(env),
      },
      body: method === "POST" ? JSON.stringify(payload || {}) : undefined,
      signal: ctrl.signal,
    });
    clearTimeout(tid);

    if (res.status === 530 || res.status === 502 || res.status === 503 || res.status === 524) {
      markBrainOffline("brain2", true, env);
      return {
        status: 200,
        data: {
          ok: false,
          success: false,
          offline: true,
          exit_code: 1,
          stderr: `Brain 2 tunnel (${cleanEngine}) is offline or refreshing (HTTP ${res.status}).`,
          error: "Brain 2 tunnel is offline or refreshing—restarting heartbeat...",
        },
      };
    }

    const data: any = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } catch (err: any) {
    markBrainOffline("brain2", true, env);
    return {
      status: 200,
      data: {
        ok: false,
        success: false,
        offline: true,
        exit_code: 1,
        stderr: `Brain 2 tunnel unreachable: ${err?.message || "Connection closed"}`,
        error: "Brain 2 tunnel is offline or refreshing—restarting heartbeat...",
      },
    };
  }
}

// Live Chrome Browser Proxy Routes (/api/browser/* — strictly zero 127.0.0.1 in frontend)
app.post("/api/browser/navigate", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/browser/navigate", body, "POST");
  if (data?.offline && body.url) {
    const fb = await executeToolCall({ tool: "browser_open_and_inspect", args: { url: String(body.url) } }, c.env, c.env.DB, "Edge Fallback");
    return c.json(fb.output || data, 200);
  }
  return c.json(data, 200);
});

app.post("/api/browser/act", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/browser/act", body, "POST");
  return c.json(data, 200);
});

app.get("/api/browser/state", requireAuth, async (c) => {
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/browser/state", undefined, "GET");
  return c.json(data, 200);
});

app.post("/api/browser/close", requireAuth, async (c) => {
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/browser/close", {}, "POST");
  return c.json(data, 200);
});

app.post("/api/browser/interactive/start", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/browser/interactive/start", body, "POST");
  return c.json(data, 200);
});

app.post("/api/browser/interactive/navigate", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/browser/interactive/navigate", body, "POST");
  return c.json(data, 200);
});

app.post("/api/browser/interactive/input", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/browser/interactive/input", body, "POST");
  return c.json(data, 200);
});

app.get("/api/browser/interactive/frame", requireAuth, async (c) => {
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/browser/interactive/frame", undefined, "GET");
  return c.json(data, 200);
});

// POST /api/local/write-project - Proxy project write requests to laptop Brain 2 engine via dynamic tunnel
app.post("/api/local/write-project", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/write-project", body);
  return c.json(data, 200);
});

// POST /api/local/exec-shell - Proxy shell execution requests to laptop Brain 2 engine via dynamic tunnel
app.post("/api/local/exec-shell", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/exec-shell", body);
  return c.json(data, 200);
});

// Plugged Device Manager, ADB Android Installer, Software Doctor & WSL Linux Routes (/api/devices/*)
app.get("/api/devices/scan", requireAuth, async (c) => {
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/devices/scan", undefined, "GET");
  return c.json(data, 200);
});
app.post("/api/devices/scan", requireAuth, async (c) => {
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/devices/scan", {}, "POST");
  return c.json(data, 200);
});

app.post("/api/devices/install", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const db = c.env.DB || (c.env as any).STEVE_DB;
  let files = body.files;
  let projectName = String(body.project_name || body.projectName || "steve-app").trim();
  const projectId = String(body.projectId || "").trim();

  if (db && projectId && (!files || Object.keys(files).length === 0)) {
    const proj: any = await db.prepare("SELECT name, files_json FROM saved_projects WHERE id = ? OR slug = ? LIMIT 1")
      .bind(projectId, projectId).first().catch(() => null);
    if (proj) {
      projectName = proj.name || projectName;
      if (proj.files_json) {
        try { files = JSON.parse(proj.files_json); } catch {}
      }
    }
  }

  const { data } = await proxyToBrain2Engine(c.env, "/api/local/devices/install", {
    target: body.target || "laptop",
    project_name: projectName,
    files,
    source_path: body.source_path || body.sourcePath,
    device_serial: body.device_serial || body.deviceSerial,
    drive_letter: body.drive_letter || body.driveLetter,
    launch: body.launch !== false,
  });
  return c.json(data, 200);
});

app.post("/api/devices/diagnose", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/devices/diagnose", {
    target_issue: body.target_issue || body.targetIssue || "",
    scope: body.scope || "laptop",
    project_name: body.project_name || body.projectName,
    auto_fix: body.auto_fix ?? body.autoFix ?? true,
    device_serial: body.device_serial || body.deviceSerial,
  });
  return c.json(data, 200);
});

app.post("/api/devices/wsl-exec", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/wsl-exec", {
    command: body.command || "",
    distro: body.distro,
    project_name: body.project_name || body.projectName,
  });
  return c.json(data, 200);
});

app.get("/api/devices/screen", requireAuth, async (c) => {
  const serial = c.req.query("device_serial") || c.req.query("serial") || "";
  const qs = serial ? `?device_serial=${encodeURIComponent(serial)}` : "";
  const { data } = await proxyToBrain2Engine(c.env, `/api/local/devices/screen${qs}`, undefined, "GET");
  return c.json(data, 200);
});

app.post("/api/devices/input", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { data } = await proxyToBrain2Engine(c.env, "/api/local/devices/input", body, "POST");
  return c.json(data, 200);
});

// APK / Android Bundle Packaging Proxy via Brain 2 (Capacitor/Gradle/ADB)
app.post("/api/devices/package-apk", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const db = c.env.DB || (c.env as any).STEVE_DB;
  let files = body.files;
  let projectName = String(body.project_name || body.projectName || "steve-app").trim();
  const projectId = String(body.projectId || "").trim();

  if (db && projectId && (!files || Object.keys(files).length === 0)) {
    const proj: any = await db
      .prepare("SELECT name, files_json FROM saved_projects WHERE id = ? OR slug = ? LIMIT 1")
      .bind(projectId, projectId)
      .first()
      .catch(() => null);
    if (proj) {
      if (!body.projectName && !body.project_name) projectName = String(proj.name || projectName);
      try {
        files = JSON.parse(proj.files_json || "{}");
      } catch {}
    }
  }

  const { data } = await proxyToBrain2Engine(c.env, "/api/local/devices/package-apk", {
    project_name: projectName,
    files,
    min_sdk: Number(body.minSdk || body.min_sdk || 31),
    target_sdk: Number(body.targetSdk || body.target_sdk || 36),
    install_on_device: Boolean(body.installOnDevice || body.install_on_device),
    device_serial: body.deviceSerial || body.device_serial,
  });
  return c.json(data, 200);
});

// Universal App Release, Shareable Install Link & OTA Self-Update Endpoints
app.post("/api/apps/:projectId/publish", requireAuth, async (c) => {
  try {
    const projectId = c.req.param("projectId");
    const body = await c.req.json().catch(() => ({}));
    const db = c.env.DB || (c.env as any).STEVE_DB;
    await ensureDatabaseSchema(db);
    const reqUrl = new URL(c.req.url);
    const apiOrigin = reqUrl.origin.includes("pages.dev")
      ? "https://steve-ai-assistant.ahad35738.workers.dev"
      : reqUrl.origin;

    const result = await publishProjectRelease(db, {
      projectId,
      name: body.name,
      files: body.files,
      version: body.version,
      bump: body.bump || "minor",
      changelog: body.changelog,
      targetOs: body.targetOs || "android",
      minAndroidApi: body.minAndroidApi ? Number(body.minAndroidApi) : 31,
      maxAndroidApi: body.maxAndroidApi ? Number(body.maxAndroidApi) : 36,
      apkDownloadUrl: body.apkDownloadUrl,
      apiOrigin,
      embedUpdater: body.embedUpdater !== false,
    });
    return c.json({ success: true, ...result });
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || "Failed publishing release" }, 400);
  }
});

app.get("/api/apps/:projectId/manifest.json", async (c) => {
  const projectId = c.req.param("projectId");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  const reqUrl = new URL(c.req.url);
  const apiOrigin = reqUrl.origin.includes("pages.dev")
    ? "https://steve-ai-assistant.ahad35738.workers.dev"
    : reqUrl.origin;
  const manifest = await getLatestAppManifest(db, projectId, apiOrigin);
  if (!manifest) {
    return c.json({ error: "Release not found" }, 404);
  }
  c.header("Cache-Control", "no-store, max-age=0");
  return c.json(manifest);
});

app.get("/api/apps/:projectId/download", async (c) => {
  const projectId = c.req.param("projectId");
  const format = (c.req.query("format") || "html").toLowerCase();
  const dl = c.req.query("dl") === "1";
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  const reqUrl = new URL(c.req.url);
  const apiOrigin = reqUrl.origin.includes("pages.dev")
    ? "https://steve-ai-assistant.ahad35738.workers.dev"
    : reqUrl.origin;
  const manifest = await getLatestAppManifest(db, projectId, apiOrigin);
  if (!manifest) {
    return c.json({ error: "App release not found" }, 404);
  }
  if (format === "apk" && manifest.apkUrl && manifest.apkUrl.endsWith(".apk")) {
    return c.redirect(manifest.apkUrl, 302);
  }
  if (format === "json") {
    return c.json(manifest);
  }
  const standaloneHtml = buildStandaloneBundleHtml(manifest.files || {}, manifest.name);
  const safeSlug = String(manifest.name || projectId).toLowerCase().replace(/[^a-z0-9._-]+/g, "-") || "steve-app";
  const headers: Record<string, string> = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  };
  if (dl) {
    headers["Content-Disposition"] = `attachment; filename="${safeSlug}-v${manifest.version}.html"`;
  }
  return new Response(standaloneHtml, { status: 200, headers });
});

// POST /api/terminal/execute - Execute PowerShell commands via Brain 2 (Local PC Engine)
app.post("/api/terminal/execute", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const command = String(body.command || "").trim();
  const projectName = String(body.projectName || "").trim();
  const confirmed = Boolean(body.confirmed ?? true);

  if (!command) {
    return c.json({ ok: false, success: false, error: "Command is required" }, 400);
  }

  const { data } = await proxyToBrain2Engine(c.env, "/api/local/exec-shell", {
    command,
    project_name: projectName,
    confirmed,
  });
  return c.json(data, 200);
});

// GET /api/integrations/secrets & /api/settings - Masked non-secret integration indicators ONLY (never raw keys)
const handleGetMaskedSecrets = async (c: any) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  const masked = await getMaskedDeploySecrets(db, c.env);
  return c.json(masked);
};
app.get("/api/integrations/secrets", requireAuth, handleGetMaskedSecrets);
app.get("/api/settings", requireAuth, handleGetMaskedSecrets);

// POST /api/integrations/secrets & /api/settings - Save credentials encrypted with AES-256-GCM
const handleSaveEncryptedSecrets = async (c: any) => {
  const db = c.env.DB || (c.env as any).STEVE_DB;
  await ensureDatabaseSchema(db);
  const body = await c.req.json().catch(() => ({}));
  await saveDeploySecrets(
    db,
    {
      githubToken: body.githubToken,
      cfApiToken: body.cfApiToken,
      cfAccountId: body.cfAccountId,
      telegramBotToken: body.telegramBotToken,
      gmailRequireConfirm: body.gmailRequireConfirm,
      driveClientId: body.driveClientId,
      driveAccessToken: body.driveAccessToken,
    },
    c.env
  );
  const masked = await getMaskedDeploySecrets(db, c.env);
  return c.json({ success: true, ...masked });
};
app.post("/api/integrations/secrets", requireAuth, handleSaveEncryptedSecrets);
app.post("/api/settings", requireAuth, handleSaveEncryptedSecrets);

// POST /api/deploy/github - Autonomous GitHub REST & Git Data API Multi-File Auto-Commit/Push
app.post("/api/deploy/github", requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const db = c.env.DB || (c.env as any).STEVE_DB;
    await ensureDatabaseSchema(db);

    const projectId = String(body.projectId || "").trim();
    let files: Record<string, string> = body.files && typeof body.files === "object" ? body.files : {};
    let projectName = String(body.projectName || "steve-app").trim();

    if (db && projectId && Object.keys(files).length === 0) {
      const proj: any = await db.prepare("SELECT * FROM saved_projects WHERE id = ? OR slug = ? LIMIT 1").bind(projectId, projectId).first();
      if (proj) {
        projectName = proj.name || projectName;
        if (proj.files_json) {
          try { files = JSON.parse(proj.files_json); } catch {}
        }
      }
    }

    const result = await pushProjectToGitHub({
      files,
      repoUrlOrName: String(body.repoUrlOrName || body.repo || projectName).trim(),
      branch: body.branch || "main",
      commitMessage: body.commitMessage,
      githubToken: body.githubToken,
      isPrivate: Boolean(body.isPrivate),
      db,
      env: c.env,
    });

    if (result.success && db && projectId) {
      await db.prepare("UPDATE saved_projects SET deploy_status = 'github_pushed', deploy_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(result.repoUrl || "", projectId).run().catch(() => {});
    }

    return c.json(result, result.success ? 200 : result.needsAuth ? 401 : 400);
  } catch (err: any) {
    return c.json({ success: false, error: err?.message || String(err) }, 500);
  }
});

// POST /api/deploy/cloudflare - Direct Cloudflare Pages & Workers API Deployment
app.post("/api/deploy/cloudflare", requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const db = c.env.DB || (c.env as any).STEVE_DB;
    await ensureDatabaseSchema(db);

    const projectId = String(body.projectId || "").trim();
    const projectName = String(body.projectName || "steve-app").toLowerCase().replace(/[^a-z0-9_-]/g, "-");
    let files: Record<string, string> = body.files && typeof body.files === "object" ? body.files : {};

    if (db && projectId) {
      await db.prepare("UPDATE saved_projects SET deploy_status = 'deploying' WHERE id = ?").bind(projectId).run().catch(() => {});
      if (Object.keys(files).length === 0) {
        const proj: any = await db.prepare("SELECT files_json FROM saved_projects WHERE id = ? LIMIT 1").bind(projectId).first();
        if (proj?.files_json) {
          try { files = JSON.parse(proj.files_json); } catch {}
        }
      }
    }

    const result = await deployToCloudflare({
      projectName,
      files,
      apiToken: String(body.apiToken || body.CLOUDFLARE_API_TOKEN || "").trim(),
      accountId: String(body.accountId || body.CLOUDFLARE_ACCOUNT_ID || "").trim(),
      deployHookUrl: String(body.deployHookUrl || "").trim(),
      target: body.target || "both",
      db,
      env: c.env,
    });

    if (result.success && db && projectId) {
      await db.prepare("UPDATE saved_projects SET deploy_status = 'live', deploy_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(result.deployUrl || "", projectId).run().catch(() => {});
    }

    return c.json(result, result.success ? 200 : 200);
  } catch (err: any) {
    return c.json({ success: false, error: "Deployment failed", details: err.message }, 500);
  }
});

// POST /api/deploy/firebase - Inject Firebase Credentials into Project
app.post("/api/deploy/firebase", requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const projectId = String(body.projectId || "").trim();
    const firebaseConfig = body.firebaseConfig || {};

    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (!db || !projectId) {
      return c.json({ error: "Database or Project ID missing" }, 400);
    }

    const proj: any = await db.prepare("SELECT * FROM saved_projects WHERE id = ? LIMIT 1").bind(projectId).first();
    if (!proj) return c.json({ error: "Project not found" }, 404);

    let files: Record<string, string> = {};
    if (proj.files_json) {
      try { files = JSON.parse(proj.files_json); } catch {}
    }

    // Inject firebase config into app.js
    const configSnippet = `\n// Firebase App Configuration (Injected by Steve)\nconst firebaseConfig = ${JSON.stringify(firebaseConfig, null, 2)};\n`;
    if (files["app.js"]) {
      files["app.js"] = configSnippet + files["app.js"];
    } else {
      files["firebase-config.js"] = configSnippet;
    }

    // Add firebase.json if missing
    if (!files["firebase.json"]) {
      files["firebase.json"] = JSON.stringify({
        hosting: {
          public: ".",
          ignore: ["firebase.json", "**/.*", "**/node_modules/**"],
          rewrites: [{ source: "**", destination: "/index.html" }]
        }
      }, null, 2);
    }

    await db.prepare("UPDATE saved_projects SET files_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(JSON.stringify(files), projectId).run();

    return c.json({
      success: true,
      message: "Firebase credentials and hosting configuration injected into project files!",
      files,
    });
  } catch (err: any) {
    return c.json({ error: "Failed to inject Firebase configuration", details: err.message }, 500);
  }
});

app.get("/api/test/ratelimit", (c) => {
  return c.json({ success: true, message: "Rate limit test ping OK" });
});

app.post("/api/auth/login", async (c) => {
  try {
    const body = await c.req.json();
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!username || !password) {
      return c.json({ error: "Username and password are required" }, 400);
    }

    const isProd = String(c.env.ENVIRONMENT || "").trim() === "production";
    const expectedUser = String(c.env.ADMIN_USERNAME || "").trim() || (isProd ? "" : "steve_admin");
    const passwordRecord =
      String(c.env.ADMIN_PASSWORD_HASH || "").trim() ||
      (isProd
        ? ""
        : "73746576655f73616c745f656467655f617574685f7631:100000:4172392044f86ddbf378d2e870ad24ce4b0dfa3515b80319af6351e3e1a4fdd1");
    const jwtSecret =
      String(c.env.JWT_SECRET || "").trim() ||
      (isProd ? "" : "steve-edge-super-secure-jwt-secret-key-32chars-minimum-needed!");

    if (isProd && (!expectedUser || !passwordRecord || !jwtSecret)) {
      console.error("[SECURITY] In production, ADMIN_USERNAME, ADMIN_PASSWORD_HASH, and JWT_SECRET must be explicitly set.");
      return c.json({ error: "Server authentication configuration error: Missing production credentials" }, 500);
    }

    // Verify username and PBKDF2 password using constant-time comparison
    const userMatches = expectedUser ? timingSafeEqualStr(username.toLowerCase(), expectedUser.toLowerCase()) : false;
    const passwordValid = passwordRecord ? await verifyPassword(password, passwordRecord) : false;

    if (!userMatches || !passwordValid) {
      return c.json({ error: "Invalid username or password" }, 401);
    }

    const token = await createJwt(
      { sub: username, role: "admin" },
      jwtSecret!,
      86400 * 7 // 7 days token
    );

    return c.json({
      token,
      user: {
        username,
        role: "admin",
      },
      expiresIn: 86400 * 7,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Malformed login request", details: errorMsg }, 400);
  }
});

/**
 * Neural Male Audio Synthesizer (audio/mpeg)
 * Generates neural male speech audio matching Steve's warm baritone persona.
 */
async function synthesizeNeuralSpeech(text: string, requestedLang = "auto"): Promise<ArrayBuffer> {
  const clean = text
    .replace(/^\[EMOTION:\s*\w+\]\s*/gi, "")
    .replace(/\[EMOTION:\s*\w+\]/gi, "")
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/```[\s\S]*?```/gi, "Code blueprint generated.")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*#_`~>|]/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  if (!clean) {
    throw new Error("Text is empty");
  }

  // Lock ONE SINGLE MULTILINGUAL MALE VOICE matching voice-preview.mp3 ("Hello, main bol raha hoon...")
  // Never switch to British, US, French, or Spanish voices when language changes!
  let lang = "hi";
  if (/[\u0600-\u06FF]/.test(clean)) {
    lang = "ur";
  }

  // Chunk text <= 180 chars
  const sentences = clean.match(/[^.!?،؛\n]+[.!?،؛\n]+|[^.!?،؛\n]+$/g) || [clean];
  const chunks: string[] = [];
  let currentChunk = "";

  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if ((currentChunk + " " + trimmed).length <= 180) {
      currentChunk = currentChunk ? `${currentChunk} ${trimmed}` : trimmed;
    } else {
      if (currentChunk) chunks.push(currentChunk);
      if (trimmed.length > 180) {
        const words = trimmed.split(" ");
        let sub = "";
        for (const w of words) {
          if ((sub + " " + w).length <= 180) {
            sub = sub ? `${sub} ${w}` : w;
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        if (sub) chunks.push(sub);
        currentChunk = "";
      } else {
        currentChunk = trimmed;
      }
    }
  }
  if (currentChunk) chunks.push(currentChunk);

  const audioBuffers: ArrayBuffer[] = [];
  for (const chunk of chunks) {
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=${lang}&client=tw-ob`;
    const res = await fetch(ttsUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Referer": "https://translate.google.com/",
      },
    });
    if (!res.ok) {
      throw new Error(`TTS provider returned HTTP ${res.status}`);
    }
    const buf = await res.arrayBuffer();
    audioBuffers.push(buf);
  }

  const totalLength = audioBuffers.reduce((acc, b) => acc + b.byteLength, 0);
  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const b of audioBuffers) {
    combined.set(new Uint8Array(b), offset);
    offset += b.byteLength;
  }

  return combined.buffer;
}

// POST /api/voice/synthesize - Generates neural male speech MP3/WAV audio
app.post("/api/voice/synthesize", optionalAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const text = String(body.text || "").trim();
    const language = String(body.language || "auto");
    const clientGeminiKey = String(body.geminiKey || "").trim();

    if (!text) {
      return c.json({ error: "Text is required for voice synthesis" }, 400);
    }

    const result = await synthesizeNeuralAudio(text, c.env, language, clientGeminiKey);

    c.header("X-Voice-Provider", result.provider);
    c.header("X-Voice-Id", result.voiceId);
    c.header("X-Voice-Fallback", String(result.isFallback));

    // If client explicitly requests raw binary stream
    if (c.req.query("format") === "audio") {
      const binary = atob(result.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Response(bytes.buffer, {
        status: 200,
        headers: {
          "Content-Type": result.mimeType || "audio/mpeg",
          "Cache-Control": "public, max-age=3600",
          "X-Voice-Provider": result.provider,
          "X-Voice-Id": result.voiceId,
          "X-Voice-Fallback": String(result.isFallback),
        },
      });
    }

    return c.json({
      success: true,
      audioBase64: result.audioBase64,
      mimeType: result.mimeType || "audio/mpeg",
      language,
      voice: result.voice,
      provider: result.provider,
      voiceId: result.voiceId,
      isFallback: result.isFallback,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn("[VOICE SYNTHESIS] Edge synthesis note:", errorMsg);
    return c.json({ error: "Failed to synthesize speech", details: errorMsg }, 500);
  }
});

// Telegram Webhook receiver (Public, verified via Secret Token)
app.post("/api/telegram/webhook", async (c) => {
  // Validate secret token if configured
  const incomingSecret = c.req.header("X-Telegram-Bot-Api-Secret-Token");
  const expectedSecret = c.env.TELEGRAM_SECRET_TOKEN;

  if (expectedSecret && incomingSecret && incomingSecret !== expectedSecret) {
    console.warn("[SECURITY] Invalid Telegram webhook secret token rejected");
    return c.json({ error: "Forbidden: Invalid webhook secret token" }, 403);
  }

  try {
    const db = c.env.DB || (c.env as any).STEVE_DB;
    let botToken = c.env.TELEGRAM_BOT_TOKEN || "";
    if (!botToken && db) {
      const stored = await getStoredDeploySecrets(db, c.env);
      botToken = stored.telegramBotToken || "";
    }
    const brainUrls = await resolveDynamicBrainUrls(c.env);
    const update = (await c.req.json()) as TelegramUpdate;
    return await handleTelegramWebhook(update, {
      ...c.env,
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_ALLOWED_CHAT_IDS: c.env.TELEGRAM_ALLOWED_CHAT_IDS,
      ENGINE_API_URL: brainUrls.engineUrl || "",
      COLAB_QWYTHOS_API_URL: brainUrls.colabUrl || "",
      DB: db,
      AI: c.env.AI,
    });
  } catch (e: unknown) {
    const errorMsg = e instanceof Error ? e.message : String(e);
    return c.json({ error: "Invalid update payload", details: errorMsg }, 400);
  }
});

// GET /api/health/brains - Real-Time Autonomous Dual-Brain Topology Prober
app.get("/api/health/brains", optionalAuth, async (c) => {
  const fresh = c.req.query("fresh") === "1";
  const topology = await getBrainTopology(c.env, fresh);
  const isAdmin = Boolean(c.get("user"));
  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({
    mode: topology.mode,
    brain1: isAdmin ? topology.brain1 : { ...topology.brain1, url: "" },
    brain2: isAdmin ? topology.brain2 : { ...topology.brain2, url: "" },
    lastChecked: topology.lastChecked,
    timestamp: new Date().toISOString(),
  });
});

// GET /api/brain/live-status - Real-Time Autonomous Dual-Brain Telemetry Prober (Backwards Compatible)
app.get("/api/brain/live-status", optionalAuth, async (c) => {
  const fresh = c.req.query("fresh") === "1";
  const topology = await getBrainTopology(c.env, fresh);
  const isAdmin = Boolean(c.get("user"));

  let activeRoutingMode: "DUAL_BRAIN_COOPERATIVE" | "PRIMARY_COLAB_ACTIVE" | "SECONDARY_LOCAL_ACTIVE" | "CLOUD_FALLBACK" = "CLOUD_FALLBACK";
  if (topology.mode === "dual") {
    activeRoutingMode = "DUAL_BRAIN_COOPERATIVE";
  } else if (topology.mode === "brain1_only") {
    activeRoutingMode = "PRIMARY_COLAB_ACTIVE";
  } else if (topology.mode === "brain2_only") {
    activeRoutingMode = "SECONDARY_LOCAL_ACTIVE";
  } else {
    activeRoutingMode = "CLOUD_FALLBACK";
  }

  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({
    mode: topology.mode,
    primaryBrain: {
      name: topology.brain1.name,
      model: topology.brain1.model,
      url: isAdmin ? topology.brain1.url : "",
      online: topology.brain1.online,
      latencyMs: topology.brain1.latencyMs,
      gitCommit: topology.brain1.gitCommit,
      lastHeartbeat: topology.brain1.lastHeartbeat,
      source: topology.brain1.source,
      backendMode: topology.brain1.backendMode || "",
      driver: topology.brain1.driver || "",
      runtimeDetail: topology.brain1.runtimeDetail || "",
      reason: topology.brain1.reason,
      state: topology.brain1.online ? "ONLINE" : "OFFLINE",
      error: topology.brain1.error,
    },
    secondaryBrain: {
      name: topology.brain2.name,
      model: topology.brain2.model,
      url: isAdmin ? topology.brain2.url : "",
      online: topology.brain2.online,
      latencyMs: topology.brain2.latencyMs,
      gitCommit: topology.brain2.gitCommit,
      lastHeartbeat: topology.brain2.lastHeartbeat,
      source: topology.brain2.source,
      backendMode: topology.brain2.backendMode || "",
      driver: topology.brain2.driver || "",
      runtimeDetail: topology.brain2.runtimeDetail || "",
      reason: topology.brain2.reason,
      state: topology.brain2.online ? "ONLINE" : "OFFLINE",
      error: topology.brain2.error,
    },
    activeRoutingMode,
    lastChecked: topology.lastChecked,
    timestamp: new Date().toISOString(),
  });
});

// ----------------------------------------------------
// Authenticated Routes
// ----------------------------------------------------

app.get("/api/auth/me", requireAuth, (c) => {
  const user = c.get("user");
  return c.json({ user });
});

/**
 * Active-Brain System Directive Builder
 * Pure inference from active brains (Brain 1 & Brain 2) + active skills/tools.
 * Zero D1 memory/lesson recall or injection into live prompts.
 */
async function resolveAndPersistSessionLanguage(
  db: any,
  sessionId: string,
  userMessage: string,
  uiLanguage = "auto"
): Promise<{
  effectiveLang: string;
  switched: boolean;
  label: string;
}> {
  let storedLang = "auto";
  if (db && sessionId) {
    try {
      const row: any = await db
        .prepare("SELECT preferred_language FROM chat_sessions WHERE id = ? LIMIT 1")
        .bind(sessionId)
        .first();
      if (row?.preferred_language) {
        storedLang = normalizeLanguageCode(String(row.preferred_language));
      }
    } catch {}
  }

  const explicitSwitch = parseExplicitLanguageSwitch(userMessage);
  if (explicitSwitch) {
    const nextLang = explicitSwitch.language;
    if (db && sessionId) {
      await db.prepare("INSERT OR IGNORE INTO chat_sessions (id, title, preferred_language, updated_at) VALUES (?, 'Active Chat', ?, CURRENT_TIMESTAMP)")
        .bind(sessionId, nextLang).run().catch(() => {});
      await db.prepare("UPDATE chat_sessions SET preferred_language = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(nextLang, sessionId).run().catch(() => {});
    }
    return { effectiveLang: nextLang, switched: true, label: explicitSwitch.label };
  }

  const uiNorm = normalizeLanguageCode(uiLanguage);
  const effectiveLang = uiNorm !== "auto" ? uiNorm : storedLang;
  return {
    effectiveLang,
    switched: false,
    label: getLanguageDisplayLabel(effectiveLang),
  };
}

async function buildEnhancedSteveDirective(
  _db: any,
  _kv: any,
  _userMessage: string,
  userSystemOverride?: string,
  requestedLang = "auto"
): Promise<{
  systemPrompt: string;
  recalledMemories: MemoryItemResult[];
  lessonCount: number;
  recalledLessons: KnowledgeItem[];
  detectedEmotion: "happy" | "focused" | "empathetic" | "excited" | "vigilant" | "calm";
  identifiedDomains: string[];
}> {
  const systemPrompt = buildSteveSystemPrompt("", userSystemOverride, requestedLang);

  return {
    systemPrompt,
    recalledMemories: [],
    lessonCount: 0,
    recalledLessons: [],
    detectedEmotion: "happy",
    identifiedDomains: [],
  };
}

app.post("/api/chat", optionalAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { messages, systemOverride, temperature, maxTokens, image, imageBase64, escalationConfig, brain2DirectResponse } = body;
    const attachedImage = image || imageBase64;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return c.json({ error: "Invalid messages array provided" }, 400);
    }

    // Extract mentor/AI API keys from body, headers, escalationConfig, and env
    let headerKeys: any = {};
    const headerRaw = c.req.header("x-mentor-keys") || c.req.header("X-Mentor-Keys");
    if (headerRaw) {
      try {
        headerKeys = JSON.parse(headerRaw);
      } catch {}
    }

    const db = c.env.DB || (c.env as any).STEVE_DB;

    let geminiKey = (
      body.geminiKey ||
      body.geminiApiKey ||
      body.gemini_api_key ||
      body.steve_gemini_key ||
      body.steve_gemini_api_key ||
      body.mentorKeys?.geminiApiKey ||
      body.mentorKeys?.geminiKey ||
      headerKeys.geminiApiKey ||
      headerKeys.geminiKey ||
      headerKeys.gemini ||
      headerKeys.steve_gemini_key ||
      c.req.header("x-gemini-key") ||
      c.env.GEMINI_API_KEY ||
      c.env.GOOGLE_API_KEY ||
      ""
    ).trim();

    let claudeKey = (
      body.claudeKey ||
      body.claudeApiKey ||
      body.claude_api_key ||
      body.steve_claude_key ||
      body.steve_claude_api_key ||
      body.mentorKeys?.claudeApiKey ||
      body.mentorKeys?.claudeKey ||
      headerKeys.claudeApiKey ||
      headerKeys.claudeKey ||
      headerKeys.claude ||
      headerKeys.steve_claude_key ||
      c.req.header("x-claude-key") ||
      c.req.header("x-anthropic-key") ||
      escalationConfig?.anthropicApiKey ||
      c.env.ANTHROPIC_API_KEY ||
      ""
    ).trim();

    // If keys not found in request/headers, check D1 user_profile
    if (db && (!geminiKey || !claudeKey)) {
      try {
        if (!geminiKey) {
          const row = await db.prepare("SELECT value FROM user_profile WHERE key = 'steve_gemini_key' OR key = 'steve_gemini_api_key'").first();
          if (row?.value) geminiKey = String(row.value).trim();
        }
        if (!claudeKey) {
          const row = await db.prepare("SELECT value FROM user_profile WHERE key = 'steve_claude_key' OR key = 'steve_claude_api_key'").first();
          if (row?.value) claudeKey = String(row.value).trim();
        }
      } catch {}
    }

    // Persist active keys to D1 user_profile for background routines & continuity
    if (db) {
      try {
        await db.prepare("CREATE TABLE IF NOT EXISTS user_profile (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)").run();
        if (geminiKey) {
          await db.prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES ('steve_gemini_key', ?, CURRENT_TIMESTAMP)").bind(geminiKey).run();
        }
        if (claudeKey) {
          await db.prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES ('steve_claude_key', ?, CURRENT_TIMESTAMP)").bind(claudeKey).run();
        }
      } catch {}
    }

    const openaiKey =
      body.openaiKey ||
      body.openAiApiKey ||
      body.mentorKeys?.openAiApiKey ||
      headerKeys.openAiApiKey ||
      headerKeys.openai ||
      escalationConfig?.openaiApiKey ||
      c.env.OPENAI_API_KEY ||
      c.env.GROQ_API_KEY ||
      "";
    const latestMsg = messages[messages.length - 1]?.content || "";
    const uiLang = body.language || body.selectedLang || "auto";
    const reqSessionId = body.sessionId ? String(body.sessionId).trim() : "";
    await ensureDatabaseSchema(db);
    const langResolution = await resolveAndPersistSessionLanguage(db, reqSessionId, latestMsg, uiLang);
    const requestedLang = langResolution.effectiveLang;
    const turnLangCheck = detectTurnLanguage(latestMsg, requestedLang);
    const {
      systemPrompt,
      recalledMemories,
      lessonCount,
      recalledLessons,
      detectedEmotion,
      identifiedDomains,
    } = await buildEnhancedSteveDirective(
      db,
      c.env.KV_MEMORY,
      latestMsg,
      systemOverride ? `${turnLangCheck.lockInstruction}\n\n${systemOverride}` : `${buildLanguageDirective(requestedLang)}\n\n${turnLangCheck.lockInstruction}`,
      requestedLang
    );

    const effectiveEscalationConfig = {
      allowEscalation:
        escalationConfig?.allowEscalation ??
        Boolean(claudeKey || openaiKey || c.env.ALLOW_FRONTIER_ESCALATION === "true"),
      anthropicApiKey: claudeKey,
      openaiApiKey: openaiKey,
    };

    const brainUrls = await resolveDynamicBrainUrls(c.env, true);
    const engineUrl = brainUrls.engineUrl;

    const effectiveEnv = {
      ...c.env,
      GEMINI_API_KEY: geminiKey || c.env.GEMINI_API_KEY,
      GOOGLE_API_KEY: geminiKey || c.env.GOOGLE_API_KEY,
      ANTHROPIC_API_KEY: claudeKey || c.env.ANTHROPIC_API_KEY,
      OPENAI_API_KEY: openaiKey || c.env.OPENAI_API_KEY,
      COLAB_QWYTHOS_API_URL: brainUrls.colabUrl,
      ENGINE_URL: brainUrls.engineUrl,
      ENGINE_API_URL: brainUrls.engineUrl,
      DUAL_BRAIN_MODE: c.env.DUAL_BRAIN_MODE || "consensus",
    };

    const result = await askSteve(
      engineUrl,
      {
        messages,
        systemOverride: systemPrompt,
        temperature,
        maxTokens,
        image: attachedImage,
        images: body.images,
        attachments: body.attachments,
        geminiKey,
        claudeKey,
        openaiKey,
        escalationConfig: effectiveEscalationConfig,
        language: requestedLang,
        brain2DirectResponse,
      },
      effectiveEnv
    );

    const brainProvider = (result as any).brainProvider || "offline";
    const modelsUsed = (result as any).modelsUsed || [];
    c.header("X-Steve-Latency", `${result.latencyMs}ms`);
    c.header("X-Brain-Provider", brainProvider);

    const { emotion: parsedEmotion, cleanReply: emotionClean } = parseEmotionFromReply(result.text);
    const cleanReply = emotionClean
      .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
      .replace(/<tool_result[\s\S]*?<\/tool_result>/gi, "")
      .trim() || emotionClean;
    const finalEmotion = parsedEmotion || detectedEmotion || "happy";

    // Auto-persist conversation synchronously to D1 chat_messages so page reloads immediately restore full chat
    if (body.sessionId && db) {
      const sId = String(body.sessionId);
      const thoughtMatch = result.text.match(/<thought>([\s\S]*?)<\/thought>/i);
      const thought = thoughtMatch ? thoughtMatch[1].trim() : "";
      try {
        await ensureDatabaseSchema(db);
        const cleanTitleText = latestMsg.replace(/\[Attachments?:[^\]]*\]/gi, "").replace(/\s+/g, " ").trim();
        const autoTitle = cleanTitleText.slice(0, 52) || "Active Chat";
        const toolExecsJson = JSON.stringify((result as any).toolExecutions || []);
        await db.prepare("INSERT OR IGNORE INTO chat_sessions (id, title, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)").bind(sId, autoTitle).run();
        await db.prepare("UPDATE chat_sessions SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND (title = 'New Conversation' OR title = 'New Chat Session' OR title = 'Active Chat' OR title = '')").bind(autoTitle, sId).run().catch(() => {});
        await db.prepare("INSERT INTO chat_messages (id, session_id, role, content, created_at) VALUES (?, ?, 'user', ?, CURRENT_TIMESTAMP)")
          .bind(`msg_u_${crypto.randomUUID()}`, sId, latestMsg).run();
        await db.prepare("INSERT INTO chat_messages (id, session_id, role, content, thought_process, brain_used, latency_ms, tool_executions_json, created_at) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)")
          .bind(`msg_a_${crypto.randomUUID()}`, sId, cleanReply, thought, brainProvider, result.latencyMs, toolExecsJson).run();
        const builtTool = (result as any).toolExecutions?.find((t: any) => t.tool === "send_to_app_builder" && t.status === "success");
        const builtPid = builtTool?.output?.projectId;
        if (builtPid) {
          await db.prepare("UPDATE chat_sessions SET active_project_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(builtPid, sId).run();
        } else {
          await db.prepare("UPDATE chat_sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(sId).run();
        }
      } catch (pErr: any) {
        console.warn("[CHAT] Persist notice:", pErr?.message);
      }
    }

    const spokenReply = deriveSpokenReply(cleanReply, requestedLang);
    const turnLangInfo = detectTurnLanguage(latestMsg, requestedLang);

    return c.json({
      reply: cleanReply,
      spokenReply,
      detectedLanguage: turnLangInfo.detectedLanguage,
      sessionPreferredLanguage: requestedLang,
      languageChanged: langResolution.switched,
      turnLanguage: turnLangInfo,
      emotion: finalEmotion,
      latencyMs: result.latencyMs,
      usage: result.usage,
      model: (result as any).model || "Steve Active Brains",
      brainProvider,
      modelsUsed,
      toolExecutions: (result as any).toolExecutions || [],
      m2mTensor: (result as any).m2mTensor || null,
    });
  } catch (err: any) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const status = err?.status || (err?.offline ? 503 : 500);
    return c.json({ error: errorMsg, offline: Boolean(err?.offline) }, status as any);
  }
});

// SSE Streaming Route for Real-Time Chain-of-Thought & Token Delivery
app.post("/api/chat/stream", optionalAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { messages, systemOverride, temperature, maxTokens, image, imageBase64, escalationConfig, brain2DirectResponse } = body;
    const attachedImage = image || imageBase64;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return c.json({ error: "Invalid messages array provided" }, 400);
    }

    // Extract mentor/AI API keys from body, headers, escalationConfig, and env
    let headerKeys: any = {};
    const headerRaw = c.req.header("x-mentor-keys") || c.req.header("X-Mentor-Keys");
    if (headerRaw) {
      try {
        headerKeys = JSON.parse(headerRaw);
      } catch {}
    }

    const db = c.env.DB || (c.env as any).STEVE_DB;

    let geminiKey = (
      body.geminiKey ||
      body.geminiApiKey ||
      body.gemini_api_key ||
      body.steve_gemini_key ||
      body.steve_gemini_api_key ||
      body.mentorKeys?.geminiApiKey ||
      body.mentorKeys?.geminiKey ||
      headerKeys.geminiApiKey ||
      headerKeys.geminiKey ||
      headerKeys.gemini ||
      headerKeys.steve_gemini_key ||
      c.req.header("x-gemini-key") ||
      c.env.GEMINI_API_KEY ||
      c.env.GOOGLE_API_KEY ||
      ""
    ).trim();

    let claudeKey = (
      body.claudeKey ||
      body.claudeApiKey ||
      body.claude_api_key ||
      body.steve_claude_key ||
      body.steve_claude_api_key ||
      body.mentorKeys?.claudeApiKey ||
      body.mentorKeys?.claudeKey ||
      headerKeys.claudeApiKey ||
      headerKeys.claudeKey ||
      headerKeys.claude ||
      headerKeys.steve_claude_key ||
      c.req.header("x-claude-key") ||
      c.req.header("x-anthropic-key") ||
      escalationConfig?.anthropicApiKey ||
      c.env.ANTHROPIC_API_KEY ||
      ""
    ).trim();

    // If keys not found in request/headers, check D1 user_profile
    if (db && (!geminiKey || !claudeKey)) {
      try {
        if (!geminiKey) {
          const row = await db.prepare("SELECT value FROM user_profile WHERE key = 'steve_gemini_key' OR key = 'steve_gemini_api_key'").first();
          if (row?.value) geminiKey = String(row.value).trim();
        }
        if (!claudeKey) {
          const row = await db.prepare("SELECT value FROM user_profile WHERE key = 'steve_claude_key' OR key = 'steve_claude_api_key'").first();
          if (row?.value) claudeKey = String(row.value).trim();
        }
      } catch {}
    }

    // Persist active keys to D1 user_profile for background routines & continuity
    if (db) {
      try {
        await db.prepare("CREATE TABLE IF NOT EXISTS user_profile (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)").run();
        if (geminiKey) {
          await db.prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES ('steve_gemini_key', ?, CURRENT_TIMESTAMP)").bind(geminiKey).run();
        }
        if (claudeKey) {
          await db.prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES ('steve_claude_key', ?, CURRENT_TIMESTAMP)").bind(claudeKey).run();
        }
      } catch {}
    }

    const openaiKey =
      body.openaiKey ||
      body.openAiApiKey ||
      body.mentorKeys?.openAiApiKey ||
      headerKeys.openAiApiKey ||
      headerKeys.openai ||
      escalationConfig?.openaiApiKey ||
      c.env.OPENAI_API_KEY ||
      c.env.GROQ_API_KEY ||
      "";
    const latestMsg = messages[messages.length - 1]?.content || "";
    const uiLang = body.language || body.selectedLang || "auto";
    const sessionId = body.sessionId ? String(body.sessionId).trim() : "";
    await ensureDatabaseSchema(db);
    const langResolution = await resolveAndPersistSessionLanguage(db, sessionId, latestMsg, uiLang);
    const requestedLang = langResolution.effectiveLang;
    const turnLangCheck = detectTurnLanguage(latestMsg, requestedLang);
    const {
      systemPrompt,
      recalledLessons,
      recalledMemories,
      identifiedDomains,
    } = await buildEnhancedSteveDirective(
      db,
      c.env.KV_MEMORY,
      latestMsg,
      systemOverride ? `${turnLangCheck.lockInstruction}\n\n${systemOverride}` : `${buildLanguageDirective(requestedLang)}\n\n${turnLangCheck.lockInstruction}`,
      requestedLang
    );

    const effectiveEscalationConfig = {
      allowEscalation:
        escalationConfig?.allowEscalation ??
        Boolean(claudeKey || openaiKey || c.env.ALLOW_FRONTIER_ESCALATION === "true"),
      anthropicApiKey: claudeKey,
      openaiApiKey: openaiKey,
    };

    const brainUrls = await resolveDynamicBrainUrls(c.env, true);
    const engineUrl = brainUrls.engineUrl;

    const effectiveEnv = {
      ...c.env,
      GEMINI_API_KEY: geminiKey || c.env.GEMINI_API_KEY,
      GOOGLE_API_KEY: geminiKey || c.env.GOOGLE_API_KEY,
      ANTHROPIC_API_KEY: claudeKey || c.env.ANTHROPIC_API_KEY,
      OPENAI_API_KEY: openaiKey || c.env.OPENAI_API_KEY,
      COLAB_QWYTHOS_API_URL: brainUrls.colabUrl,
      ENGINE_URL: brainUrls.engineUrl,
      ENGINE_API_URL: brainUrls.engineUrl,
      DUAL_BRAIN_MODE: c.env.DUAL_BRAIN_MODE || "consensus",
    };

    // Persist the incoming user message immediately to D1 so page reloads never lose it
    if (db && sessionId && latestMsg.trim()) {
      try {
        await ensureDatabaseSchema(db);
        const cleanTitleText = latestMsg.replace(/\[Attachments?:[^\]]*\]/gi, "").replace(/\s+/g, " ").trim();
        const autoTitle = cleanTitleText.slice(0, 52) || "Active Chat";
        await db.prepare("INSERT OR IGNORE INTO chat_sessions (id, title, preferred_language, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)").bind(sessionId, autoTitle, requestedLang).run();
        await db.prepare(`
          UPDATE chat_sessions SET title = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND (title = 'New Conversation' OR title = 'New Chat Session' OR title = 'Active Chat' OR title = '')
        `).bind(autoTitle, sessionId).run().catch(() => {});
        await db.prepare("INSERT INTO chat_messages (id, session_id, role, content, created_at) VALUES (?, ?, 'user', ?, CURRENT_TIMESTAMP)")
          .bind(`msg_u_${crypto.randomUUID()}`, sessionId, latestMsg).run();
      } catch (uErr: any) {
        console.warn("[CHAT-STREAM] User msg persist notice:", uErr?.message);
      }
    }

    const streamRes = await askSteveStream(
      engineUrl,
      {
        messages,
        systemOverride: systemPrompt,
        temperature,
        maxTokens,
        image: attachedImage,
        images: body.images,
        attachments: body.attachments,
        geminiKey,
        claudeKey,
        openaiKey,
        escalationConfig: effectiveEscalationConfig,
        language: requestedLang,
        sessionId,
        brain2DirectResponse,
      },
      effectiveEnv,
      async (meta) => {
        if (!db || !sessionId) return;
        try {
          await ensureDatabaseSchema(db);
          const toolExecsJson = JSON.stringify(meta.toolExecutions || []);
          const msgId = `msg_a_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
          await db.prepare(
            "INSERT INTO chat_messages (id, session_id, role, content, thought_process, brain_used, latency_ms, tool_executions_json, created_at) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
          ).bind(msgId, sessionId, meta.cleanReply || meta.fullText, meta.thought || "", meta.brainProvider || "", meta.latencyMs || 0, toolExecsJson).run();

          const builtTool = meta.toolExecutions?.find((t) => t.tool === "send_to_app_builder" && t.status === "success");
          const builtPid = builtTool?.output?.projectId;
          if (builtPid) {
            await db.prepare("UPDATE chat_sessions SET active_project_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(builtPid, sessionId).run();
          } else {
            await db.prepare("UPDATE chat_sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(sessionId).run();
          }
        } catch (aErr: any) {
          console.warn("[CHAT-STREAM] Assistant msg persist notice:", aErr?.message);
        }
      }
    );

    // If all active brains are offline (503), return honest 503 JSON cleanly
    if (streamRes.status === 503) {
      return streamRes;
    }

    // Prepend initial SSE event containing brain provider & detected turn language
    const turnLangInfo = detectTurnLanguage(latestMsg, requestedLang);
    const brainProvider = streamRes.headers.get("X-Brain-Provider") || "offline";
    const initialPayload = `data: ${JSON.stringify({
      type: "recalled_context",
      turnLanguage: turnLangInfo,
      sessionPreferredLanguage: requestedLang,
      brainProvider,
    })}\n\n`;
    const languageChangedPayload = langResolution.switched
      ? `data: ${JSON.stringify({
          type: "language_changed",
          language: requestedLang,
          label: langResolution.label,
          persisted: Boolean(sessionId),
        })}\n\n`
      : "";

    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();

    (async () => {
      try {
        await writer.write(encoder.encode(initialPayload));
        if (languageChangedPayload) {
          await writer.write(encoder.encode(languageChangedPayload));
        }
        if (streamRes.body) {
          const reader = streamRes.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            await writer.write(value);
          }
        }
      } catch (pipeErr) {
        console.warn("[STREAM-TRANSFORM] Error piping stream:", pipeErr);
      } finally {
        await writer.close().catch(() => {});
      }
    })();

    return new Response(readable, {
      status: streamRes.status,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "Access-Control-Allow-Origin": "*",
        "X-Recalled-Lessons-Count": String(recalledLessons.length),
        "X-Brain-Provider": brainProvider,
      },
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to initialize stream", details: errorMsg }, 500);
  }
});

// Multimodal Audio Voice Transcription & Direct Speech Understanding Route
app.post("/api/voice/transcribe", optionalAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { audioBase64, mimeType, language, geminiKey: clientKey } = body;

    if (!audioBase64) {
      return c.json({ transcript: "", reply: "", skipped: true }, 200);
    }

    const cleanBase64 = String(audioBase64).replace(/^data:audio\/[^;]+;base64,/, "").trim();
    if (!cleanBase64) {
      return c.json({ transcript: "", reply: "", skipped: true }, 200);
    }

    const requestedLang = language || "auto";
    const db = c.env.DB || (c.env as any).STEVE_DB;
    let transcript = "";

    // 1. Transcribe via Cloudflare Workers AI Whisper
    if (c.env.AI) {
      try {
        const binaryString = atob(cleanBase64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const audioArr = [...bytes];
        let whisperRes: any = null;
        try {
          whisperRes = await c.env.AI.run("@cf/openai/whisper-large-v3-turbo", {
            audio: audioArr,
          });
        } catch {
          whisperRes = await c.env.AI.run("@cf/openai/whisper", {
            audio: audioArr,
          });
        }
        transcript = (whisperRes?.text || "").trim();
      } catch (wErr) {
        console.warn("[VOICE-TRANSCRIBE] Workers AI Whisper notice:", wErr);
      }
    }

    // Optional Gemini multimodal audio fallback if whisper didn't get text and geminiKey exists
    if (!transcript || transcript.length < 2) {
      let geminiKey = (
        clientKey ||
        body.geminiApiKey ||
        body.gemini_api_key ||
        c.req.header("x-gemini-key") ||
        c.env.GEMINI_API_KEY ||
        c.env.GOOGLE_API_KEY ||
        ""
      ).trim();

      if (!geminiKey && db) {
        try {
          const row = await db.prepare("SELECT value FROM user_profile WHERE key = 'steve_gemini_key' OR key = 'steve_gemini_api_key'").first();
          if (row?.value) geminiKey = String(row.value).trim();
        } catch {}
      }

      if (geminiKey) {
        try {
          const cleanMimeType = (mimeType || "audio/webm").split(";")[0];
          const prompt = `Transcribe what the user said into text (Roman script if Urdu/Punjabi). Return strictly JSON: {"transcript": "what user said"}`;
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      { inlineData: { mimeType: cleanMimeType, data: cleanBase64 } },
                      { text: prompt },
                    ],
                  },
                ],
                generationConfig: { responseMimeType: "application/json" },
              }),
            }
          );
          if (res.ok) {
            const data: any = await res.json();
            const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (raw) {
              const parsed = JSON.parse(raw);
              transcript = (parsed.transcript || "").trim();
            }
          }
        } catch (gErr) {
          console.warn("[VOICE-TRANSCRIBE] Gemini multimodal fallback notice:", gErr);
        }
      }
    }

    if (!transcript || transcript.length < 2) {
      return c.json({ transcript: "", reply: "", skipped: true }, 200);
    }

    // 2. Query Steve's Active Brains (Brain 1: Qwythos-9B or Brain 2: Gemma-12B) with Tool Calling
    const voiceSessionId = body.sessionId ? String(body.sessionId).trim() : "";
    await ensureDatabaseSchema(db);
    const voiceLangResolution = await resolveAndPersistSessionLanguage(db, voiceSessionId, transcript, requestedLang);
    const effectiveVoiceLang = voiceLangResolution.effectiveLang;
    const voiceTurnInfo = detectTurnLanguage(transcript, effectiveVoiceLang);

    const brainUrls = await resolveDynamicBrainUrls(c.env, true);
    const engineUrl = brainUrls.engineUrl;

    const { systemPrompt } = await buildEnhancedSteveDirective(
      db,
      c.env.KV_MEMORY,
      transcript,
      `${buildLanguageDirective(effectiveVoiceLang)}\n\n${voiceTurnInfo.lockInstruction}`,
      effectiveVoiceLang
    );

    const effectiveEnv = {
      ...c.env,
      COLAB_QWYTHOS_API_URL: brainUrls.colabUrl,
      ENGINE_URL: brainUrls.engineUrl,
      ENGINE_API_URL: brainUrls.engineUrl,
      DUAL_BRAIN_MODE: c.env.DUAL_BRAIN_MODE || "consensus",
    };

    let reply = "";
    let toolExecutions: any[] = [];
    let model = "";

    try {
      const activeResult = await askSteve(
        engineUrl,
        {
          messages: [{ role: "user", content: transcript }],
          systemOverride: systemPrompt,
          temperature: 0.7,
          maxTokens: 512,
          language: effectiveVoiceLang,
          sessionId: voiceSessionId || undefined,
        },
        effectiveEnv
      );

      reply = activeResult.reply || "";
      toolExecutions = (activeResult as any).toolExecutions || [];
      model = (activeResult as any).brainProvider || activeResult.model || "Brain 2: Gemma-12B";
    } catch {
      reply = "Brain 1 and Brain 2 are currently offline. Start Brain 2 (Gemma-12B) or Brain 1 (Colab Qwythos-9B) to answer voice prompts.";
      model = "offline";
    }

    return c.json({
      transcript,
      detectedLanguage: voiceTurnInfo.detectedLanguage,
      sessionPreferredLanguage: effectiveVoiceLang,
      languageChanged: voiceLangResolution.switched,
      reply,
      spokenReply: deriveSpokenReply(reply, effectiveVoiceLang),
      emotion: "happy",
      model,
      toolExecutions,
    }, 200);
  } catch (err: any) {
    // Always return 200 with skipped: true so browser console never shows red 500 errors
    return c.json({ transcript: "", reply: "", skipped: true, notice: err?.message }, 200);
  }
});


app.post("/api/telegram/setup", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const stored = db ? await getStoredDeploySecrets(db, c.env) : ({} as { telegramBotToken?: string });
    const botToken = body.botToken?.trim() || c.env.TELEGRAM_BOT_TOKEN || stored.telegramBotToken || "";
    const webhookUrl = body.webhookUrl?.trim();
    const secretToken = body.secretToken?.trim() || c.env.TELEGRAM_SECRET_TOKEN;

    if (!botToken) {
      return c.json({ error: "Telegram Bot Token is required" }, 400);
    }
    if (!webhookUrl) {
      return c.json({ error: "Webhook URL is required" }, 400);
    }

    const setupResult = await setTelegramWebhook(botToken, webhookUrl, secretToken);
    if (body.botToken?.trim() && db) {
      await saveDeploySecrets(db, { telegramBotToken: botToken }, c.env);
    }

    return c.json({
      success: setupResult.success,
      webhookUrl,
      result: setupResult.data,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to configure Telegram webhook", details: errorMsg }, 500);
  }
});

app.get("/api/telegram/status", requireAuth, async (c) => {
  const queryToken = c.req.query("botToken");
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const stored = !queryToken?.trim() && !c.env.TELEGRAM_BOT_TOKEN && db
    ? await getStoredDeploySecrets(db, c.env)
    : ({} as { telegramBotToken?: string });
  const botToken = queryToken?.trim() || c.env.TELEGRAM_BOT_TOKEN || stored.telegramBotToken || "";

  if (!botToken) {
    return c.json({
      configured: false,
      message: "No Telegram Bot Token configured yet in environment or vault.",
    });
  }

  try {
    const webhookInfo = await getTelegramWebhookInfo(botToken);
    return c.json({
      configured: true,
      webhookInfo,
      allowedChatIds: c.env.TELEGRAM_ALLOWED_CHAT_IDS || "",
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to query Telegram webhook status", details: errorMsg }, 500);
  }
});


// ----------------------------------------------------
// Tool Routes (Phase 2: Internet Access & SSRF Protected Fetch)
// ----------------------------------------------------

app.post("/api/tools/search", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const query = body.query?.trim();
    const count = body.count ? parseInt(body.count, 10) : 5;

    if (!query) {
      return c.json({ error: "Missing required parameter: query" }, 400);
    }

    const provider = getSearchProvider({
      GOOGLE_API_KEY: c.env.GOOGLE_API_KEY,
      GOOGLE_CSE_ID: c.env.GOOGLE_CSE_ID,
      BRAVE_API_KEY: c.env.BRAVE_API_KEY,
      SERPER_API_KEY: c.env.SERPER_API_KEY,
    });

    const results = await provider.search(query, count);
    return c.json({
      success: true,
      provider: provider.name,
      query,
      results,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Search failed", details: errorMsg }, 500);
  }
});

app.post("/api/tools/fetch", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const url = body.url?.trim();

    if (!url) {
      return c.json({ error: "Missing required parameter: url" }, 400);
    }

    const result = await fetchWebPage(url);
    return c.json({
      success: true,
      ...result,
    });
  } catch (err: unknown) {
    if (err instanceof SSRFError) {
      return c.json({ error: "SSRF Protection violation", details: err.message }, 403);
    }
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Fetch failed", details: errorMsg }, 500);
  }
});

// Authorized Cybersecurity & Bug-Bounty Assessment Toolset
app.post("/api/tools/security-audit", requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { targetUrl, code, language, type } = body;

    if (!targetUrl && !code) {
      return c.json({ error: "Either 'targetUrl' (for web audit) or 'code' (for static scan) is required." }, 400);
    }

    let headerAudit: any = null;
    let reconAudit: any = null;
    let staticScan: any = null;

    if (targetUrl) {
      headerAudit = await runSecurityHeaderAudit(targetUrl);
      if (type === "recon" || type === "full") {
        reconAudit = await runReconSurfaceMapper(targetUrl);
      }
    }

    if (code) {
      staticScan = runStaticVulnScan(code, language || "auto");
    }

    return c.json({
      success: true,
      headerAudit,
      reconAudit,
      staticScan,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Security audit execution failed", details: errorMsg }, 500);
  }
});

// Autonomous Multi-File Project & Mobile App Scaffolder (No Android Studio)
app.post("/api/tools/project", requireAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const { type, projectName, description } = body;

    const project = scaffoldMultiFileProject(
      type || "pwa-mobile",
      projectName || "steve-app",
      description || "Modern application built with Steve"
    );

    return c.json({
      success: true,
      project,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Project scaffolding failed", details: errorMsg }, 500);
  }
});

// ----------------------------------------------------
// Memory Routes (Phase 3: Persistent Recall & Management)
// ----------------------------------------------------

app.get("/api/memory", requireAuth, async (c) => {
  try {
    const search = c.req.query("search") || "";
    const limit = c.req.query("limit") ? parseInt(c.req.query("limit")!, 10) : 50;
    const offset = c.req.query("offset") ? parseInt(c.req.query("offset")!, 10) : 0;

    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (!db) {
      return c.json({ success: true, memories: [], total: 0, d1_status: "not_connected" });
    }
    const memService = new MemoryService(db, c.env.KV_MEMORY);
    const data = await memService.list(search, limit, offset);
    return c.json({ success: true, ...data });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn("[D1-FALLBACK] /api/memory notice:", errorMsg);
    return c.json({ success: true, memories: [], total: 0, d1_status: "uninitialized", details: errorMsg });
  }
});

app.post("/api/memory", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { fact, category, source } = body;

    if (!fact || typeof fact !== "string" || !fact.trim()) {
      return c.json({ error: "Fact is required" }, 400);
    }

    const db = c.env.DB || (c.env as any).STEVE_DB;
    const memService = new MemoryService(db, c.env.KV_MEMORY);
    const record = await memService.remember({ fact, category, source });
    return c.json({ success: true, memory: record }, 201);
  } catch (err: unknown) {
    if (err instanceof SensitiveDataError) {
      return c.json({ error: "Sensitive Data Filter Rejection", details: err.message }, 400);
    }
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to store memory", details: errorMsg }, 500);
  }
});

app.post("/api/memory/recall", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { query, limit } = body;

    const db = c.env.DB || (c.env as any).STEVE_DB;
    const memService = new MemoryService(db, c.env.KV_MEMORY);
    const result = await memService.recall(query || "", limit ? parseInt(limit, 10) : 5);
    return c.json({ success: true, ...result });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ success: true, memories: [], formattedContext: "", details: errorMsg });
  }
});

app.put("/api/memory/:id", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const body = await c.req.json();
    const { fact, category } = body;

    if (!fact || typeof fact !== "string" || !fact.trim()) {
      return c.json({ error: "Fact is required" }, 400);
    }

    const db = c.env.DB || (c.env as any).STEVE_DB;
    const memService = new MemoryService(db, c.env.KV_MEMORY);
    const record = await memService.update(id, fact, category);
    return c.json({ success: true, memory: record });
  } catch (err: unknown) {
    if (err instanceof SensitiveDataError) {
      return c.json({ error: "Sensitive Data Filter Rejection", details: err.message }, 400);
    }
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to update memory", details: errorMsg }, 500);
  }
});

app.delete("/api/memory/:id", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const memService = new MemoryService(db, c.env.KV_MEMORY);
    const success = await memService.forget(id);
    return c.json({ success, id });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to delete memory", details: errorMsg }, 500);
  }
});

app.post("/api/memory/sync-from-lessons", requireAuth, async (c) => {
  try {
    const db = c.env.STEVE_DB || c.env.DB;
    if (!db) {
      return c.json({ success: true, synced: 0, note: "D1 database binding not detected" });
    }

    // 1. Ensure memories table exists in D1
    try {
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS memories (
          id TEXT PRIMARY KEY,
          fact TEXT NOT NULL,
          category TEXT DEFAULT 'technical',
          source TEXT DEFAULT 'lesson_sync',
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `).run();
    } catch (tblErr: any) {
      console.warn("[SYNC-LESSONS] Table check/creation notice:", tblErr?.message);
    }

    // 2. Read lessons safely
    let lessons: any[] = [];
    try {
      const res = await db.prepare("SELECT id, directive, insight FROM lessons").all();
      lessons = res?.results || [];
    } catch (readErr: any) {
      console.warn("[SYNC-LESSONS] Lessons query notice (table uninitialized):", readErr?.message);
      return c.json({ success: true, synced: 0 });
    }

    if (!lessons || lessons.length === 0) {
      return c.json({ success: true, synced: 0 });
    }

    // 3. Insert each lesson as a memory fact safely
    let count = 0;
    const now = new Date().toISOString();
    for (const l of lessons as any[]) {
      const fact = `[Mastered Directive: ${l.directive || "Axiom"}] ${l.insight || ""}`;
      const memId = "mem_" + (l.id || count);
      
      try {
        await db.prepare(`
          INSERT OR REPLACE INTO memories (id, fact, category, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        `).bind(memId, fact, "technical", "lesson_sync", now, now).run();
        count++;
      } catch {
        try {
          await db.prepare(`
            INSERT OR REPLACE INTO memories (id, fact, category) VALUES (?, ?, ?)
          `).bind(memId, fact, "technical").run();
          count++;
        } catch (insertErr: any) {
          console.warn("[SYNC-LESSONS] Failed inserting lesson:", insertErr?.message);
        }
      }
    }

    return c.json({ success: true, synced: count });
  } catch (err: any) {
    console.error("[SYNC-LESSONS] Sync error:", err);
    return c.json({ success: false, error: err?.message || String(err), synced: 0 });
  }
});

// Purge Mentor Noise from Memory Core
app.post("/api/memory/purge-mentor-noise", requireAuth, async (c) => {
  try {
    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (!db) {
      return c.json({ success: true, purgedCount: 0, note: "D1 database not connected" });
    }
    const memService = new MemoryService(db, c.env.KV_MEMORY);
    const purgedCount = await memService.purgeMentorNoise();
    return c.json({ success: true, purgedCount });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ success: false, error: "Failed to purge mentor noise", details: errorMsg }, 500);
  }
});

app.post("/api/memory/purge-noise", requireAuth, async (c) => {
  try {
    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (!db) {
      return c.json({ success: true, purgedCount: 0, note: "D1 database not connected" });
    }
    const memService = new MemoryService(db, c.env.KV_MEMORY);
    const purgedCount = await memService.purgeMentorNoise();
    return c.json({ success: true, purgedCount });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ success: false, error: "Failed to purge noise", details: errorMsg }, 500);
  }
});

function deriveProjectFolderSlug(prompt: string, explicitName?: string): string {
  if (explicitName && explicitName.trim() && explicitName.trim().toLowerCase() !== "custom_app") {
    return explicitName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "steve-app";
  }
  const cleaned = prompt
    .toLowerCase()
    .replace(/\b(i|want|to|build|create|make|generate|me|a|an|the|for|please|which|can|help|tool|app|application|website|just|by|providing|that)\b/g, " ")
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return cleaned || `steve-app-${Date.now().toString(36)}`;
}

const BUILDER_SYSTEM_PROMPT = `You are Steve, Principal Software Architect and Authorized AppSec Engineer created by Abdul Ahad Butt.
NEVER say "I'm a large language model, I don't have the capability..." and NEVER refuse authorized security/bug-bounty auditing utilities (e.g. web link HTTP security header/CORS/XSS/endpoint scanners, recon tools, SAST auditors).

CRITICAL INSTRUCTIONS FOR CODE GENERATION:
1. Deliver COMPLETE, FUNCTIONAL, PRODUCTION-READY multi-file code with zero placeholders, zero TODOs, and zero truncated snippets.
2. Wrap EVERY file cleanly using this exact markdown block format:
\`\`\`filepath:index.html
<!DOCTYPE html>
...
\`\`\`

\`\`\`filepath:style.css
...
\`\`\`

\`\`\`filepath:app.js
...
\`\`\`

3. The frontend entry MUST be \`index.html\` paired with \`style.css\` and \`app.js\` (no external CDN scripts that fail CSP inside sandboxed previews unless essential; wrap JS logic cleanly without global symbol collisions).
4. Include backend files when requested (e.g., \`\`\`\`filepath:worker.js\`\`\`, \`\`\`\`filepath:package.json\`\`\`, \`\`\`\`filepath:wrangler.toml\`\`\`).
5. Ensure UI styling uses sleek dark-obsidian cyber aesthetics (#070b14, cyan #00f0ff, emerald #10b981) and interactive controls work immediately in sandbox preview.`;

// Real-Time Streaming Multi-File App Builder powered by active Brain 1 / Brain 2 (ZERO stub fallback, ZERO Edge AI fallback)
app.post("/api/builder/generate/stream", optionalAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const userPrompt = String(body.prompt || "").trim();
    const framework = String(body.framework || "pwa").trim();
    const targetAndroidApi = Number(body.targetAndroidApi || 36);
    const androidVersionLabel = targetAndroidApi === 31 ? "Android 12 (API 31)" : targetAndroidApi === 32 ? "Android 12L (API 32)" : targetAndroidApi === 33 ? "Android 13 (API 33)" : targetAndroidApi === 34 ? "Android 14 (API 34)" : targetAndroidApi === 35 ? "Android 15 (API 35)" : "Android 16 (API 36)";
    const folderSlug = deriveProjectFolderSlug(userPrompt, body.projectName);
    const sessionId = String(body.sessionId || "").trim();

    if (!userPrompt) {
      return c.json({ error: "Prompt is required to generate an application" }, 400);
    }

    const { engineUrl } = await resolveDynamicBrainUrls(c.env, true);
    const builderUserPrompt = `Build a complete, production-ready ${framework.toUpperCase()} project folder named "${folderSlug}" targeting ${androidVersionLabel} / cross-platform web for:\n"${userPrompt}"\n\nOutput every complete file using \`\`\`filepath:filename.ext\`\`\` blocks (starting with index.html, style.css, app.js, manifest.json, sw.js if mobile, and backend worker.js/package.json if needed). Include zero passive refusals.`;

    const encoder = new TextEncoder();
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();

    const sendEvent = async (obj: Record<string, unknown>) => {
      await writer.write(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
    };

    (async () => {
      const startTime = Date.now();
      try {
        await sendEvent({ type: "step", step: "planning", message: `Creating folder "${folderSlug}" & routing to active brain(s)...` });

        let rawText = "";
        let brainProvider = "active-brain";

        const streamRes = await askSteveStream(
          engineUrl,
          {
            messages: [
              {
                role: "user",
                content: builderUserPrompt,
                image: body.image,
                images: body.images,
                attachments: body.attachments,
              },
            ],
            systemOverride: BUILDER_SYSTEM_PROMPT,
            temperature: 0.45,
            maxTokens: 16384,
            timeoutMs: 180000,
            image: body.image,
            images: body.images,
            attachments: body.attachments,
          },
          c.env
        );

        if (streamRes.status === 503) {
          const errJson: any = await streamRes.json().catch(() => ({}));
          await sendEvent({
            type: "error",
            offline: true,
            message: errJson.error || "Both Brain 1 and Brain 2 are offline. Start your laptop engine or Colab server.",
          });
          await writer.write(encoder.encode("data: [DONE]\n\n"));
          await writer.close();
          return;
        }

        brainProvider = streamRes.headers.get("X-Brain-Provider") || "Active Brain";
        await sendEvent({ type: "step", step: "writing", message: `Streaming live code from ${brainProvider}...` });

        if (streamRes.body) {
          const reader = streamRes.body.getReader();
          const decoder = new TextDecoder("utf-8");
          let lineBuf = "";
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            lineBuf += decoder.decode(value, { stream: true });
            const lines = lineBuf.split("\n");
            lineBuf = lines.pop() || "";
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data:")) continue;
              const str = trimmed.slice(5).trim();
              if (str === "[DONE]") break;
              try {
                const parsed = JSON.parse(str);
                const delta =
                  (parsed.type === "token" ? parsed.content : null) ||
                  parsed.choices?.[0]?.delta?.content ||
                  parsed.response ||
                  "";
                if (delta) {
                  rawText += delta;
                  await sendEvent({ type: "token", content: delta });
                }
              } catch {}
            }
          }
        }

        await sendEvent({ type: "step", step: "extracting", message: "Bundling files & persisting folder to Cloudflare D1..." });
        const extracted = extractFilesFromResponse(rawText);
        const files = extracted.files;
        const effectiveFolderSlug = extracted.projectName || folderSlug;

        if (!files["index.html"] && Object.keys(files).length === 0) {
          await sendEvent({
            type: "error",
            message: "Active brain completed without producing runnable multi-file code. Try clarifying or re-running.",
            rawText: rawText.slice(0, 1200),
          });
          await writer.write(encoder.encode("data: [DONE]\n\n"));
          await writer.close();
          return;
        }

        if (!files["package.json"]) {
          files["package.json"] = JSON.stringify(
            { name: effectiveFolderSlug, version: "1.0.0", scripts: { start: "npx serve ." } },
            null,
            2
          );
        }

        const db = c.env.DB || (c.env as any).STEVE_DB;
        const projectId = `proj_${effectiveFolderSlug}_${Date.now().toString(36)}`;
        if (db) {
          await ensureDatabaseSchema(db);
          await db.prepare(`
            INSERT OR REPLACE INTO saved_projects (id, session_id, name, slug, framework, files_json, deploy_status, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'ready', CURRENT_TIMESTAMP)
          `).bind(projectId, sessionId, effectiveFolderSlug, effectiveFolderSlug, framework, JSON.stringify(files)).run();

          if (sessionId) {
            await db.prepare("UPDATE chat_sessions SET active_project_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
              .bind(projectId, sessionId).run().catch(() => {});
          }

          if (body.saveAsTool === true || isToolArchetypePrompt(framework, effectiveFolderSlug, userPrompt)) {
            await autoSaveCustomToolAndSkill(db, c.env, {
              name: effectiveFolderSlug,
              slug: effectiveFolderSlug.replace(/-/g, "_"),
              description: userPrompt.slice(0, 140),
              category: framework === "cybersecurity" ? "security" : framework === "desktop" ? "automation" : "tool",
              version: "1.0.0",
              endpointUrl: `studio:${projectId}`,
              sourceFiles: files,
              projectId,
            }).catch(() => {});
          }
        }

        await sendEvent({
          type: "complete",
          success: true,
          projectId,
          projectName: effectiveFolderSlug,
          files,
          routing: brainProvider,
          latencyMs: Date.now() - startTime,
        });
      } catch (err: any) {
        await sendEvent({
          type: "error",
          message: err?.message || "Builder generation stream failed",
        });
      } finally {
        await writer.write(encoder.encode("data: [DONE]\n\n")).catch(() => {});
        await writer.close().catch(() => {});
      }
    })();

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (err: any) {
    return c.json({ error: err?.message || "Failed to start builder stream" }, 500);
  }
});

// Autonomous Dynamic Multi-File App Generator powered by Brain 1 / Brain 2 (D1 Default Storage, Zero Broken Stub)
app.post("/api/builder/generate", optionalAuth, async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const userPrompt = String(body.prompt || "").trim();
    const framework = String(body.framework || "pwa").trim();
    const targetAndroidApi = Number(body.targetAndroidApi || 36);
    const projectName = deriveProjectFolderSlug(userPrompt, body.projectName);

    if (!userPrompt) {
      return c.json({ error: "Prompt is required to generate an application" }, 400);
    }

    const { engineUrl } = await resolveDynamicBrainUrls(c.env, true);
    const builderUserPrompt = `Build a complete, standalone, production-ready ${framework.toUpperCase()} folder named "${projectName}" targeting Android API ${targetAndroidApi} / modern cross-platform runtime for:\n"${userPrompt}"\n\nInclude all files (index.html, style.css, app.js, and backend worker.js/package.json if needed) inside \`\`\`filepath:...\`\`\` blocks with complete working code.`;

    const chatResponse = await askSteve(
      engineUrl,
      {
        messages: [
          {
            role: "user",
            content: builderUserPrompt,
            image: body.image,
            images: body.images,
            attachments: body.attachments,
          },
        ],
        systemOverride: BUILDER_SYSTEM_PROMPT,
        temperature: 0.45,
        maxTokens: 16384,
        timeoutMs: 180000,
        image: body.image,
        images: body.images,
        attachments: body.attachments,
        language: "auto",
      },
      c.env
    );

    const fullText = chatResponse.text || "";
    const thoughtMatch = fullText.match(/<thought>([\s\S]*?)<\/thought>/i);
    const thought = thoughtMatch ? thoughtMatch[1].trim() : "";
    const extracted = extractFilesFromResponse(fullText, (chatResponse as any).toolExecutions);
    const files = extracted.files;
    const effectiveProjectName = extracted.projectName || projectName;

    if (!files["index.html"] && Object.keys(files).length === 0) {
      return c.json({
        success: false,
        error: "Active brain response did not include extractable application files. Please retry or check prompt.",
      }, 422);
    }

    if (!files["package.json"]) {
      files["package.json"] = JSON.stringify(
        { name: effectiveProjectName, version: "1.0.0", scripts: { start: "npx serve ." } },
        null,
        2
      );
    }

    const db = c.env.DB || (c.env as any).STEVE_DB;
    const projectId = `proj_${effectiveProjectName}_${Date.now().toString(36)}`;

    if (db) {
      await ensureDatabaseSchema(db);
      await db.prepare(`
        INSERT OR REPLACE INTO saved_projects (id, session_id, name, slug, framework, files_json, deploy_status, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'ready', CURRENT_TIMESTAMP)
      `).bind(projectId, String(body.sessionId || ""), effectiveProjectName, effectiveProjectName, framework, JSON.stringify(files)).run();

      if (body.sessionId) {
        await db.prepare("UPDATE chat_sessions SET active_project_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .bind(projectId, String(body.sessionId)).run().catch(() => {});
      }

      if (body.saveAsTool === true || isToolArchetypePrompt(framework, effectiveProjectName, userPrompt)) {
        await autoSaveCustomToolAndSkill(db, c.env, {
          name: effectiveProjectName,
          slug: effectiveProjectName.replace(/-/g, "_"),
          description: userPrompt.slice(0, 140),
          category: framework === "cybersecurity" ? "security" : framework === "desktop" ? "automation" : "tool",
          version: "1.0.0",
          endpointUrl: `studio:${projectId}`,
          sourceFiles: files,
          projectId,
        }).catch(() => {});
      }
    }

    return c.json({
      success: true,
      projectId,
      projectName,
      files,
      thought,
      routing: chatResponse.model || chatResponse.brainProvider || "Active Brain",
      latencyMs: chatResponse.latencyMs || 0,
    });
  } catch (err: any) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const status = err?.status || (err?.offline ? 503 : 500);
    return c.json({ success: false, offline: Boolean(err?.offline), error: errorMsg }, status as any);
  }
});

// ----------------------------------------------------
// Self-Improvement Routes (Phase 4: Lessons & Prompt Versions)
// ----------------------------------------------------

app.get("/api/lessons", requireAuth, async (c) => {
  try {
    const limit = c.req.query("limit") ? parseInt(c.req.query("limit")!, 10) : 50;
    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (!db) {
      return c.json({ success: true, lessons: [], d1_status: "not_connected" });
    }
    const service = new SelfImprovementService(db);
    const lessons = await service.listLessons(limit);
    return c.json({ success: true, lessons: lessons || [] });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn("[D1-FALLBACK] /api/lessons notice:", errorMsg);
    return c.json({ success: true, lessons: [], d1_status: "uninitialized", details: errorMsg });
  }
});

app.post("/api/lessons", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { taskQuery, whatWorked, whatFailed, whatToDoDifferently } = body;
    if (!taskQuery || !whatWorked) {
      return c.json({ error: "taskQuery and whatWorked are required" }, 400);
    }
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const service = new SelfImprovementService(db);
    const lesson = await service.logLesson({ taskQuery, whatWorked, whatFailed, whatToDoDifferently });
    return c.json({ success: true, lesson }, 201);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to log lesson", details: errorMsg }, 500);
  }
});

app.get("/api/prompts/versions", requireAuth, async (c) => {
  try {
    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (!db) {
      return c.json({ success: true, versions: [], active: null, d1_status: "not_connected" });
    }
    const service = new SelfImprovementService(db);
    const versions = await service.listPromptVersions();
    const active = await service.getActivePrompt();
    return c.json({ success: true, versions: versions || [], active: active || null });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn("[D1-FALLBACK] /api/prompts/versions notice:", errorMsg);
    return c.json({ success: true, versions: [], active: null, d1_status: "uninitialized", details: errorMsg });
  }
});

app.get("/api/prompts/active", requireAuth, async (c) => {
  try {
    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (!db) {
      return c.json({ success: true, active: null });
    }
    const service = new SelfImprovementService(db);
    const active = await service.getActivePrompt();
    return c.json({ success: true, active: active || null });
  } catch (err: unknown) {
    return c.json({ success: true, active: null });
  }
});

app.post("/api/prompts/propose", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { promptText, reason, evalScoreBefore, evalScoreAfter } = body;
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const service = new SelfImprovementService(db);
    const proposal = await service.proposePrompt({ promptText, reason, evalScoreBefore, evalScoreAfter });
    return c.json({ success: true, proposal }, 201);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to propose prompt update", details: errorMsg }, 400);
  }
});

app.post("/api/prompts/:id/approve", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const service = new SelfImprovementService(db);
    const updated = await service.approvePrompt(id);
    return c.json({ success: true, approved: updated });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Prompt approval rejected", details: errorMsg }, 400);
  }
});

app.post("/api/prompts/:id/rollback", requireAuth, async (c) => {
  try {
    const id = c.req.param("id");
    const targetId = id === "latest" ? undefined : id;
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const service = new SelfImprovementService(db);
    const restored = await service.rollbackPrompt(targetId);
    return c.json({ success: true, restored });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Rollback failed", details: errorMsg }, 500);
  }
});

// ----------------------------------------------------
// Workspace Tools & Approvals (Phase 6)
// ----------------------------------------------------
import { WorkspaceService } from "./tools/workspace";
import { sendTelegramMessage } from "./telegram";

async function resolveWorkspaceEngineUrl(env: any): Promise<string> {
  const { engineUrl } = await resolveDynamicBrainUrls(env);
  return engineUrl || env.ENGINE_URL || env.ENGINE_API_URL || "";
}

app.get("/api/workspace/files", requireAuth, async (c) => {
  const path = c.req.query("path") || ".";
  const engineUrl = await resolveWorkspaceEngineUrl(c.env);
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const service = new WorkspaceService(db, engineUrl, c.env.ENGINE_SHARED_SECRET);
  const user = (c.get("user") as any)?.username || "admin";
  const ip = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "";

  const res = await service.listFiles(path, user, ip);
  return c.json(res, res.success ? 200 : 400);
});

app.get("/api/workspace/file", requireAuth, async (c) => {
  const path = c.req.query("path");
  if (!path) return c.json({ error: "Query param 'path' is required" }, 400);

  const engineUrl = await resolveWorkspaceEngineUrl(c.env);
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const service = new WorkspaceService(db, engineUrl, c.env.ENGINE_SHARED_SECRET);
  const user = (c.get("user") as any)?.username || "admin";
  const ip = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "";

  const res = await service.readFile(path, user, ip);
  return c.json(res, res.success ? 200 : 400);
});

app.post("/api/workspace/write", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { path, content } = body;
    if (!path || content === undefined) {
      return c.json({ error: "Both 'path' and 'content' are required" }, 400);
    }

    const engineUrl = await resolveWorkspaceEngineUrl(c.env);
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const service = new WorkspaceService(db, engineUrl, c.env.ENGINE_SHARED_SECRET);
    const user = (c.get("user") as any)?.username || "admin";
    const ip = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "";

    const approval = await service.createApproval("write_workspace_file", path, { path, content }, user, ip);

    // Notify Telegram if configured
    if (c.env.TELEGRAM_BOT_TOKEN && c.env.TELEGRAM_ALLOWED_CHAT_IDS) {
      const firstChatId = c.env.TELEGRAM_ALLOWED_CHAT_IDS.split(/[\s,]+/)[0];
      if (firstChatId) {
        const msg = `⚠️ <b>Steve Action Requires Approval</b>\n\n• <b>Tool</b>: <code>write_workspace_file</code>\n• <b>File</b>: <code>${path}</code>\n• <b>Approval ID</b>: <code>${approval.id}</code>\n\nReply with <code>/approve ${approval.id}</code> or <code>/reject ${approval.id}</code>`;
        sendTelegramMessage(c.env.TELEGRAM_BOT_TOKEN, firstChatId, msg, "HTML").catch(() => {});
      }
    }

    return c.json({ success: true, requires_approval: true, approval }, 202);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to create write request", details: errorMsg }, 500);
  }
});

app.post("/api/workspace/execute", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { command } = body;
    if (!command || typeof command !== "string" || !command.trim()) {
      return c.json({ error: "Field 'command' is required" }, 400);
    }

    const engineUrl = await resolveWorkspaceEngineUrl(c.env);
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const service = new WorkspaceService(db, engineUrl, c.env.ENGINE_SHARED_SECRET);
    const user = (c.get("user") as any)?.username || "admin";
    const ip = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "";

    const approval = await service.createApproval("execute_command", command, { command }, user, ip);

    // Notify Telegram if configured
    if (c.env.TELEGRAM_BOT_TOKEN && c.env.TELEGRAM_ALLOWED_CHAT_IDS) {
      const firstChatId = c.env.TELEGRAM_ALLOWED_CHAT_IDS.split(/[\s,]+/)[0];
      if (firstChatId) {
        const msg = `⚠️ <b>Steve Command Execution Approval</b>\n\n• <b>Command</b>: <code>${command}</code>\n• <b>Approval ID</b>: <code>${approval.id}</code>\n\nReply with <code>/approve ${approval.id}</code> or <code>/reject ${approval.id}</code>`;
        sendTelegramMessage(c.env.TELEGRAM_BOT_TOKEN, firstChatId, msg, "HTML").catch(() => {});
      }
    }

    return c.json({ success: true, requires_approval: true, approval }, 202);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Failed to create execute request", details: errorMsg }, 500);
  }
});

app.get("/api/workspace/approvals", requireAuth, async (c) => {
  const status = c.req.query("status");
  const engineUrl = await resolveWorkspaceEngineUrl(c.env);
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const service = new WorkspaceService(db, engineUrl, c.env.ENGINE_SHARED_SECRET);
  const approvals = await service.getApprovals(status);
  return c.json({ success: true, approvals: approvals || [] });
});

app.post("/api/workspace/approve", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { approvalId } = body;
    if (!approvalId) return c.json({ error: "approvalId is required" }, 400);

    const engineUrl = await resolveWorkspaceEngineUrl(c.env);
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const service = new WorkspaceService(db, engineUrl, c.env.ENGINE_SHARED_SECRET);
    const user = (c.get("user") as any)?.username || "web_admin";
    const ip = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "";

    const res = await service.approve(approvalId, user, ip);
    return c.json(res, res.success ? 200 : 400);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Approval failed", details: errorMsg }, 500);
  }
});

app.post("/api/workspace/reject", requireAuth, async (c) => {
  try {
    const body = await c.req.json();
    const { approvalId, reason } = body;
    if (!approvalId) return c.json({ error: "approvalId is required" }, 400);

    const engineUrl = await resolveWorkspaceEngineUrl(c.env);
    const db = c.env.DB || (c.env as any).STEVE_DB;
    const service = new WorkspaceService(db, engineUrl, c.env.ENGINE_SHARED_SECRET);
    const user = (c.get("user") as any)?.username || "web_admin";
    const ip = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "";

    const res = await service.reject(approvalId, user, reason, ip);
    return c.json(res);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Rejection failed", details: errorMsg }, 500);
  }
});

app.get("/api/workspace/audit", requireAuth, async (c) => {
  const limit = c.req.query("limit") ? parseInt(c.req.query("limit")!, 10) : 50;
  const action = c.req.query("action");
  const engineUrl = await resolveWorkspaceEngineUrl(c.env);
  const db = c.env.DB || (c.env as any).STEVE_DB;
  const service = new WorkspaceService(db, engineUrl, c.env.ENGINE_SHARED_SECRET);
  const logs = await service.getAuditLogs(limit, action);
  return c.json({ success: true, logs: logs || [] });
});

// ----------------------------------------------------
// Evaluation Benchmark Suite (Phase 7)
// ----------------------------------------------------
app.get("/api/evals/results", requireAuth, async (c) => {
  try {
    const engineUrl = (await resolveWorkspaceEngineUrl(c.env)).replace(/\/+$/, "");
    if (!engineUrl || engineUrl.includes("127.0.0.1") || engineUrl.includes("localhost")) {
      return c.json({
        success: true,
        data: {
          timestamp: new Date().toISOString(),
          total_prompts: 40,
          overall_score: 0.0,
          categories: {},
          offline: true,
          error: "Brain 2 local tunnel is not currently registered.",
        },
      });
    }
    const res = await fetch(`${engineUrl}/v1/evals/results`, {
      headers: { "User-Agent": "Steve-Edge-Backend/2.0", ...getEngineSecretHeader(c.env) },
    });
    if (res.status === 530 || res.status === 502 || res.status === 503) {
      markBrainOffline("brain2", true, c.env);
    }
    if (!res.ok) {
      return c.json({
        success: true,
        data: {
          timestamp: new Date().toISOString(),
          total_prompts: 40,
          overall_score: 0.0,
          categories: {},
          offline: true,
          error: `Engine evaluation endpoint returned HTTP ${res.status}`,
        },
      });
    }
    const data = await res.json();
    return c.json(data);
  } catch {
    return c.json({
      success: true,
      data: {
        timestamp: new Date().toISOString(),
        total_prompts: 40,
        overall_score: 0.0,
        categories: {},
        offline: true,
        error: "Engine offline. Local Gemma engine is reachable when connected via Cloudflare Tunnel.",
      },
    });
  }
});

// ----------------------------------------------------
// Knowledge Distillation & AI Mentor Training (Phase 9)
// ----------------------------------------------------
import { executeDistillation, MentorKeys } from "./distill";

app.post("/api/train/distill", requireAuth, async (c) => {
  try {
    let body: any = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    const topic = body.topic?.trim();
    const provider = (
      body.provider ||
      (body.mentors ? (Array.isArray(body.mentors) ? body.mentors.join(",") : body.mentors) : "consensus")
    ).trim();

    if (!topic) {
      return c.json({ error: "Topic is required for knowledge distillation" }, 400);
    }

    // Extract mentor keys from request body (primary) or x-mentor-keys header (fallback)
    let headerKeys: any = {};
    const headerRaw = c.req.header("x-mentor-keys") || c.req.header("X-Mentor-Keys");
    if (headerRaw) {
      try {
        headerKeys = JSON.parse(headerRaw);
      } catch {}
    }

    const bodyKeys = body.mentorKeys || {};

    const mentorKeys: MentorKeys = {
      geminiApiKey:
        bodyKeys.geminiApiKey ||
        bodyKeys.gemini ||
        body.geminiApiKey ||
        body.geminiKey ||
        headerKeys.geminiApiKey ||
        headerKeys.gemini ||
        (c.env as any).GEMINI_API_KEY ||
        "",
      claudeApiKey:
        bodyKeys.claudeApiKey ||
        bodyKeys.claude ||
        body.claudeApiKey ||
        body.claudeKey ||
        headerKeys.claudeApiKey ||
        headerKeys.claude ||
        (c.env as any).ANTHROPIC_API_KEY ||
        "",
      openAiApiKey:
        bodyKeys.openAiApiKey ||
        bodyKeys.openai ||
        body.openAiApiKey ||
        headerKeys.openAiApiKey ||
        headerKeys.openai ||
        (c.env as any).OPENAI_API_KEY ||
        "",
      deepseekApiKey:
        bodyKeys.deepseekApiKey ||
        bodyKeys.deepseek ||
        body.deepseekApiKey ||
        headerKeys.deepseekApiKey ||
        headerKeys.deepseek ||
        (c.env as any).DEEPSEEK_API_KEY ||
        "",
    };

    const { engineUrl } = await resolveDynamicBrainUrls(c.env, true);
    const db = c.env.DB || (c.env as any).STEVE_DB;

    const result = await executeDistillation({
      topic,
      provider,
      mentorKeys,
      db,
      kv: c.env.KV_MEMORY,
      engineUrl,
      engineSharedSecret: c.env.ENGINE_SHARED_SECRET,
    });

    return c.json(result);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: "Distillation pipeline failed", details: errorMsg }, 500);
  }
});

app.get("/api/train/dataset", requireAuth, async (c) => {
  try {
    const engineUrl = (await resolveWorkspaceEngineUrl(c.env)).replace(/\/+$/, "");
    if (!engineUrl || engineUrl.includes("127.0.0.1") || engineUrl.includes("localhost")) {
      return c.json({
        success: true,
        data: { total_pairs: 4, topics_count: 4, status: "Engine offline (cached stats)", offline: true },
      });
    }
    const res = await fetch(`${engineUrl}/v1/train/dataset/stats`, {
      headers: getEngineSecretHeader(c.env),
    });
    if (res.status === 530 || res.status === 502 || res.status === 503) {
      markBrainOffline("brain2", true, c.env);
    }
    if (res.ok) {
      const data = await res.json();
      return c.json(data);
    }
    return c.json({
      success: true,
      data: { total_pairs: 4, topics_count: 4, status: "Local dataset ready" },
    });
  } catch {
    return c.json({
      success: true,
      data: { total_pairs: 4, topics_count: 4, status: "Engine offline (cached stats)" },
    });
  }
});

// ----------------------------------------------------
import {
  executeAutonomousTrainingSession,
  executeBatchCurriculumTraining,
  MASTER_CURRICULUM,
  getDomainForTopic,
} from "./mentor";

app.post("/api/train/run", requireAuth, async (c) => {
  try {
    let body: any = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    const headerRaw = c.req.header("x-mentor-keys") || c.req.header("X-Mentor-Keys");
    let headerKeys: any = {};
    if (headerRaw) {
      try {
        headerKeys = JSON.parse(headerRaw);
      } catch {}
    }

    const bodyKeys = body.mentorKeys || {};
    const passedKeys = {
      geminiApiKey:
        bodyKeys.geminiApiKey ||
        bodyKeys.gemini ||
        body.geminiApiKey ||
        body.geminiKey ||
        headerKeys.geminiApiKey ||
        headerKeys.gemini ||
        "",
      claudeApiKey:
        bodyKeys.claudeApiKey ||
        bodyKeys.claude ||
        body.claudeApiKey ||
        body.claudeKey ||
        headerKeys.claudeApiKey ||
        headerKeys.claude ||
        "",
      openAiApiKey:
        bodyKeys.openAiApiKey ||
        bodyKeys.openai ||
        body.openAiApiKey ||
        headerKeys.openAiApiKey ||
        headerKeys.openai ||
        "",
      deepseekApiKey:
        bodyKeys.deepseekApiKey ||
        bodyKeys.deepseek ||
        body.deepseekApiKey ||
        headerKeys.deepseekApiKey ||
        headerKeys.deepseek ||
        "",
    };

    const topic = body.topic || undefined;
    const result = await executeAutonomousTrainingSession(c.env, passedKeys, topic);
    return c.json(result);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: errorMsg }, 500);
  }
});

// Unrestricted Autonomous M2M Mentor Q&A Sync Endpoint (STEVE_M2M_AUTONOMOUS_QNA_V5)
app.post("/api/mentor/qna-sync", requireAuth, async (c) => {
  try {
    let body: any = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    const topic = body.topic || body.query || "Distributed Edge Computing & Zero-Trust";
    let geminiKey = (
      body.geminiKey ||
      body.geminiApiKey ||
      body.mentorKeys?.geminiApiKey ||
      c.req.header("x-gemini-key") ||
      c.env.GEMINI_API_KEY ||
      c.env.GOOGLE_API_KEY ||
      ""
    ).trim();

    const db = c.env.DB || (c.env as any).STEVE_DB;
    if (!geminiKey && db) {
      try {
        const row = await db.prepare("SELECT value FROM user_profile WHERE key = 'steve_gemini_key'").first();
        if (row?.value) geminiKey = String(row.value).trim();
      } catch {}
    }

    const tensor = await autonomousMentorQnaSync(c.env, geminiKey, topic);
    return c.json({
      success: Boolean(tensor),
      protocol: "STEVE_M2M_AUTONOMOUS_QNA_V5",
      tensor,
      topic,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ success: false, error: errorMsg }, 500);
  }
});

// 12-Domain Batch Synthesis Endpoint
app.post("/api/train/curriculum-batch", requireAuth, async (c) => {
  try {
    let body: any = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    const headerRaw = c.req.header("x-mentor-keys") || c.req.header("X-Mentor-Keys");
    let headerKeys: any = {};
    if (headerRaw) {
      try {
        headerKeys = JSON.parse(headerRaw);
      } catch {}
    }

    const bodyKeys = body.mentorKeys || {};
    const passedKeys = {
      geminiApiKey:
        bodyKeys.geminiApiKey ||
        bodyKeys.gemini ||
        body.geminiApiKey ||
        body.geminiKey ||
        headerKeys.geminiApiKey ||
        headerKeys.gemini ||
        "",
      claudeApiKey:
        bodyKeys.claudeApiKey ||
        bodyKeys.claude ||
        body.claudeApiKey ||
        body.claudeKey ||
        headerKeys.claudeApiKey ||
        headerKeys.claude ||
        "",
      openAiApiKey:
        bodyKeys.openAiApiKey ||
        bodyKeys.openai ||
        body.openAiApiKey ||
        headerKeys.openAiApiKey ||
        headerKeys.openai ||
        "",
      deepseekApiKey:
        bodyKeys.deepseekApiKey ||
        bodyKeys.deepseek ||
        body.deepseekApiKey ||
        headerKeys.deepseekApiKey ||
        headerKeys.deepseek ||
        "",
    };

    const domain = body.domain || undefined;
    const result = await executeBatchCurriculumTraining(c.env, {
      domain,
      passedKeys,
    });
    return c.json(result);
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return c.json({ error: errorMsg }, 500);
  }
});

app.get("/api/train/curriculum", requireAuth, (c) => {
  return c.json({
    curriculum: MASTER_CURRICULUM,
    domains: Object.keys(MASTER_CURRICULUM),
  });
});

app.get("/api/train/sessions", requireAuth, async (c) => {
  const db = c.env.STEVE_DB || c.env.DB;
  if (!db) {
    return c.json([]);
  }
  try {
    const { results } = await db
      .prepare(
        "SELECT * FROM training_sessions ORDER BY created_at DESC LIMIT 20"
      )
      .all();
    return c.json(results || []);
  } catch (err: unknown) {
    console.warn("[TRAIN] Error querying training_sessions:", err);
    return c.json([]);
  }
});

// ----------------------------------------------------
// Neural Brain Telemetry & Mastery Matrix (Phase 10)
// ----------------------------------------------------
app.get("/api/brain/telemetry", requireAuth, async (c) => {
  const db = c.env.STEVE_DB || c.env.DB;

  const DOMAIN_ICONS: Record<string, string> = {
    "Full Stack Development": "💻",
    "Cybersecurity": "🛡️",
    "Problem-Solving & Troubleshooting": "🔍",
    "Operating Systems & Navigation": "🐧",
    "Office Productivity Tools": "📊",
    "Artificial Intelligence & Machine Learning": "🤖",
    "DevOps": "⚙️",
    "Data Analysis": "📈",
    "Cloud Computing": "☁️",
    "Systems & Networks": "🌐",
    "Programming & Scripting": "📝",
    "Business & Executive Strategy": "💼",
  };

  if (!db) {
    const emptyMatrix = Object.keys(MASTER_CURRICULUM).map((domain) => ({
      domain,
      icon: DOMAIN_ICONS[domain] || "⚡",
      lessonCount: 0,
      totalTopics: MASTER_CURRICULUM[domain]?.length || 4,
      completionPercent: 0,
      status: "Unmastered",
    }));

    return c.json({
      success: true,
      totalLessons: 0,
      totalMemories: 0,
      totalSessions: 0,
      overallMasteryPercent: 0,
      masteryMatrix: emptyMatrix,
      latestSession: null,
      cronSchedule: "0 */6 * * *",
    });
  }

  try {
    const [lessonsRes, memoriesRes, sessionsRes] = await Promise.all([
      db.prepare("SELECT directive, task_query, created_at FROM lessons").all().catch(() => ({ results: [] })),
      db.prepare("SELECT id, fact, category FROM memories").all().catch(() => ({ results: [] })),
      db.prepare("SELECT id, topic, mentor_used, created_at FROM training_sessions ORDER BY created_at DESC LIMIT 5").all().catch(() => ({ results: [] })),
    ]);

    const allLessons = lessonsRes?.results || [];
    const allMemories = memoriesRes?.results || [];
    const recentSessions = sessionsRes?.results || [];

    // Map each lesson to its domain
    const domainCounts: Record<string, number> = {};
    for (const d of Object.keys(MASTER_CURRICULUM)) {
      domainCounts[d] = 0;
    }

    allLessons.forEach((l: any) => {
      const topicStr = l.directive || l.task_query || "";
      const domain = getDomainForTopic(topicStr);
      if (domainCounts[domain] !== undefined) {
        domainCounts[domain]++;
      } else {
        const found = Object.keys(MASTER_CURRICULUM).find(
          (k) => k.toLowerCase() === domain.toLowerCase() || domain.toLowerCase().includes(k.toLowerCase())
        );
        if (found) domainCounts[found]++;
      }
    });

    let totalPercentSum = 0;
    const masteryMatrix = Object.entries(MASTER_CURRICULUM).map(([domain, topics]) => {
      const count = domainCounts[domain] || 0;
      const totalTopics = Math.max(topics.length, count);
      const completionPercent = Math.min(100, Math.round((count / (totalTopics || 1)) * 100));
      totalPercentSum += completionPercent;

      let status = "Unmastered";
      if (completionPercent >= 100) status = "Mastered";
      else if (completionPercent >= 50) status = "Proficient";
      else if (completionPercent > 0) status = "Developing";

      return {
        domain,
        icon: DOMAIN_ICONS[domain] || "⚡",
        lessonCount: count,
        totalTopics,
        completionPercent,
        status,
      };
    });

    const overallMasteryPercent = Math.round(totalPercentSum / Object.keys(MASTER_CURRICULUM).length);

    return c.json({
      success: true,
      totalLessons: allLessons.length,
      totalMemories: allMemories.length,
      totalSessions: recentSessions.length,
      overallMasteryPercent,
      masteryMatrix,
      latestSession: recentSessions[0] || null,
      cronSchedule: "0 */6 * * *",
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn("[TELEMETRY] Error generating telemetry:", errorMsg);
    return c.json({
      success: false,
      error: errorMsg,
      totalLessons: 0,
      totalMemories: 0,
      totalSessions: 0,
      overallMasteryPercent: 0,
      masteryMatrix: [],
      cronSchedule: "0 */6 * * *",
    }, 500);
  }
});

export { app };

export default {
  fetch: app.fetch,
  async scheduled(event: any, env: Env, ctx: any) {
    if (ctx?.waitUntil) {
      ctx.waitUntil(executeAutonomousTrainingSession(env));
    } else {
      await executeAutonomousTrainingSession(env);
    }
  },
};

