/**
 * Steve Edge Platform Security & Operational Hardening Utilities
 * Provides secret scrubbing, constant-time comparisons, and environment audits.
 */

// Comprehensive regex patterns for API keys, bearer tokens, JWTs, and credentials
const SECRET_PATTERNS = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /eyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*/g, // JWTs
  /AIza[0-9A-Za-z\-_]{35}/g, // Google API keys
  /sk-ant-[a-zA-Z0-9_\-]{32,}/g, // Anthropic API keys
  /sk-[a-zA-Z0-9_\-]{32,}/g, // OpenAI API keys
  /gsk_[a-zA-Z0-9_\-]{20,}/g, // Groq API keys
  /\b[0-9]{8,10}:[a-zA-Z0-9_-]{35}\b/g, // Telegram Bot Tokens
  /"(?:password|admin_password_hash|jwt_secret|apiKey|api_key)":\s*"[^"]+"/gi,
];

/**
 * Scrubs all sensitive credentials, JWTs, and API tokens from log messages or error payloads.
 */
export function scrubSecrets(input: unknown): string {
  if (input === null || input === undefined) return "";
  let text = typeof input === "string" ? input : JSON.stringify(input);

  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, "[REDACTED_CREDENTIAL]");
  }

  return text;
}

/**
 * Constant-time string comparison to defend against timing attacks.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;

  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/**
 * Returns the shared-secret authentication header for protected Brain 2 engine requests.
 */
export function getEngineSecretHeader(env?: any): Record<string, string> {
  const secret = String(env?.ENGINE_SHARED_SECRET || "").trim();
  return secret ? { "X-Steve-Engine-Secret": secret } : {};
}

export interface SecurityAuditResult {
  isSecure: boolean;
  environment: string;
  warnings: string[];
}

const DEFAULT_DEV_JWT_SECRET = "steve-edge-super-secure-jwt-secret-key-32chars-minimum-needed!";
const DEFAULT_DEV_HASH = "73746576655f73616c745f656467655f617574685f7631:100000:4172392044f86ddbf378d2e870ad24ce4b0dfa3515b80319af6351e3e1a4fdd1";

/**
 * Validates production environment configuration hygiene.
 */
export function validateEnvironmentSecurity(env: any): SecurityAuditResult {
  const warnings: string[] = [];
  const environment = String(env.ENVIRONMENT || "development").toLowerCase();
  const isProduction = environment === "production";

  if (isProduction) {
    const cleanJwt = String(env.JWT_SECRET || "").trim();
    const cleanHash = String(env.ADMIN_PASSWORD_HASH || "").trim();
    if (cleanJwt === DEFAULT_DEV_JWT_SECRET) {
      warnings.push("CRITICAL: Default development JWT_SECRET is active in production. Please set a custom secret via `wrangler secret put JWT_SECRET`.");
    }
    if (cleanHash === DEFAULT_DEV_HASH) {
      warnings.push("WARNING: Default test ADMIN_PASSWORD_HASH is active in production. Generate a unique hash using `scripts/hash_password.js`.");
    }
    if (!env.DB && !env.STEVE_DB) {
      warnings.push("NOTICE: Cloudflare D1 database binding not detected. Memory persistence will use KV fallback.");
    }
  }

  return {
    isSecure: warnings.length === 0,
    environment,
    warnings,
  };
}

