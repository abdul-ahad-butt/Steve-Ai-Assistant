import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const compiledDir = path.resolve(__dirname, "..", ".tmp-tests");

const cryptoVault = require(path.join(compiledDir, "cryptoVault.js"));
const googleOAuth = require(path.join(compiledDir, "googleOAuth.js"));

class MockD1Database {
  constructor() {
    this.accounts = new Map();
  }

  prepare(sql) {
    const normalized = sql.replace(/\s+/g, " ").trim();
    const self = this;
    const stmt = {
      params: [],
      bind(...args) {
        this.params = args;
        return this;
      },
      async run() {
        if (/^CREATE TABLE/i.test(normalized)) {
          return { success: true };
        }
        if (/^INSERT OR REPLACE INTO google_oauth_accounts/i.test(normalized)) {
          const [
            slot,
            email,
            display_name,
            scopes,
            client_id,
            client_secret_enc,
            access_token_enc,
            refresh_token_enc,
            expires_at,
            storage_used_bytes,
            storage_limit_bytes,
            updated_at,
          ] = this.params;
          self.accounts.set(slot, {
            slot,
            email,
            display_name,
            scopes,
            client_id,
            client_secret_enc,
            access_token_enc,
            refresh_token_enc,
            expires_at,
            storage_used_bytes,
            storage_limit_bytes,
            updated_at,
          });
          return { success: true };
        }
        if (/^DELETE FROM google_oauth_accounts WHERE slot = \?/i.test(normalized)) {
          self.accounts.delete(this.params[0]);
          return { success: true };
        }
        if (/^UPDATE google_oauth_accounts SET access_token_enc/i.test(normalized)) {
          const [access_token_enc, expires_at, updated_at, slot] = this.params;
          const row = self.accounts.get(slot);
          if (row) {
            row.access_token_enc = access_token_enc;
            row.expires_at = expires_at;
            row.updated_at = updated_at;
          }
          return { success: true };
        }
        return { success: true };
      },
      async first() {
        if (/SELECT .* FROM google_oauth_accounts WHERE slot = \?/i.test(normalized)) {
          return self.accounts.get(this.params[0]) || null;
        }
        return null;
      },
      async all() {
        return { results: Array.from(self.accounts.values()) };
      },
    };
    return stmt;
  }
}

const TEST_ENV = {
  ENCRYPTION_MASTER_KEY: "test-master-key-32-chars-minimum-entropy-2026!",
  JWT_SECRET: "jwt-test-secret",
  ENVIRONMENT: "test",
};

const WRONG_ENV = {
  ENCRYPTION_MASTER_KEY: "completely-different-master-key-999999999999",
  JWT_SECRET: "wrong-jwt-secret",
};

test("AES-256-GCM round-trip, unique IVs, tamper rejection, and wrong-key rejection", async () => {
  const plaintext = "ghp_superSecretGitHubTokenValue1234567890";
  const cipher1 = await cryptoVault.encryptSecret(plaintext, TEST_ENV);
  const cipher2 = await cryptoVault.encryptSecret(plaintext, TEST_ENV);

  assert.ok(cipher1.startsWith("enc:v1:"), "Ciphertext must carry enc:v1: prefix");
  assert.notEqual(cipher1, cipher2, "Random 12-byte IV must produce distinct ciphertexts");
  assert.equal(await cryptoVault.decryptSecret(cipher1, TEST_ENV), plaintext);
  assert.equal(await cryptoVault.decryptSecret(cipher2, TEST_ENV), plaintext);

  // Tamper one base64 character in ciphertext payload
  const lastChar = cipher1.slice(-1);
  const tampered = cipher1.slice(0, -1) + (lastChar === "A" ? "B" : "A");
  await assert.rejects(
    () => cryptoVault.decryptSecret(tampered, TEST_ENV),
    /authentication tag mismatch|wrong key|invalid|malformed/i
  );

  // Wrong master key rejection
  await assert.rejects(
    () => cryptoVault.decryptSecret(cipher1, WRONG_ENV),
    /authentication tag mismatch|wrong key/i
  );

  // Legacy migration flag & masking
  const legacy = await cryptoVault.decryptSecretOrLegacyPlaintext("legacy-plain-token", TEST_ENV);
  assert.deepEqual(legacy, { value: "legacy-plain-token", needsMigration: true });

  const migrated = await cryptoVault.decryptSecretOrLegacyPlaintext(cipher1, TEST_ENV);
  assert.deepEqual(migrated, { value: plaintext, needsMigration: false });

  assert.equal(cryptoVault.maskSecret(plaintext), "ghp_••••7890");
});

test("Dual Google OAuth slots (gmail_primary vs drive_5tb_vault) remain strictly isolated", async () => {
  const db = new MockD1Database();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const auth = String(init?.headers?.Authorization || init?.headers?.authorization || "");
    if (u.includes("gmail/v1/users/me/profile") && auth.includes("gmail_token")) {
      return new Response(JSON.stringify({ emailAddress: "work.gmail@gmail.com" }), { status: 200 });
    }
    if (u.includes("oauth2/v3/userinfo") || u.includes("oauth2/v2/userinfo")) {
      if (auth.includes("gmail_token")) {
        return new Response(JSON.stringify({ email: "work.gmail@gmail.com", name: "Account A" }), { status: 200 });
      }
      if (auth.includes("drive_token")) {
        return new Response(JSON.stringify({ email: "vault.5tb@gmail.com", name: "Account B" }), { status: 200 });
      }
    }
    if (u.includes("drive/v3/about")) {
      return new Response(
        JSON.stringify({
          user: { emailAddress: "vault.5tb@gmail.com", displayName: "Account B 5TB" },
          storageQuota: { usage: "1073741824", limit: "5497558138880" },
        }),
        { status: 200 }
      );
    }
    return new Response("{}", { status: 404 });
  };

  try {
    await googleOAuth.saveGoogleOAuthSlot(db, TEST_ENV, {
      slot: "gmail_primary",
      accessToken: "ya29.gmail_token_account_a",
      refreshToken: "1//gmail_refresh_a",
      clientId: "client-a.apps.googleusercontent.com",
      scopes: "https://www.googleapis.com/auth/gmail.modify",
    });

    await googleOAuth.saveGoogleOAuthSlot(db, TEST_ENV, {
      slot: "drive_5tb_vault",
      accessToken: "ya29.drive_token_account_b",
      refreshToken: "1//drive_refresh_b",
      clientId: "client-b.apps.googleusercontent.com",
      scopes: "https://www.googleapis.com/auth/drive.file",
    });

    // Verify stored tokens in D1 are AES-256-GCM encrypted at rest
    const rawGmailRow = db.accounts.get("gmail_primary");
    const rawDriveRow = db.accounts.get("drive_5tb_vault");
    assert.ok(rawGmailRow.access_token_enc.startsWith("enc:v1:"));
    assert.ok(rawGmailRow.refresh_token_enc.startsWith("enc:v1:"));
    assert.ok(rawDriveRow.access_token_enc.startsWith("enc:v1:"));
    assert.ok(!rawGmailRow.access_token_enc.includes("gmail_token"));
    assert.ok(!rawDriveRow.access_token_enc.includes("drive_token"));

    // Verify independent token resolution
    const gmailToken = await googleOAuth.getValidAccessTokenForSlot(db, TEST_ENV, "gmail_primary");
    const driveToken = await googleOAuth.getValidAccessTokenForSlot(db, TEST_ENV, "drive_5tb_vault");
    assert.equal(gmailToken.email, "work.gmail@gmail.com");
    assert.equal(gmailToken.accessToken, "ya29.gmail_token_account_a");
    assert.equal(driveToken.email, "vault.5tb@gmail.com");
    assert.equal(driveToken.accessToken, "ya29.drive_token_account_b");
    assert.equal(driveToken.storageLimitBytes, 5497558138880);

    // Disconnecting Account A (Gmail) MUST leave Account B (5TB Drive) connected
    await googleOAuth.disconnectGoogleSlot(db, "gmail_primary");
    const statusA = await googleOAuth.getGoogleSlotStatus(db, "gmail_primary");
    const statusB = await googleOAuth.getGoogleSlotStatus(db, "drive_5tb_vault");
    assert.equal(statusA.connected, false);
    assert.equal(statusB.connected, true);
    assert.equal(statusB.email, "vault.5tb@gmail.com");
    assert.equal(statusB.hasRefreshToken, true);

    // Invalid slot rejected
    assert.throws(() => googleOAuth.assertValidGoogleSlot("unknown_slot"), /Invalid Google OAuth slot/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
