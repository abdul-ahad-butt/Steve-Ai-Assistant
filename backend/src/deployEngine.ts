/**
 * Steve Autonomous Deployment & Storage Lifecycle Engine
 *
 * 1. GitHub REST & Git Data API Multi-File Auto-Commit/Push (Zero Local Terminal Required)
 * 2. Cloudflare Pages Direct Upload API & Workers Script Upload API
 * 3. Google Drive Folder Upload (OAuth REST API v3 + 5TB Vault Webhook) with Strict D1 Purge After Upload
 */

import { syncProjectToDrive, uploadFileToGoogleDriveVault } from "./drive_vault";
import { decryptSecretOrLegacyPlaintext, encryptSecret, maskSecret } from "./cryptoVault";
import {
  getGoogleSlotStatus,
  getValidAccessTokenForSlot,
  saveGoogleOAuthSlot,
} from "./googleOAuth";

function slugifyName(name: string, fallback = "steve-app"): string {
  return (
    String(name || fallback)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || fallback
  );
}

function getMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".html")) return "text/html";
  if (lower.endsWith(".css")) return "text/css";
  if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".md")) return "text/markdown";
  return "text/plain";
}

async function computeCfPageHash(content: string): Promise<string> {
  // Cloudflare Pages Direct Upload uses first 32 hex chars of SHA-256 (or Blake3 hex)
  const enc = new TextEncoder().encode(content);
  const digest = await crypto.subtle.digest("SHA-256", enc);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return hex.slice(0, 32);
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

/**
 * Resolve & decrypt stored integration secrets from D1 user_profile and isolated Google OAuth slots.
 * Lazily migrates any legacy plaintext values to AES-256-GCM ciphertext.
 */
export async function getStoredDeploySecrets(
  db: any,
  env?: any
): Promise<{
  githubToken: string;
  cfApiToken: string;
  cfAccountId: string;
  telegramBotToken: string;
  gmailRequireConfirm: boolean;
  driveClientId: string;
  driveAccessToken: string;
}> {
  const out = {
    githubToken: "",
    cfApiToken: "",
    cfAccountId: "",
    telegramBotToken: "",
    gmailRequireConfirm: false,
    driveClientId: "",
    driveAccessToken: "",
  };
  if (!db) return out;

  try {
    const rows: any = await db
      .prepare(
        "SELECT key, value FROM user_profile WHERE key IN ('steve_github_pat', 'steve_cf_api_token', 'steve_cf_account_id', 'steve_telegram_bot_token', 'steve_gmail_require_confirm', 'steve_drive_client_id', 'steve_drive_access_token')"
      )
      .all();

    let legacyDriveClient = "";
    let legacyDriveToken = "";

    for (const r of rows?.results || []) {
      const k = String(r.key || "");
      const rawVal = String(r.value || "").trim();
      if (!rawVal) continue;

      if (k === "steve_cf_account_id") {
        out.cfAccountId = rawVal;
        continue;
      }
      if (k === "steve_gmail_require_confirm") {
        out.gmailRequireConfirm = rawVal.toLowerCase() === "true";
        continue;
      }

      const dec = await decryptSecretOrLegacyPlaintext(rawVal, env).catch(() => ({
        value: "",
        needsMigration: false,
      }));
      if (dec.needsMigration && dec.value && (k === "steve_github_pat" || k === "steve_cf_api_token" || k === "steve_telegram_bot_token")) {
        const reEnc = await encryptSecret(dec.value, env).catch(() => "");
        if (reEnc) {
          await db
            .prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)")
            .bind(k, reEnc)
            .run()
            .catch(() => {});
        }
      }

      if (k === "steve_github_pat") out.githubToken = dec.value;
      if (k === "steve_cf_api_token") out.cfApiToken = dec.value;
      if (k === "steve_telegram_bot_token") out.telegramBotToken = dec.value;
      if (k === "steve_drive_client_id") legacyDriveClient = dec.value;
      if (k === "steve_drive_access_token") legacyDriveToken = dec.value;
    }

    // Strictly resolve Drive OAuth from isolated 'drive_5tb_vault' slot (migrate legacy key one-time if empty)
    const driveSlot = await getValidAccessTokenForSlot(db, env, "drive_5tb_vault");
    if (driveSlot) {
      out.driveAccessToken = driveSlot.accessToken;
      const driveStatus = await getGoogleSlotStatus(db, "drive_5tb_vault");
      out.driveClientId = driveStatus.clientId;
    } else if (legacyDriveToken || legacyDriveClient) {
      await saveGoogleOAuthSlot(db, env, {
        slot: "drive_5tb_vault",
        accessToken: legacyDriveToken,
        clientId: legacyDriveClient,
      }).catch(() => {});
      await db.prepare("DELETE FROM user_profile WHERE key IN ('steve_drive_access_token', 'steve_drive_client_id')").run().catch(() => {});
      out.driveAccessToken = legacyDriveToken;
      out.driveClientId = legacyDriveClient;
    }
  } catch {}
  return out;
}

/**
 * Returns ONLY non-secret status + masked credential indicators (never raw keys or tokens).
 */
export async function getMaskedDeploySecrets(db: any, env?: any) {
  const s = await getStoredDeploySecrets(db, env);
  const gmailSlot = await getGoogleSlotStatus(db, "gmail_primary");
  const driveSlot = await getGoogleSlotStatus(db, "drive_5tb_vault");
  return {
    hasGithubToken: Boolean(s.githubToken),
    githubMasked: s.githubToken ? maskSecret(s.githubToken) : "",
    hasCfToken: Boolean(s.cfApiToken),
    cfTokenMasked: s.cfApiToken ? maskSecret(s.cfApiToken) : "",
    cfAccountId: s.cfAccountId || "",
    hasTelegramToken: Boolean(s.telegramBotToken || env?.TELEGRAM_BOT_TOKEN),
    telegramMasked: s.telegramBotToken ? maskSecret(s.telegramBotToken) : "",
    gmailRequireConfirm: s.gmailRequireConfirm,
    encrypted: true,
    driveClientId: driveSlot.clientId || "",
    hasDriveToken: driveSlot.connected,
    gmailAccount: gmailSlot,
    driveAccount: driveSlot,
  };
}

export async function saveDeploySecrets(
  db: any,
  secrets: Partial<{
    githubToken: string;
    cfApiToken: string;
    cfAccountId: string;
    telegramBotToken: string;
    gmailRequireConfirm: boolean;
    driveClientId: string;
    driveAccessToken: string;
  }>,
  env?: any
): Promise<void> {
  if (!db) return;
  try {
    await db
      .prepare("CREATE TABLE IF NOT EXISTS user_profile (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)")
      .run();

    const secretMap: Array<[string, string | undefined]> = [
      ["steve_github_pat", secrets.githubToken],
      ["steve_cf_api_token", secrets.cfApiToken],
      ["steve_telegram_bot_token", secrets.telegramBotToken],
    ];
    for (const [k, v] of secretMap) {
      if (typeof v === "string" && v.trim()) {
        const enc = await encryptSecret(v.trim(), env);
        await db
          .prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)")
          .bind(k, enc)
          .run();
      }
    }

    if (typeof secrets.cfAccountId === "string" && secrets.cfAccountId.trim()) {
      await db
        .prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES ('steve_cf_account_id', ?, CURRENT_TIMESTAMP)")
        .bind(secrets.cfAccountId.trim())
        .run();
    }

    if (typeof secrets.gmailRequireConfirm === "boolean") {
      await db
        .prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at) VALUES ('steve_gmail_require_confirm', ?, CURRENT_TIMESTAMP)")
        .bind(String(secrets.gmailRequireConfirm))
        .run();
    }

    if (
      (typeof secrets.driveClientId === "string" && secrets.driveClientId.trim()) ||
      (typeof secrets.driveAccessToken === "string" && secrets.driveAccessToken.trim())
    ) {
      await saveGoogleOAuthSlot(db, env, {
        slot: "drive_5tb_vault",
        clientId: secrets.driveClientId?.trim() || undefined,
        accessToken: secrets.driveAccessToken?.trim() || undefined,
      });
    }
  } catch {}
}

/**
 * Push all project files directly to GitHub via Git Data API.
 */
export async function pushProjectToGitHub(params: {
  files: Record<string, string>;
  repoUrlOrName: string;
  branch?: string;
  commitMessage?: string;
  githubToken?: string;
  isPrivate?: boolean;
  db?: any;
  env?: any;
}): Promise<{
  success: boolean;
  needsAuth?: boolean;
  repoUrl?: string;
  owner?: string;
  repo?: string;
  branch?: string;
  commitSha?: string;
  pushedFiles?: number;
  error?: string;
}> {
  const stored = await getStoredDeploySecrets(params.db, params.env);
  const token = (params.githubToken || stored.githubToken || params.env?.GITHUB_TOKEN || "").trim();

  if (!token) {
    return {
      success: false,
      needsAuth: true,
      error: "GitHub Personal Access Token (PAT) is required to push files. Please paste your GitHub PAT (with repo scope).",
    };
  }

  // Persist PAT encrypted at rest if supplied freshly
  if (params.githubToken && params.db) {
    await saveDeploySecrets(params.db, { githubToken: params.githubToken }, params.env);
  }

  const ghHeaders: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "Steve-AI-Deployer/4.5",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  try {
    // 1. Identify authenticated GitHub user
    const userRes = await fetch("https://api.github.com/user", { headers: ghHeaders });
    if (!userRes.ok) {
      return {
        success: false,
        needsAuth: userRes.status === 401 || userRes.status === 403,
        error: `GitHub authentication failed (HTTP ${userRes.status}). Check your PAT permissions (needs 'repo' scope).`,
      };
    }
    const userData: any = await userRes.json();
    const authUser = String(userData.login || "").trim();

    // 2. Parse owner/repo from URL or short name
    let rawRepo = (params.repoUrlOrName || "steve-generated-app").trim();
    rawRepo = rawRepo.replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");

    let owner = authUser;
    let repo = rawRepo;
    if (rawRepo.includes("/")) {
      const parts = rawRepo.split("/").filter(Boolean);
      owner = parts[0];
      repo = slugifyName(parts[1] || "steve-app");
    } else {
      repo = slugifyName(rawRepo || "steve-app");
    }

    const branch = (params.branch || "main").trim();
    const commitMsg = (params.commitMessage || `feat: autonomous deploy via Steve AI (${Object.keys(params.files).length} files)`).trim();

    // 3. Check if repository exists; create if not
    const repoCheckRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers: ghHeaders });
    let repoHtmlUrl = `https://github.com/${owner}/${repo}`;

    if (repoCheckRes.status === 404) {
      if (owner.toLowerCase() === authUser.toLowerCase()) {
        const createRes = await fetch("https://api.github.com/user/repos", {
          method: "POST",
          headers: ghHeaders,
          body: JSON.stringify({
            name: repo,
            private: Boolean(params.isPrivate),
            auto_init: true,
            description: "Autonomously built and pushed by Steve AI Workspace",
          }),
        });
        if (!createRes.ok) {
          const errData: any = await createRes.json().catch(() => ({}));
          return {
            success: false,
            error: `Failed to create repo '${repo}': ${errData.message || createRes.status}`,
          };
        }
        const created: any = await createRes.json();
        repoHtmlUrl = created.html_url || repoHtmlUrl;
        // Brief pause for GitHub initial commit initialization
        await new Promise((r) => setTimeout(r, 1200));
      } else {
        return {
          success: false,
          needsAuth: true,
          error: `Repository '${owner}/${repo}' returned 404 (not found or private access denied).`,
        };
      }
    } else if (!repoCheckRes.ok) {
      return {
        success: false,
        needsAuth: repoCheckRes.status === 401 || repoCheckRes.status === 403,
        error: `Cannot access repository '${owner}/${repo}' (HTTP ${repoCheckRes.status}).`,
      };
    }

    // 4. Fetch latest commit SHA on target branch (seed README if repo is empty 409/404)
    let baseTreeSha: string | null = null;
    let parentCommitSha: string | null = null;

    let refRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, {
      headers: ghHeaders,
    });

    if (refRes.status === 409 || refRes.status === 404) {
      // Check default branch or seed initial file via Contents API
      await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/README.md`, {
        method: "PUT",
        headers: ghHeaders,
        body: JSON.stringify({
          message: "chore: initialize repository via Steve AI",
          content: toBase64Utf8(`# ${repo}\n\nBuilt autonomously by Steve AI.\n`),
          branch,
        }),
      });
      await new Promise((r) => setTimeout(r, 800));
      refRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`, {
        headers: ghHeaders,
      });
    }

    if (refRes.ok) {
      const refData: any = await refRes.json();
      parentCommitSha = refData?.object?.sha || null;
      if (parentCommitSha) {
        const commitRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/commits/${parentCommitSha}`, {
          headers: ghHeaders,
        });
        if (commitRes.ok) {
          const commitData: any = await commitRes.json();
          baseTreeSha = commitData?.tree?.sha || null;
        }
      }
    }

    // 5. Create Blobs for every file
    const fileEntries = Object.entries(params.files || {});
    if (fileEntries.length === 0) {
      return { success: false, error: "Project contains no files to push." };
    }

    const treeItems: Array<{ path: string; mode: string; type: string; sha: string }> = [];
    for (const [rawPath, content] of fileEntries) {
      const cleanPath = rawPath.replace(/^\/+/, "");
      const blobRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/blobs`, {
        method: "POST",
        headers: ghHeaders,
        body: JSON.stringify({
          content: String(content || ""),
          encoding: "utf-8",
        }),
      });
      if (!blobRes.ok) {
        const bErr: any = await blobRes.json().catch(() => ({}));
        throw new Error(`Failed creating blob for ${cleanPath}: ${bErr.message || blobRes.status}`);
      }
      const blobData: any = await blobRes.json();
      treeItems.push({
        path: cleanPath,
        mode: "100644",
        type: "blob",
        sha: blobData.sha,
      });
    }

    // 6. Create Tree
    const treeBody: any = { tree: treeItems };
    if (baseTreeSha) treeBody.base_tree = baseTreeSha;
    const treeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees`, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify(treeBody),
    });
    if (!treeRes.ok) {
      const tErr: any = await treeRes.json().catch(() => ({}));
      throw new Error(`Failed creating git tree: ${tErr.message || treeRes.status}`);
    }
    const treeData: any = await treeRes.json();

    // 7. Create Commit
    const commitBody: any = {
      message: commitMsg,
      tree: treeData.sha,
      parents: parentCommitSha ? [parentCommitSha] : [],
    };
    const newCommitRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/commits`, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify(commitBody),
    });
    if (!newCommitRes.ok) {
      const cErr: any = await newCommitRes.json().catch(() => ({}));
      throw new Error(`Failed creating git commit: ${cErr.message || newCommitRes.status}`);
    }
    const newCommitData: any = await newCommitRes.json();

    // 8. Update or create branch ref
    if (parentCommitSha) {
      const patchRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
        method: "PATCH",
        headers: ghHeaders,
        body: JSON.stringify({ sha: newCommitData.sha, force: true }),
      });
      if (!patchRes.ok) {
        const pErr: any = await patchRes.json().catch(() => ({}));
        throw new Error(`Failed updating branch ref '${branch}': ${pErr.message || patchRes.status}`);
      }
    } else {
      const createRefRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/refs`, {
        method: "POST",
        headers: ghHeaders,
        body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: newCommitData.sha }),
      });
      if (!createRefRes.ok) {
        const crErr: any = await createRefRes.json().catch(() => ({}));
        throw new Error(`Failed creating branch ref '${branch}': ${crErr.message || createRefRes.status}`);
      }
    }

    return {
      success: true,
      repoUrl: repoHtmlUrl,
      owner,
      repo,
      branch,
      commitSha: newCommitData.sha,
      pushedFiles: treeItems.length,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || String(err),
    };
  }
}

/**
 * Deploy frontend to Cloudflare Pages (Direct Upload API or Deploy Hook)
 * and/or backend script to Cloudflare Workers API.
 */
export async function deployToCloudflare(params: {
  projectName: string;
  files: Record<string, string>;
  apiToken?: string;
  accountId?: string;
  deployHookUrl?: string;
  target?: "pages" | "worker" | "both";
  db?: any;
  env?: any;
}): Promise<{
  success: boolean;
  needsAuth?: boolean;
  deployMode: string;
  deployUrl?: string;
  workerUrl?: string;
  instructions?: string[];
  error?: string;
}> {
  const stored = await getStoredDeploySecrets(params.db, params.env);
  const apiToken = (params.apiToken || stored.cfApiToken || params.env?.CLOUDFLARE_API_TOKEN || "").trim();
  const accountId = (params.accountId || stored.cfAccountId || params.env?.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const projectSlug = slugifyName(params.projectName, "steve-app");

  if (params.apiToken || params.accountId) {
    await saveDeploySecrets(params.db, { cfApiToken: params.apiToken, cfAccountId: params.accountId }, params.env);
  }

  // Option A: Cloudflare Pages Deploy Hook URL
  if (params.deployHookUrl && params.deployHookUrl.startsWith("https://api.cloudflare.com/")) {
    const hookRes = await fetch(params.deployHookUrl, { method: "POST" });
    if (hookRes.ok) {
      return {
        success: true,
        deployMode: "pages-deploy-hook",
        deployUrl: `https://${projectSlug}.pages.dev`,
      };
    }
    return {
      success: false,
      deployMode: "pages-deploy-hook",
      error: `Deploy hook returned HTTP ${hookRes.status}`,
    };
  }

  if (!apiToken || !accountId) {
    return {
      success: false,
      needsAuth: true,
      deployMode: "cli-fallback",
      deployUrl: `https://${projectSlug}.pages.dev`,
      instructions: [
        `npx wrangler pages deploy dist --project-name ${projectSlug}`,
        `npx wrangler deploy`,
      ],
      error: "Cloudflare API Token & Account ID are required for direct 1-click cloud deploy.",
    };
  }

  const cfHeaders: Record<string, string> = {
    Authorization: `Bearer ${apiToken}`,
    "Content-Type": "application/json",
  };

  let pagesUrl = "";
  let workerUrl = "";
  const target = params.target || "both";

  try {
    // 1. Deploy Frontend static files to Cloudflare Pages via Direct Upload API
    if (target === "pages" || target === "both") {
      // Ensure Pages project exists
      const getProj = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectSlug}`,
        { headers: cfHeaders }
      );
      if (getProj.status === 404) {
        const createProj = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects`,
          {
            method: "POST",
            headers: cfHeaders,
            body: JSON.stringify({
              name: projectSlug,
              production_branch: "main",
            }),
          }
        );
        if (!createProj.ok) {
          const e: any = await createProj.json().catch(() => ({}));
          throw new Error(`Failed creating Pages project '${projectSlug}': ${e?.errors?.[0]?.message || createProj.status}`);
        }
      }

      // Filter static frontend files
      const staticFiles = Object.entries(params.files).filter(([path]) => {
        const lower = path.toLowerCase();
        return !lower.endsWith("worker.js") && !lower.endsWith("worker.ts") && !lower.includes("backend/");
      });

      if (staticFiles.length > 0) {
        // Get upload JWT
        const tokenRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectSlug}/upload-token`,
          { headers: cfHeaders }
        );
        if (!tokenRes.ok) {
          const te: any = await tokenRes.json().catch(() => ({}));
          throw new Error(`Failed getting Pages upload token: ${te?.errors?.[0]?.message || tokenRes.status}`);
        }
        const tokenJson: any = await tokenRes.json();
        const uploadJwt = tokenJson?.result?.jwt;

        if (!uploadJwt) {
          throw new Error("Cloudflare returned empty Pages upload token.");
        }

        const manifest: Record<string, string> = {};
        const payloadBatch: Array<{ key: string; value: string; metadata: { contentType: string }; base64: boolean }> = [];
        const hashes: string[] = [];

        for (const [relPath, content] of staticFiles) {
          const normalized = "/" + relPath.replace(/^\/+/, "");
          const strContent = String(content || "");
          const hash = await computeCfPageHash(strContent);
          manifest[normalized] = hash;
          hashes.push(hash);
          payloadBatch.push({
            key: hash,
            value: toBase64Utf8(strContent),
            metadata: { contentType: getMimeType(relPath) },
            base64: true,
          });
        }

        // Upload asset blobs
        const uploadRes = await fetch("https://api.cloudflare.com/client/v4/pages/assets/upload", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${uploadJwt}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payloadBatch),
        });
        if (!uploadRes.ok) {
          const ue: any = await uploadRes.json().catch(() => ({}));
          throw new Error(`Pages asset upload failed: ${ue?.errors?.[0]?.message || uploadRes.status}`);
        }

        // Upsert hashes
        await fetch("https://api.cloudflare.com/client/v4/pages/assets/upsert-hashes", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${uploadJwt}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ hashes }),
        });

        // Finalize deployment
        const form = new FormData();
        form.append("manifest", JSON.stringify(manifest));
        const depRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${projectSlug}/deployments`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${apiToken}` },
            body: form,
          }
        );
        if (!depRes.ok) {
          const de: any = await depRes.json().catch(() => ({}));
          throw new Error(`Pages deployment finalization failed: ${de?.errors?.[0]?.message || depRes.status}`);
        }
        const depJson: any = await depRes.json();
        pagesUrl = depJson?.result?.url || `https://${projectSlug}.pages.dev`;
      }
    }

    // 2. Deploy Backend Worker script if present
    if (target === "worker" || target === "both") {
      const workerKey = Object.keys(params.files).find((k) =>
        ["worker.js", "backend/worker.js", "backend/index.js", "server.js"].includes(k.toLowerCase())
      );
      if (workerKey) {
        const workerSlug = `${projectSlug}-api`;
        const workerForm = new FormData();
        workerForm.append(
          "metadata",
          JSON.stringify({
            main_module: "worker.mjs",
            compatibility_date: "2024-10-22",
          })
        );
        workerForm.append(
          "worker.mjs",
          new Blob([params.files[workerKey]], { type: "application/javascript+module" }),
          "worker.mjs"
        );

        const wRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${workerSlug}`,
          {
            method: "PUT",
            headers: { Authorization: `Bearer ${apiToken}` },
            body: workerForm,
          }
        );
        if (wRes.ok) {
          await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${workerSlug}/subdomain`,
            {
              method: "POST",
              headers: cfHeaders,
              body: JSON.stringify({ enabled: true }),
            }
          ).catch(() => {});

          const subRes = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/subdomain`,
            { headers: cfHeaders }
          ).catch(() => null);
          let subdomain = "workers";
          if (subRes?.ok) {
            const sj: any = await subRes.json().catch(() => ({}));
            if (sj?.result?.subdomain) subdomain = sj.result.subdomain;
          }
          workerUrl = `https://${workerSlug}.${subdomain}.workers.dev`;
        }
      }
    }

    return {
      success: true,
      deployMode: "direct-cloudflare-api",
      deployUrl: pagesUrl || workerUrl || `https://${projectSlug}.pages.dev`,
      workerUrl: workerUrl || undefined,
    };
  } catch (err: any) {
    return {
      success: false,
      deployMode: "direct-cloudflare-api",
      error: err?.message || String(err),
    };
  }
}

/**
 * Upload entire project folder to Google Drive (via OAuth REST API v3 OR 5TB Apps Script Webhook),
 * and STRICTLY delete the project from D1 upon confirmed HTTP 200 upload!
 */
export async function saveProjectToGoogleDriveAndPurgeD1(params: {
  projectId: string;
  projectName: string;
  framework: string;
  files: Record<string, string>;
  driveAccessToken?: string;
  db: any;
  env: any;
}): Promise<{
  success: boolean;
  purgedFromD1: boolean;
  driveViewUrl?: string;
  driveFolderId?: string;
  mode?: "google_oauth_api" | "apps_script_vault";
  error?: string;
}> {
  const folderName = slugifyName(params.projectName, "steve-project");

  if (params.driveAccessToken && params.db) {
    await saveGoogleOAuthSlot(params.db, params.env, {
      slot: "drive_5tb_vault",
      accessToken: params.driveAccessToken,
    });
  }

  // Strictly resolve ONLY from isolated 'drive_5tb_vault' slot (never reads 'gmail_primary')
  const driveAuth = await getValidAccessTokenForSlot(params.db, params.env, "drive_5tb_vault");
  const accessToken = (params.driveAccessToken || driveAuth?.accessToken || "").trim();

  // Mode 1: Direct Google Drive REST API v3 using User's 5TB Drive Vault OAuth Token
  if (accessToken) {
    try {
      const authHeaders = { Authorization: `Bearer ${accessToken}` };

      // 1a. Find or create root folder "Steve AI Projects"
      let rootId = "";
      const searchRoot = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent("name='Steve AI Projects' and mimeType='application/vnd.google-apps.folder' and trashed=false")}&fields=files(id,name)`,
        { headers: authHeaders }
      );
      if (searchRoot.ok) {
        const srJson: any = await searchRoot.json();
        rootId = srJson?.files?.[0]?.id || "";
      } else if (searchRoot.status === 401) {
        return {
          success: false,
          purgedFromD1: false,
          error: "5TB Google Drive OAuth token expired or invalid. Reconnect Account B (5TB Google Drive Vault) in Settings.",
        };
      }

      if (!rootId) {
        const mkRoot = await fetch("https://www.googleapis.com/drive/v3/files", {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Steve AI Projects", mimeType: "application/vnd.google-apps.folder" }),
        });
        if (!mkRoot.ok) {
          throw new Error(`Failed creating root Drive folder (HTTP ${mkRoot.status})`);
        }
        const mkJson: any = await mkRoot.json();
        rootId = mkJson.id;
      }

      // 1b. Create project folder inside "Steve AI Projects"
      const mkProj = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,webViewLink", {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: folderName,
          mimeType: "application/vnd.google-apps.folder",
          parents: [rootId],
        }),
      });
      if (!mkProj.ok) {
        throw new Error(`Failed creating project folder in Google Drive (HTTP ${mkProj.status})`);
      }
      const projFolder: any = await mkProj.json();
      const projFolderId = projFolder.id;
      if (!projFolderId) {
        throw new Error("Google Drive folder creation did not return a verified folder ID.");
      }
      const driveViewUrl = projFolder.webViewLink || `https://drive.google.com/drive/folders/${projFolderId}`;

      // 1c. Upload every file inside the project folder (multipart or resumable >=256KB)
      let verifiedUploads = 0;
      for (const [relPath, content] of Object.entries(params.files)) {
        const cleanFileName = relPath.replace(/\//g, "__");
        const uploaded = await uploadFileToGoogleDriveVault({
          accessToken,
          parentFolderId: projFolderId,
          fileName: cleanFileName,
          mimeType: getMimeType(relPath),
          content: String(content || ""),
        });
        if (!uploaded.id) {
          throw new Error(`Upload verification failed for '${cleanFileName}': missing Google Drive fileId.`);
        }
        verifiedUploads++;
      }

      if (verifiedUploads === 0) {
        throw new Error("No files uploaded to Google Drive.");
      }

      // Confirmed HTTP 200 uploads + verified fileIds -> Purge project from D1!
      let purged = false;
      if (params.db && params.projectId) {
        await params.db.prepare("DELETE FROM saved_projects WHERE id = ? OR slug = ?").bind(params.projectId, params.projectId).run();
        purged = true;
      }

      return {
        success: true,
        purgedFromD1: purged,
        driveViewUrl,
        driveFolderId: projFolderId,
        mode: "google_oauth_api",
      };
    } catch (err: any) {
      return {
        success: false,
        purgedFromD1: false,
        error: err?.message || String(err),
      };
    }
  }

  // Mode 2: 5TB Apps Script Drive Vault Bridge
  const vaultRes = await syncProjectToDrive(
    {
      id: params.projectId || `proj_${Date.now()}`,
      name: folderName,
      slug: folderName,
      framework: params.framework || "pwa",
      files: params.files,
    },
    params.env
  );

  if (!vaultRes.success) {
    return {
      success: false,
      purgedFromD1: false,
      error: vaultRes.error || "Google Drive upload failed — project kept safely in D1.",
    };
  }

  // Strict Purge-After-Drive Rule: confirmed upload -> remove from D1!
  let purged = false;
  if (params.db && params.projectId) {
    try {
      await params.db.prepare("DELETE FROM saved_projects WHERE id = ? OR slug = ?").bind(params.projectId, params.projectId).run();
      purged = true;
    } catch {}
  }

  return {
    success: true,
    purgedFromD1: purged,
    driveViewUrl: vaultRes.driveViewUrl || (vaultRes.driveFileId ? `https://drive.google.com/file/d/${vaultRes.driveFileId}/view` : "https://drive.google.com/"),
    driveFolderId: vaultRes.driveFileId,
    mode: "apps_script_vault",
  };
}
