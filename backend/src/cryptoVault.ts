/**
 * Steve AI Zero-Trust Encryption Vault (Web Crypto AES-256-GCM + HKDF-SHA-256)
 *
 * Encrypts OAuth tokens (Gmail & 5TB Google Drive), API keys (GitHub, Cloudflare, Telegram),
 * custom tool auth headers, and sensitive vault notes before storing in D1 or KV.
 * Payload format: enc:v1:<base64-iv-12-bytes>:<base64-ciphertext-with-gcm-tag>
 */

export const ENCRYPTED_PREFIX = "enc:v1:";

const HKDF_SALT = new TextEncoder().encode("steve-ai-aes256-gcm-vault-salt-v1");
const HKDF_INFO = new TextEncoder().encode("steve-secret-at-rest-v1");
const DEV_FALLBACK_SEED = "steve-dev-fallback-vault-seed-set-encryption-master-key";

let loggedFallbackWarning = false;

export interface VaultEncryptionStatus {
  algorithm: "AES-256-GCM";
  kdf: "HKDF-SHA-256";
  masterKeyConfigured: boolean;
  usingFallbackKey: boolean;
  warning?: string;
}

export function isEncryptedPayload(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(ENCRYPTED_PREFIX);
}

export function getVaultEncryptionStatus(env: any): VaultEncryptionStatus {
  const master = String(env?.ENCRYPTION_MASTER_KEY || "").trim();
  const isProd = String(env?.ENVIRONMENT || "").toLowerCase() === "production";
  if (master.length >= 16) {
    return {
      algorithm: "AES-256-GCM",
      kdf: "HKDF-SHA-256",
      masterKeyConfigured: true,
      usingFallbackKey: false,
    };
  }
  return {
    algorithm: "AES-256-GCM",
    kdf: "HKDF-SHA-256",
    masterKeyConfigured: false,
    usingFallbackKey: true,
    warning: isProd
      ? "ENCRYPTION_MASTER_KEY is missing in production. Set via `wrangler secret put ENCRYPTION_MASTER_KEY`."
      : "ENCRYPTION_MASTER_KEY is unset; using JWT-derived key in development.",
  };
}

export function checkVaultStartupConfig(env: any): VaultEncryptionStatus {
  const status = getVaultEncryptionStatus(env);
  if (!status.masterKeyConfigured && !loggedFallbackWarning) {
    loggedFallbackWarning = true;
    console.warn(`[CRYPTO-VAULT] ${status.warning}`);
  }
  return status;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x4000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    for (let j = 0; j < slice.length; j++) {
      binary += String.fromCharCode(slice[j]);
    }
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function resolveKeyMaterial(env: any): string {
  const master = String(env?.ENCRYPTION_MASTER_KEY || "").trim();
  if (master) return master;

  if (!loggedFallbackWarning) {
    loggedFallbackWarning = true;
    console.warn(
      "[CRYPTO-VAULT] ENCRYPTION_MASTER_KEY is not configured; deriving vault key from JWT_SECRET. Run `wrangler secret put ENCRYPTION_MASTER_KEY` for dedicated key separation."
    );
  }
  const jwtFallback = String(env?.JWT_SECRET || "").trim();
  return jwtFallback || DEV_FALLBACK_SEED;
}

async function deriveAesGcmKey(env: any, usages: Array<"encrypt" | "decrypt">): Promise<CryptoKey> {
  const rawMaterial = new TextEncoder().encode(resolveKeyMaterial(env));
  const baseKey = await crypto.subtle.importKey(
    "raw",
    rawMaterial,
    { name: "HKDF" },
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: HKDF_SALT,
      info: HKDF_INFO,
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    usages
  );
}

/**
 * Encrypts a UTF-8 plaintext string using AES-256-GCM with a fresh 96-bit random IV.
 */
export async function encryptSecret(plaintext: string, env: any): Promise<string> {
  if (plaintext === "") return "";
  const key = await deriveAesGcmKey(env, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);

  const cipherBuf = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: new TextEncoder().encode("steve-vault-v1"),
      tagLength: 128,
    },
    key,
    encoded
  );

  return `${ENCRYPTED_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

/**
 * Strictly decrypts an enc:v1:<iv>:<ciphertext> payload using AES-256-GCM.
 * Throws if tampered, malformed, or decrypted under the wrong key.
 */
export async function decryptSecret(payload: string, env: any): Promise<string> {
  if (!payload) return "";
  if (!isEncryptedPayload(payload)) {
    throw new Error("Invalid encrypted payload format (missing enc:v1 prefix).");
  }

  const body = payload.slice(ENCRYPTED_PREFIX.length);
  const parts = body.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error("Malformed encrypted payload structure.");
  }

  const iv = base64ToBytes(parts[0]);
  const cipherBytes = base64ToBytes(parts[1]);
  if (iv.length !== 12 || cipherBytes.length < 16) {
    throw new Error("Invalid IV or ciphertext authentication tag length.");
  }

  const key = await deriveAesGcmKey(env, ["decrypt"]);
  try {
    const plainBuf = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: new TextEncoder().encode("steve-vault-v1"),
        tagLength: 128,
      },
      key,
      cipherBytes
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("AES-256-GCM decryption failed: authentication tag mismatch or wrong key.");
  }
}

/**
 * Decrypts encrypted records strictly while permitting one-time read of legacy unencrypted D1 values.
 */
export async function decryptSecretOrLegacyPlaintext(
  stored: string | null | undefined,
  env: any
): Promise<{ value: string; needsMigration: boolean }> {
  const raw = String(stored || "").trim();
  if (!raw) return { value: "", needsMigration: false };
  if (isEncryptedPayload(raw)) {
    const value = await decryptSecret(raw, env);
    return { value, needsMigration: false };
  }
  return { value: raw, needsMigration: true };
}

/**
 * Encrypts arbitrary JSON objects before persisting to D1/KV.
 */
export async function encryptJsonPayload(data: unknown, env: any): Promise<string> {
  return encryptSecret(JSON.stringify(data), env);
}

/**
 * Decrypts JSON objects (or parses legacy plaintext JSON safely).
 */
export async function decryptJsonPayload<T = Record<string, any>>(
  stored: string | null | undefined,
  env: any,
  fallback: T
): Promise<T> {
  const raw = String(stored || "").trim();
  if (!raw) return fallback;
  if (isEncryptedPayload(raw)) {
    const plain = await decryptSecret(raw, env);
    return JSON.parse(plain) as T;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Masks sensitive tokens/secrets so raw credentials never leave API responses.
 */
export function maskSecret(secret: string): string {
  const clean = String(secret || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}
