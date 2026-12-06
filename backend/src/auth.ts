/**
 * Edge Authentication Module using Web Crypto API
 * Compliant with Cloudflare Workers runtime.
 * Implements PBKDF2-HMAC-SHA256 password hashing & HMAC-SHA256 JWT tokens.
 */

export interface JWTPayload {
  sub: string;
  role: string;
  iat: number;
  exp: number;
  [key: string]: unknown;
}

// Helper: Uint8Array to Hex string
export function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Helper: Hex string to Uint8Array
export function hexToBuffer(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

// Helper: Base64URL encode/decode
export function base64UrlEncode(strOrBuffer: string | Uint8Array): string {
  let base64: string;
  if (typeof strOrBuffer === "string") {
    const bytes = new TextEncoder().encode(strOrBuffer);
    base64 = btoa(String.fromCharCode(...bytes));
  } else {
    base64 = btoa(String.fromCharCode(...strOrBuffer));
  }
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

// Constant-time comparison
export function constantTimeEquals(a: string | Uint8Array, b: string | Uint8Array): boolean {
  const bufA = typeof a === "string" ? new TextEncoder().encode(a) : a;
  const bufB = typeof b === "string" ? new TextEncoder().encode(b) : b;

  if (bufA.length !== bufB.length) {
    return false;
  }

  let result = 0;
  for (let i = 0; i < bufA.length; i++) {
    result |= bufA[i] ^ bufB[i];
  }
  return result === 0;
}

/**
 * Hash a password using PBKDF2-SHA256 (Web Crypto)
 * Format returned: <hexSalt>:<iterations>:<hexHash>
 */
export async function hashPassword(password: string, saltHex?: string, iterations = 100000): Promise<string> {
  const enc = new TextEncoder();
  let saltBytes: Uint8Array;

  if (saltHex) {
    saltBytes = hexToBuffer(saltHex);
  } else {
    saltBytes = new Uint8Array(16);
    crypto.getRandomValues(saltBytes);
  }

  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    256
  );

  const finalHashHex = bufferToHex(derivedBits);
  const usedSaltHex = bufferToHex(saltBytes);

  return `${usedSaltHex}:${iterations}:${finalHashHex}`;
}

function normalizeStoredHashRecord(storedHashRecord: string): string {
  let cleanRecord = String(storedHashRecord || "").trim();
  if (
    cleanRecord.length >= 2 &&
    ((cleanRecord.startsWith('"') && cleanRecord.endsWith('"')) ||
      (cleanRecord.startsWith("'") && cleanRecord.endsWith("'")))
  ) {
    cleanRecord = cleanRecord.slice(1, -1).trim();
  }
  return cleanRecord;
}

/**
 * Verify a plain password against stored <hexSalt>:<iterations>:<hexHash>
 */
export async function verifyPassword(password: string, storedHashRecord: string): Promise<boolean> {
  if (typeof password !== "string") {
    return false;
  }

  const cleanRecord = normalizeStoredHashRecord(storedHashRecord);
  if (!cleanRecord) {
    return false;
  }

  const parts = cleanRecord.split(":");
  if (parts.length !== 3) {
    // Fallback: If raw SHA-256 hex digest is set in dev env
    const enc = new TextEncoder();
    const digest = await crypto.subtle.digest("SHA-256", enc.encode(password));
    return constantTimeEquals(bufferToHex(digest), cleanRecord.toLowerCase());
  }

  const saltHex = parts[0].trim().toLowerCase();
  const iterStr = parts[1].trim();
  const expectedHashHex = parts[2].trim().toLowerCase();
  const iterations = parseInt(iterStr, 10);

  if (
    !saltHex ||
    !/^[0-9a-f]+$/.test(saltHex) ||
    saltHex.length % 2 !== 0 ||
    !/^\d+$/.test(iterStr) ||
    !Number.isFinite(iterations) ||
    iterations <= 0 ||
    !expectedHashHex ||
    !/^[0-9a-f]+$/.test(expectedHashHex)
  ) {
    return false;
  }

  const computedRecord = await hashPassword(password, saltHex, iterations);
  const computedHashHex = (computedRecord.split(":")[2] || "").toLowerCase();

  return constantTimeEquals(computedHashHex, expectedHashHex);
}

/**
 * Generate HMAC-SHA256 signed JWT
 */
export async function createJwt(
  payload: { sub: string; role: string; [key: string]: unknown },
  secret: string,
  expiresInSeconds = 86400
): Promise<string> {
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: JWTPayload = Object.assign({}, payload, {
    iat: now,
    exp: now + expiresInSeconds,
  });

  const encHeader = base64UrlEncode(JSON.stringify(header));
  const encPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const dataToSign = `${encHeader}.${encPayload}`;

  const cleanSecret = String(secret || "").trim();
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(cleanSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(dataToSign));
  const encSignature = base64UrlEncode(new Uint8Array(signature));

  return `${dataToSign}.${encSignature}`;
}

/**
 * Verify HMAC-SHA256 signed JWT and extract payload
 */
export async function verifyJwt(token: string, secret: string): Promise<JWTPayload | null> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }

  const [encHeader, encPayload, encSignature] = parts;
  const dataToSign = `${encHeader}.${encPayload}`;

  const cleanSecret = String(secret || "").trim();
  if (!cleanSecret) {
    return null;
  }

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(cleanSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );

  let sigBytes: Uint8Array;
  try {
    const rawSig = atob(encSignature.replace(/-/g, "+").replace(/_/g, "/"));
    sigBytes = new Uint8Array(rawSig.length);
    for (let i = 0; i < rawSig.length; i++) {
      sigBytes[i] = rawSig.charCodeAt(i);
    }
  } catch {
    return null;
  }

  const isValid = await crypto.subtle.verify("HMAC", key, sigBytes, enc.encode(dataToSign));
  if (!isValid) {
    return null;
  }

  try {
    const payloadJson = base64UrlDecode(encPayload);
    const payload: JWTPayload = JSON.parse(payloadJson);
    const now = Math.floor(Date.now() / 1000);

    if (payload.exp && payload.exp < now) {
      return null; // Expired
    }

    return payload;
  } catch {
    return null;
  }
}
