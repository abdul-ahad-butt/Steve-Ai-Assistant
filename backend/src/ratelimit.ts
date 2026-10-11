/**
 * Edge Rate Limiter Middleware for Cloudflare Workers / Hono
 * Implements sliding window rate limiting by IP and route.
 */

export interface RateLimitRule {
  windowMs: number;
  maxRequests: number;
}

export const RATE_LIMIT_RULES: Record<string, RateLimitRule> = {
  "/api/auth/login": { windowMs: 60 * 1000, maxRequests: 10 },
  "/api/chat": { windowMs: 60 * 1000, maxRequests: 30 },
  "/api/chat/stream": { windowMs: 60 * 1000, maxRequests: 30 },
  "/api/tools/search": { windowMs: 60 * 1000, maxRequests: 20 },
  "/api/tools/fetch": { windowMs: 60 * 1000, maxRequests: 25 },
  "/api/workspace/execute": { windowMs: 60 * 1000, maxRequests: 15 },
  "/api/test/ratelimit": { windowMs: 10 * 1000, maxRequests: 3 }, // Test trigger endpoint
  "default": { windowMs: 60 * 1000, maxRequests: 120 },
};

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, RateLimitBucket>();

export function checkRateLimit(
  ip: string,
  path: string
): {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
  retryAfterSeconds?: number;
} {
  // Normalize path
  let rule = RATE_LIMIT_RULES[path];
  if (!rule) {
    if (path.startsWith("/api/tools/")) {
      rule = { windowMs: 60 * 1000, maxRequests: 25 };
    } else {
      rule = RATE_LIMIT_RULES["default"];
    }
  }

  const key = `${ip || "127.0.0.1"}:${path}`;
  const now = Date.now();
  let bucket = memoryStore.get(key);

  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 1, resetAt: now + rule.windowMs };
    memoryStore.set(key, bucket);
    return {
      allowed: true,
      limit: rule.maxRequests,
      remaining: rule.maxRequests - 1,
      resetAt: bucket.resetAt,
    };
  }

  bucket.count++;
  if (bucket.count > rule.maxRequests) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return {
      allowed: false,
      limit: rule.maxRequests,
      remaining: 0,
      resetAt: bucket.resetAt,
      retryAfterSeconds: retryAfter,
    };
  }

  return {
    allowed: true,
    limit: rule.maxRequests,
    remaining: Math.max(0, rule.maxRequests - bucket.count),
    resetAt: bucket.resetAt,
  };
}

export function resetRateLimits(): void {
  memoryStore.clear();
}
