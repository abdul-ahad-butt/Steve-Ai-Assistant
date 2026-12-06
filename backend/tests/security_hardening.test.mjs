import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const compiledDir = path.resolve(__dirname, "..", ".tmp-tests");

const { app } = require(path.join(compiledDir, "index.js"));
const { createJwt } = require(path.join(compiledDir, "auth.js"));
const { getEngineSecretHeader } = require(path.join(compiledDir, "security.js"));
const { invalidateBrainUrl } = require(path.join(compiledDir, "brainOrchestrator.js"));

class MockKv {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }
  async get(k) {
    return this.map.get(k) ?? null;
  }
  async put(k, v) {
    this.map.set(k, v);
  }
}

function makeEnv(overrides = {}) {
  return {
    ENVIRONMENT: "test",
    ADMIN_USERNAME: "steve_admin",
    ADMIN_PASSWORD_HASH:
      "73746576655f73616c745f656467655f617574685f7631:100000:4172392044f86ddbf378d2e870ad24ce4b0dfa3515b80319af6351e3e1a4fdd1",
    JWT_SECRET: "test-jwt-secret-key-minimum-32-chars-long-ok!",
    BRAIN_SYNC_KEY: "test-brain-sync-secret-key",
    ENGINE_SHARED_SECRET: "test-engine-shared-secret",
    ALLOW_LOOPBACK_IN_TESTS: "1",
    KV_MEMORY: new MockKv(),
    ...overrides,
  };
}

test("getEngineSecretHeader attaches X-Steve-Engine-Secret only when configured", () => {
  assert.deepEqual(getEngineSecretHeader({ ENGINE_SHARED_SECRET: "abc123" }), {
    "X-Steve-Engine-Secret": "abc123",
  });
  assert.deepEqual(getEngineSecretHeader({ ENGINE_SHARED_SECRET: "   " }), {});
  assert.deepEqual(getEngineSecretHeader(undefined), {});
});

test("POST /api/system/register-brain rejects missing, empty, and wrong syncKey with 401", async () => {
  const env = makeEnv();

  // 1. Missing both JWT and syncKey -> 401
  const resMissing = await app.request(
    "http://localhost/api/system/register-brain",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brain: "brain2", url: "https://example.trycloudflare.com" }),
    },
    env
  );
  assert.equal(resMissing.status, 401);

  // 2. Empty syncKey bypass attempt -> 401
  const resEmpty = await app.request(
    "http://localhost/api/system/register-brain",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-sync-key": "" },
      body: JSON.stringify({ brain: "brain2", url: "https://example.trycloudflare.com", syncKey: "" }),
    },
    env
  );
  assert.equal(resEmpty.status, 401);

  // 3. Mismatched syncKey -> 401
  const resWrong = await app.request(
    "http://localhost/api/system/register-brain",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-sync-key": "wrong-key" },
      body: JSON.stringify({ brain: "brain2", url: "https://example.trycloudflare.com" }),
    },
    env
  );
  assert.equal(resWrong.status, 401);

  // 4. Valid syncKey registers cleanly -> 200
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true, model: "Gemma-4-12B-IT" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  try {
    const resValid = await app.request(
      "http://localhost/api/system/register-brain",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-sync-key": env.BRAIN_SYNC_KEY },
        body: JSON.stringify({ brain: "brain2", url: "https://valid-sync.trycloudflare.com" }),
      },
      env
    );
    assert.equal(resValid.status, 200);
    const data = await resValid.json();
    assert.equal(data.success, true);
    assert.equal(data.url, "https://valid-sync.trycloudflare.com");
  } finally {
    globalThis.fetch = origFetch;
    invalidateBrainUrl();
  }
});

test("Protected brain config and endpoint-test POST routes enforce requireAuth (401 without JWT)", async () => {
  const env = makeEnv();
  const protectedRoutes = [
    "/api/settings/brains",
    "/api/engine/config",
    "/api/brains/test",
    "/api/brain/test-endpoint",
  ];
  for (const route of protectedRoutes) {
    const res = await app.request(
      `http://localhost${route}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://demo.trycloudflare.com" }),
      },
      env
    );
    assert.equal(res.status, 401, `Expected 401 for unauthenticated POST ${route}, got ${res.status}`);
  }
});

test("GET /api/health/brains and /api/brain/live-status redact raw brain URLs when unauthenticated", async () => {
  invalidateBrainUrl();
  const b1Url = "https://secret-b1-tunnel.trycloudflare.com";
  const b2Url = "https://secret-b2-tunnel.trycloudflare.com";
  const now = Date.now();
  const env = makeEnv({
    KV_MEMORY: new MockKv({
      STEVE_COLAB_URL: b1Url,
      STEVE_BRAIN1_RECORD: JSON.stringify({
        url: b1Url,
        model: "empero-ai/Qwythos-9B-v2",
        status: "online",
        lastHeartbeat: now,
        source: "auto-register",
      }),
      STEVE_TUNNEL_URL: b2Url,
      STEVE_BRAIN2_RECORD: JSON.stringify({
        url: b2Url,
        model: "Gemma-4-12B-IT",
        status: "online",
        lastHeartbeat: now,
        source: "auto-register",
      }),
    }),
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true, status: "healthy" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  try {
    // Public (no JWT) -> URLs MUST be redacted
    const pubHealth = await app.request("http://localhost/api/health/brains?fresh=1", {}, env);
    assert.equal(pubHealth.status, 200);
    const pubHealthBody = await pubHealth.json();
    assert.equal(pubHealthBody.brain1.url, "");
    assert.equal(pubHealthBody.brain2.url, "");
    assert.equal(pubHealthBody.brain1.online, true);
    assert.equal(pubHealthBody.brain2.online, true);
    assert.equal(pubHealthBody.mode, "dual");

    const pubLive = await app.request("http://localhost/api/brain/live-status?fresh=1", {}, env);
    assert.equal(pubLive.status, 200);
    const pubLiveBody = await pubLive.json();
    assert.equal(pubLiveBody.primaryBrain.url, "");
    assert.equal(pubLiveBody.secondaryBrain.url, "");
    assert.equal(pubLiveBody.primaryBrain.online, true);

    // Authenticated Admin JWT -> raw URLs preserved
    const jwt = await createJwt({ sub: "steve_admin", role: "admin" }, env.JWT_SECRET, 3600);
    const adminHealth = await app.request(
      "http://localhost/api/health/brains?fresh=1",
      { headers: { Authorization: `Bearer ${jwt}` } },
      env
    );
    assert.equal(adminHealth.status, 200);
    const adminHealthBody = await adminHealth.json();
    assert.equal(adminHealthBody.brain1.url, b1Url);
    assert.equal(adminHealthBody.brain2.url, b2Url);
  } finally {
    globalThis.fetch = origFetch;
    invalidateBrainUrl();
  }
});
