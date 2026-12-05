/**
 * Dual-Account Isolated Google OAuth Vault Manager
 * Strictly separates:
 *   - 'gmail_primary'    -> Google Account A (Gmail read/search/draft/send/reply)
 *   - 'drive_5tb_vault'  -> Google Account B (5TB Google Drive Vault archival & D1 purge)
 *
 * All OAuth access tokens, refresh tokens, and client secrets are encrypted at rest
 * with AES-256-GCM via cryptoVault.ts.
 */

import {
  decryptSecret,
  decryptSecretOrLegacyPlaintext,
  encryptSecret,
} from "./cryptoVault";

export type GoogleOAuthSlot = "gmail_primary" | "drive_5tb_vault";

export interface GoogleOAuthAccountRow {
  slot: GoogleOAuthSlot;
  email: string;
  display_name: string;
  scopes: string;
  client_id: string;
  client_secret_enc: string;
  access_token_enc: string;
  refresh_token_enc: string;
  expires_at: number;
  storage_used_bytes: number;
  storage_limit_bytes: number;
  updated_at: number;
}

export interface GoogleSlotPublicStatus {
  slot: GoogleOAuthSlot;
  connected: boolean;
  email: string;
  displayName: string;
  scopes: string;
  clientId: string;
  hasRefreshToken: boolean;
  encrypted: boolean;
  expiresAt: number;
  storageUsedBytes: number;
  storageLimitBytes: number;
}

export interface ResolvedGoogleSlotToken {
  slot: GoogleOAuthSlot;
  accessToken: string;
  email: string;
  displayName: string;
  scopes: string;
  expiresAt: number;
  storageUsedBytes: number;
  storageLimitBytes: number;
}

export function assertValidGoogleSlot(slot: string): GoogleOAuthSlot {
  if (slot !== "gmail_primary" && slot !== "drive_5tb_vault") {
    throw new Error(`Invalid Google OAuth slot "${slot}". Must be 'gmail_primary' or 'drive_5tb_vault'.`);
  }
  return slot;
}

export async function ensureGoogleOAuthTable(db: any): Promise<void> {
  if (!db) return;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS google_oauth_accounts (
      slot TEXT PRIMARY KEY,
      email TEXT DEFAULT '',
      display_name TEXT DEFAULT '',
      scopes TEXT DEFAULT '',
      client_id TEXT DEFAULT '',
      client_secret_enc TEXT DEFAULT '',
      access_token_enc TEXT NOT NULL DEFAULT '',
      refresh_token_enc TEXT DEFAULT '',
      expires_at INTEGER DEFAULT 0,
      storage_used_bytes INTEGER DEFAULT 0,
      storage_limit_bytes INTEGER DEFAULT 0,
      updated_at INTEGER DEFAULT 0
    )
  `).run();
}

async function fetchGoogleUserIdentity(
  accessToken: string,
  slot: GoogleOAuthSlot
): Promise<{ email: string; displayName: string; storageUsedBytes: number; storageLimitBytes: number }> {
  let email = "";
  let displayName = "";
  let storageUsedBytes = 0;
  let storageLimitBytes = 0;

  if (slot === "gmail_primary") {
    try {
      const pRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (pRes.ok) {
        const pData: any = await pRes.json();
        email = String(pData?.emailAddress || "").trim();
      }
    } catch {}
  }

  if (slot === "drive_5tb_vault") {
    try {
      const dRes = await fetch(
        "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName),storageQuota(usage,limit)",
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (dRes.ok) {
        const dData: any = await dRes.json();
        email = String(dData?.user?.emailAddress || "").trim();
        displayName = String(dData?.user?.displayName || "").trim();
        storageUsedBytes = Number(dData?.storageQuota?.usage || 0);
        storageLimitBytes = Number(dData?.storageQuota?.limit || 0);
      }
    } catch {}
  }

  if (!email) {
    try {
      const uRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (uRes.ok) {
        const uData: any = await uRes.json();
        email = String(uData?.email || "").trim();
        displayName = displayName || String(uData?.name || "").trim();
      }
    } catch {}
  }

  return { email, displayName, storageUsedBytes, storageLimitBytes };
}

/**
 * Exchanges an OAuth Authorization Code (with PKCE codeVerifier or clientSecret) for access & refresh tokens.
 */
export async function exchangeGoogleCodeForTokens(params: {
  code: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  codeVerifier?: string;
}): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope: string;
}> {
  const form = new URLSearchParams({
    code: params.code.trim(),
    client_id: params.clientId.trim(),
    redirect_uri: params.redirectUri.trim(),
    grant_type: "authorization_code",
  });
  if (params.clientSecret?.trim()) {
    form.set("client_secret", params.clientSecret.trim());
  }
  if (params.codeVerifier?.trim()) {
    form.set("code_verifier", params.codeVerifier.trim());
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(
      data?.error_description || data?.error || `Google OAuth token exchange failed (HTTP ${res.status})`
    );
  }
  return {
    accessToken: String(data.access_token),
    refreshToken: String(data.refresh_token || ""),
    expiresIn: Number(data.expires_in || 3600),
    scope: String(data.scope || ""),
  };
}

/**
 * Saves credentials exclusively into the requested slot ('gmail_primary' or 'drive_5tb_vault')
 * with AES-256-GCM encryption on all tokens & client secrets.
 */
export async function saveGoogleOAuthSlot(
  db: any,
  env: any,
  params: {
    slot: GoogleOAuthSlot;
    accessToken?: string;
    refreshToken?: string;
    clientId?: string;
    clientSecret?: string;
    scopes?: string;
    expiresInSeconds?: number;
    email?: string;
    displayName?: string;
  }
): Promise<GoogleSlotPublicStatus> {
  const slot = assertValidGoogleSlot(params.slot);
  if (!db) throw new Error("D1 database unavailable");
  await ensureGoogleOAuthTable(db);

  const existing: any = await db
    .prepare("SELECT * FROM google_oauth_accounts WHERE slot = ? LIMIT 1")
    .bind(slot)
    .first()
    .catch(() => null);

  let email = (params.email || existing?.email || "").trim();
  let displayName = (params.displayName || existing?.display_name || "").trim();
  let storageUsedBytes = Number(existing?.storage_used_bytes || 0);
  let storageLimitBytes = Number(existing?.storage_limit_bytes || 0);

  const accessToken = String(params.accessToken || "").trim();
  const refreshToken = String(params.refreshToken || "").trim();
  const clientId = String(params.clientId ?? existing?.client_id ?? "").trim();
  const clientSecret = String(params.clientSecret || "").trim();
  const scopes = String(params.scopes ?? existing?.scopes ?? "").trim();

  if (accessToken) {
    const profile = await fetchGoogleUserIdentity(accessToken, slot);
    if (profile.email) email = profile.email;
    if (profile.displayName) displayName = profile.displayName;
    if (profile.storageLimitBytes > 0 || profile.storageUsedBytes > 0) {
      storageUsedBytes = profile.storageUsedBytes;
      storageLimitBytes = profile.storageLimitBytes;
    }
  }

  const accessTokenEnc = accessToken
    ? await encryptSecret(accessToken, env)
    : String(existing?.access_token_enc || "");
  const refreshTokenEnc = refreshToken
    ? await encryptSecret(refreshToken, env)
    : String(existing?.refresh_token_enc || "");
  const clientSecretEnc = clientSecret
    ? await encryptSecret(clientSecret, env)
    : String(existing?.client_secret_enc || "");

  const expiresAt = accessToken
    ? Date.now() + Math.max(60, Number(params.expiresInSeconds || 3600)) * 1000
    : Number(existing?.expires_at || 0);
  const now = Date.now();

  await db.prepare(`
    INSERT OR REPLACE INTO google_oauth_accounts
      (slot, email, display_name, scopes, client_id, client_secret_enc, access_token_enc, refresh_token_enc, expires_at, storage_used_bytes, storage_limit_bytes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
    .bind(
      slot,
      email,
      displayName,
      scopes,
      clientId,
      clientSecretEnc,
      accessTokenEnc,
      refreshTokenEnc,
      expiresAt,
      storageUsedBytes,
      storageLimitBytes,
      now
    )
    .run();

  return {
    slot,
    connected: Boolean(accessTokenEnc || refreshTokenEnc),
    email,
    displayName,
    scopes,
    clientId,
    hasRefreshToken: Boolean(refreshTokenEnc),
    encrypted: true,
    expiresAt,
    storageUsedBytes,
    storageLimitBytes,
  };
}

/**
 * Resolves a valid decrypted access token STRICTLY from the requested slot.
 * Never crosses over between 'gmail_primary' and 'drive_5tb_vault'.
 * Automatically refreshes via OAuth refresh_token whenever near expiry.
 */
export async function getValidAccessTokenForSlot(
  db: any,
  env: any,
  requestedSlot: GoogleOAuthSlot
): Promise<ResolvedGoogleSlotToken | null> {
  const slot = assertValidGoogleSlot(requestedSlot);
  if (!db) return null;
  await ensureGoogleOAuthTable(db);

  const row: any = await db
    .prepare("SELECT * FROM google_oauth_accounts WHERE slot = ? LIMIT 1")
    .bind(slot)
    .first()
    .catch(() => null);

  if (!row) return null;

  const { value: accessToken } = await decryptSecretOrLegacyPlaintext(row.access_token_enc, env);
  const refreshToken = row.refresh_token_enc ? await decryptSecret(row.refresh_token_enc, env).catch(() => "") : "";
  const clientSecret = row.client_secret_enc ? await decryptSecret(row.client_secret_enc, env).catch(() => "") : "";
  const clientId = String(row.client_id || "").trim();
  const expiresAt = Number(row.expires_at || 0);

  const needsRefresh =
    (!accessToken || (expiresAt > 0 && Date.now() > expiresAt - 60_000)) &&
    Boolean(refreshToken && clientId);

  if (needsRefresh) {
    const form = new URLSearchParams({
      client_id: clientId,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });
    if (clientSecret) {
      form.set("client_secret", clientSecret);
    }

    const rRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const rData: any = await rRes.json().catch(() => ({}));
    if (rRes.ok && rData?.access_token) {
      const refreshedToken = String(rData.access_token);
      const newExpiresAt = Date.now() + Math.max(60, Number(rData.expires_in || 3600)) * 1000;
      const newAccessEnc = await encryptSecret(refreshedToken, env);
      await db
        .prepare("UPDATE google_oauth_accounts SET access_token_enc = ?, expires_at = ?, updated_at = ? WHERE slot = ?")
        .bind(newAccessEnc, newExpiresAt, Date.now(), slot)
        .run()
        .catch(() => {});

      return {
        slot,
        accessToken: refreshedToken,
        email: String(row.email || ""),
        displayName: String(row.display_name || ""),
        scopes: String(row.scopes || ""),
        expiresAt: newExpiresAt,
        storageUsedBytes: Number(row.storage_used_bytes || 0),
        storageLimitBytes: Number(row.storage_limit_bytes || 0),
      };
    }
  }

  if (!accessToken) return null;

  return {
    slot,
    accessToken,
    email: String(row.email || ""),
    displayName: String(row.display_name || ""),
    scopes: String(row.scopes || ""),
    expiresAt,
    storageUsedBytes: Number(row.storage_used_bytes || 0),
    storageLimitBytes: Number(row.storage_limit_bytes || 0),
  };
}

export async function getGoogleSlotStatus(
  db: any,
  requestedSlot: GoogleOAuthSlot
): Promise<GoogleSlotPublicStatus> {
  const slot = assertValidGoogleSlot(requestedSlot);
  if (!db) {
    return {
      slot,
      connected: false,
      email: "",
      displayName: "",
      scopes: "",
      clientId: "",
      hasRefreshToken: false,
      encrypted: true,
      expiresAt: 0,
      storageUsedBytes: 0,
      storageLimitBytes: 0,
    };
  }
  await ensureGoogleOAuthTable(db);
  const row: any = await db
    .prepare("SELECT slot, email, display_name, scopes, client_id, access_token_enc, refresh_token_enc, expires_at, storage_used_bytes, storage_limit_bytes FROM google_oauth_accounts WHERE slot = ? LIMIT 1")
    .bind(slot)
    .first()
    .catch(() => null);

  if (!row) {
    return {
      slot,
      connected: false,
      email: "",
      displayName: "",
      scopes: "",
      clientId: "",
      hasRefreshToken: false,
      encrypted: true,
      expiresAt: 0,
      storageUsedBytes: 0,
      storageLimitBytes: 0,
    };
  }

  return {
    slot,
    connected: Boolean(row.access_token_enc || row.refresh_token_enc),
    email: String(row.email || ""),
    displayName: String(row.display_name || ""),
    scopes: String(row.scopes || ""),
    clientId: String(row.client_id || ""),
    hasRefreshToken: Boolean(row.refresh_token_enc),
    encrypted: true,
    expiresAt: Number(row.expires_at || 0),
    storageUsedBytes: Number(row.storage_used_bytes || 0),
    storageLimitBytes: Number(row.storage_limit_bytes || 0),
  };
}

export async function disconnectGoogleSlot(db: any, requestedSlot: GoogleOAuthSlot): Promise<void> {
  const slot = assertValidGoogleSlot(requestedSlot);
  if (!db) return;
  await ensureGoogleOAuthTable(db);
  await db.prepare("DELETE FROM google_oauth_accounts WHERE slot = ?").bind(slot).run();
}
