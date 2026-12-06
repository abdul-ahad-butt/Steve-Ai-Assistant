import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const compiledDir = path.resolve(__dirname, "..", ".tmp-tests");

const orchestrator = require(path.join(compiledDir, "brainOrchestrator.js"));
const releaseEngine = require(path.join(compiledDir, "releaseEngine.js"));
const toolEngine = require(path.join(compiledDir, "toolEngine.js"));

class MockKvNamespace {
  constructor(initial = {}) {
    this.store = new Map(Object.entries(initial));
  }
  async get(k) {
    return this.store.get(k) ?? null;
  }
  async put(k, v) {
    this.store.set(k, v);
  }
  async delete(k) {
    this.store.delete(k);
  }
}

class MockReleaseDb {
  constructor() {
    this.brainEndpoints = new Map();
    this.systemConfig = new Map();
    this.savedProjects = new Map();
    this.customTools = new Map();
    this.steveSkills = new Map();
    this.appReleases = [];
  }

  prepare(sql) {
    const norm = sql.replace(/\s+/g, " ").trim();
    const self = this;
    return {
      params: [],
      bind(...args) {
        this.params = args;
        return this;
      },
      async run() {
        if (/^CREATE TABLE|^ALTER TABLE/i.test(norm)) return { success: true };
        if (/^INSERT INTO app_releases/i.test(norm)) {
          const [id, project_id, name, version, changelog, target_os, min_android_api, max_android_api, bundle_json, apk_download_url, files_hash, created_at] = this.params;
          self.appReleases.push({ id, project_id, name, version, changelog, target_os, min_android_api, max_android_api, bundle_json, apk_download_url, files_hash, created_at });
          return { success: true };
        }
        if (/^INSERT OR REPLACE INTO brain_endpoints/i.test(norm)) {
          const [id, url, model, status, last_heartbeat, source] = this.params;
          self.brainEndpoints.set(id, { id, url, model, status, last_heartbeat, source });
          return { success: true };
        }
        if (/^UPDATE saved_projects/i.test(norm)) {
          const [files_json, deploy_url, id] = this.params;
          const prev = self.savedProjects.get(id);
          if (prev) self.savedProjects.set(id, { ...prev, files_json, deploy_url, deploy_status: "published" });
          return { success: true };
        }
        if (/^INSERT INTO steve_custom_tools/i.test(norm)) {
          const [
            id, name, slug, description, endpointUrl, method, headersJson, schemaJson,
            category, version, source_files_json, entrypoint, project_id,
          ] = this.params;
          const prev = self.customTools.get(slug);
          self.customTools.set(slug, {
            id: prev?.id || id,
            name,
            slug,
            description,
            endpointUrl,
            method,
            headersJson,
            schemaJson,
            category,
            version,
            source_files_json,
            entrypoint,
            project_id: project_id || prev?.project_id || "",
            isEnabled: 1,
          });
          return { success: true };
        }
        if (/^INSERT INTO steve_skills/i.test(norm)) {
          const [id, name, slug, category, description, prompt_payload] = this.params;
          self.steveSkills.set(slug, { id, name, slug, category, description, prompt_payload, is_enabled: 1 });
          return { success: true };
        }
        if (/^INSERT OR REPLACE INTO saved_projects/i.test(norm)) {
          const [id, session_id, name, slug, framework, files_json, deploy_url] = this.params;
          self.savedProjects.set(id, { id, session_id, name, slug, framework, files_json, deploy_url });
          return { success: true };
        }
        return { success: true };
      },
      async first() {
        if (/FROM saved_projects WHERE id = \?/i.test(norm)) {
          return self.savedProjects.get(this.params[0]) ?? null;
        }
        if (/FROM steve_custom_tools/i.test(norm)) {
          const [idOrSlug] = this.params;
          for (const t of self.customTools.values()) {
            if (t.id === idOrSlug || t.slug === idOrSlug) return t;
          }
          return null;
        }
        if (/SELECT version FROM app_releases WHERE project_id = \?/i.test(norm)) {
          const matching = self.appReleases.filter((r) => r.project_id === this.params[0]);
          return matching.length ? { version: matching[matching.length - 1].version } : null;
        }
        if (/SELECT \* FROM app_releases WHERE project_id = \?/i.test(norm)) {
          const matching = self.appReleases.filter((r) => r.project_id === this.params[0]);
          return matching.length ? matching[matching.length - 1] : null;
        }
        return null;
      },
      async all() {
        if (/FROM brain_endpoints/i.test(norm)) {
          return { results: Array.from(self.brainEndpoints.values()) };
        }
        if (/FROM system_config/i.test(norm)) {
          return { results: Array.from(self.systemConfig.values()) };
        }
        return { results: [] };
      },
    };
  }
}

test("resolveDynamicBrainUrls prioritizes fresh KV/D1 auto-sync URLs over stale env vars and rejects loopback in Workers", async () => {
  orchestrator.invalidateBrainUrl();
  const now = Date.now();
  const db = new MockReleaseDb();
  db.brainEndpoints.set("brain1_qwythos", {
    id: "brain1_qwythos",
    url: "https://older-d1-tunnel.trycloudflare.com",
    model: "empero-ai/Qwythos-9B-v2",
    last_heartbeat: now - 60000,
  });

  const kv = new MockKvNamespace({
    STEVE_BRAIN1_RECORD: JSON.stringify({
      url: "https://fresh-colab-heartbeat.trycloudflare.com",
      model: "empero-ai/Qwythos-9B-v2",
      gitCommit: "d346a10",
      status: "online",
      lastHeartbeat: now,
      source: "auto-register",
    }),
  });

  const resolved = await orchestrator.resolveDynamicBrainUrls(
    {
      DB: db,
      KV_MEMORY: kv,
      COLAB_QWYTHOS_API_URL: "https://stale-wrangler-env.trycloudflare.com",
      ENGINE_URL: "http://127.0.0.1:8000",
    },
    true
  );

  assert.equal(resolved.colabUrl, "https://fresh-colab-heartbeat.trycloudflare.com");
  assert.equal(resolved.engineUrl, "");
});

test("resolveTokenBudget unlocks 16384 for App Builder prompts and 8192 for complex audits", () => {
  assert.equal(
    orchestrator.resolveTokenBudget("Build a multi-file Android Wi-Fi diagnostics & security app", {}),
    16384
  );
  assert.equal(
    orchestrator.resolveTokenBudget("Audit JWT authentication and CSP security vulnerability", {}),
    8192
  );
  assert.equal(orchestrator.resolveTokenBudget("Hello there", {}), 4096);
});

test("orchestrateChat executes 2-stage Dual-Brain Deliberation when both brains online & fast Single-Brain parity", async () => {
  const originalFetch = globalThis.fetch;
  try {
    orchestrator.invalidateBrainUrl();
    const seenUrls = [];
    globalThis.fetch = async (url) => {
      const s = String(url);
      seenUrls.push(s);
      if (s.includes("/health")) {
        return new Response(
          JSON.stringify({
            ok: true,
            model: s.includes("brain1") ? "empero-ai/Qwythos-9B-v2" : "Gemma-4-12B-IT",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (s.includes("brain1.trycloudflare.com/v1/chat/completions")) {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "Architectural consensus executed cleanly." } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (s.includes("brain2.trycloudflare.com/v1/chat/completions")) {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "Verified Android API 36 compatibility." } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const dualEnv = {
      KV_MEMORY: new MockKvNamespace({
        STEVE_COLAB_URL: "https://brain1.trycloudflare.com",
        STEVE_TUNNEL_URL: "https://brain2.trycloudflare.com",
      }),
    };

    const dualRes = await orchestrator.orchestrateChat(
      { messages: [{ role: "user", content: "Build a security audit dashboard script" }] },
      dualEnv
    );
    assert.equal(dualRes.topologyMode, "dual");
    assert.ok(Array.isArray(dualRes.deliberations) && dualRes.deliberations.length === 2);
    assert.equal(dualRes.deliberations[0].brain, "brain1");
    assert.equal(dualRes.deliberations[1].brain, "brain2");

    // Verify Single-Brain Mode works immediately without Brain 2
    orchestrator.invalidateBrainUrl();
    const singleRes = await orchestrator.orchestrateChat(
      { messages: [{ role: "user", content: "Build a lightweight todo app" }] },
      { KV_MEMORY: new MockKvNamespace({ STEVE_COLAB_URL: "https://brain1.trycloudflare.com" }) }
    );
    assert.equal(singleRes.topologyMode, "brain1_only");
    assert.ok(singleRes.reply.includes("consensus executed cleanly"));

    // Verify Brain 2 Single-Brain Mode works immediately without Brain 1 & uses Qwen branding
    orchestrator.invalidateBrainUrl();
    const b2OnlyRes = await orchestrator.orchestrateChat(
      { messages: [{ role: "user", content: "Build a Python port auditor CLI" }] },
      { KV_MEMORY: new MockKvNamespace({ STEVE_TUNNEL_URL: "https://brain2.trycloudflare.com" }) }
    );
    assert.equal(b2OnlyRes.topologyMode, "brain2_only");
    assert.ok(b2OnlyRes.reply.includes("Android API 36"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("releaseEngine publishes v1.0.0 -> v1.1.0 OTA updates and idempotently embeds SteveAutoUpdater", async () => {
  const db = new MockReleaseDb();
  const projectId = "proj_wifi_diag_1";
  const initialFiles = {
    "index.html": "<!DOCTYPE html><html><head><title>NetDiag</title></head><body><h1>v1</h1></body></html>",
    "style.css": "body { color: cyan; }",
    "app.js": "console.log('ready');",
  };

  const r1 = await releaseEngine.publishProjectRelease(db, {
    projectId,
    name: "NetDiag",
    files: initialFiles,
    changelog: "Initial mobile & OTA release",
    minAndroidApi: 31,
    maxAndroidApi: 36,
  });
  assert.equal(r1.release.version, "1.0.0");
  assert.match(r1.installUrl, /\/install\/proj_wifi_diag_1$/);
  assert.match(r1.release.files["index.html"], /SteveAutoUpdater/);

  const r2 = await releaseEngine.publishProjectRelease(db, {
    projectId,
    name: "NetDiag",
    files: r1.release.files,
    bump: "minor",
    changelog: "Added signal heatmap view",
  });
  assert.equal(r2.release.version, "1.1.0");
  const scriptMatches = r2.release.files["index.html"].match(/data-steve-updater="true"/g) || [];
  assert.equal(scriptMatches.length, 1);

  const manifest = await releaseEngine.getLatestAppManifest(db, projectId);
  assert.equal(manifest.version, "1.1.0");
  assert.equal(manifest.minAndroidApi, 31);
  assert.equal(manifest.maxAndroidApi, 36);

  const standalone = releaseEngine.buildStandaloneBundleHtml(manifest.files, "NetDiag");
  assert.match(standalone, /color: cyan/);
  assert.match(standalone, /SteveAutoUpdater/);
});

test("autoSaveCustomToolAndSkill & upgradeCustomToolById persist tool + skill and bump v1.0.0 -> v1.1.0", async () => {
  const db = new MockReleaseDb();
  const env = { ENCRYPTION_MASTER_KEY: "test_master_key_32_bytes_padding_ok!" };
  const saved = await toolEngine.autoSaveCustomToolAndSkill(db, env, {
    name: "Subdomain Link Auditor",
    slug: "subdomain_link_auditor",
    description: "Inspects links and HTTP headers",
    category: "security",
    sourceFiles: {
      "index.html": "<!doctype html><html><body><h1>Scanner v1</h1></body></html>",
      "app.js": "console.log('v1');",
    },
    projectId: "proj_sub_auditor",
  });
  assert.equal(saved.slug, "subdomain_link_auditor");
  assert.equal(saved.version, "1.0.0");
  assert.ok(db.steveSkills.has("tool_subdomain_link_auditor"));

  const upgraded = await toolEngine.upgradeCustomToolById(db, env, {
    idOrSlug: "subdomain_link_auditor",
    instructions: "Add JSON export and CORS checker",
    overrideFiles: {
      "app.js": "console.log('v1.1 with CORS + JSON export');",
    },
  });
  assert.equal(upgraded.tool.version, "1.1.0");
  assert.match(upgraded.files["app.js"], /CORS/);
  assert.match(db.steveSkills.get("tool_subdomain_link_auditor").name, /v1\.1\.0/);
});

test("markBrainOffline does not delete KV URLs on transient 530 and heartbeat beats same-second SQLite d1-config", async () => {
  orchestrator.invalidateBrainUrl();
  const kv = new MockKvNamespace({
    STEVE_BRAIN1_RECORD: JSON.stringify({
      url: "https://keep-persistent-colab.trycloudflare.com",
      model: "empero-ai/Qwythos-9B-v2",
      status: "online",
      lastHeartbeat: Date.parse("2026-12-05T21:25:02.000Z"),
      source: "auto-register",
    }),
  });
  const db = new MockReleaseDb();
  db.systemConfig.set("STEVE_COLAB_URL", {
    key: "STEVE_COLAB_URL",
    value: "https://older-stale-config.trycloudflare.com",
    updated_at: "2026-12-05 21:25:02",
  });

  orchestrator.markBrainOffline("brain1", true, { KV_MEMORY: kv, DB: db }, true, "HTTP 530");
  const resolved = await orchestrator.resolveDynamicBrainRecords({ KV_MEMORY: kv, DB: db }, true);
  assert.equal(resolved.brain1.url, "https://keep-persistent-colab.trycloudflare.com");
  assert.equal(resolved.brain1.source, "auto-register");
});
