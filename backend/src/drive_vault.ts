/**
 * 5TB Google Drive Cloud Storage Vault Bridge
 * Connects Cloudflare Edge Worker and Google Colab Brain to Google Drive for zero-cost bulk storage.
 * Automatically mirrors generated projects, skills, chat session archives, and tool scripts
 * into Steve_AI_5TB_Vault/ on Google Drive.
 */

import { decryptSecretOrLegacyPlaintext } from "./cryptoVault";
import { getValidAccessTokenForSlot } from "./googleOAuth";

export interface DriveSyncResult {
  success: boolean;
  driveFileId?: string;
  driveViewUrl?: string;
  folder?: string;
  latencyMs?: number;
  error?: string;
}

export interface DriveVaultStatus {
  linked: boolean;
  webhookConfigured: boolean;
  webhookUrl?: string;
  vaultFolder: string;
  lastSync?: string;
  totalProjectsSynced: number;
  totalSkillsSynced: number;
  totalChatsSynced: number;
  latencyMs?: number;
}

// Live 5TB Google Drive Apps Script Web App URL default
export const DEFAULT_DRIVE_VAULT_URL = "https://script.google.com/macros/s/AKfycbyGE7DYYaylfz8AFmNHw2tbOsVx4EiH6qwKuflApX4coioUxhWTXvYztchlf5s2tUB8/exec";

// In-memory cache for dynamic Google Drive Webhook URL
let activeDriveWebhookUrl: string | null = null;
let lastDriveConfigCheck = 0;

export async function resolveDriveWebhookUrl(env: any): Promise<string> {
  const now = Date.now();
  if (activeDriveWebhookUrl && now - lastDriveConfigCheck < 15000) {
    return activeDriveWebhookUrl;
  }

  // 1. Check D1 system_config
  const db = env.DB || (env as any).STEVE_DB;
  if (db) {
    try {
      const row: any = await db
        .prepare("SELECT value FROM system_config WHERE key = 'GOOGLE_DRIVE_VAULT_WEBHOOK_URL' LIMIT 1")
        .first();
      if (row?.value && typeof row.value === "string" && row.value.trim()) {
        const dec = await decryptSecretOrLegacyPlaintext(row.value.trim(), env);
        activeDriveWebhookUrl = dec.value;
        lastDriveConfigCheck = now;
        return activeDriveWebhookUrl || DEFAULT_DRIVE_VAULT_URL;
      }
    } catch {}
  }

  // 2. Check KV
  if (env.KV_MEMORY) {
    try {
      const kvVal = await env.KV_MEMORY.get("GOOGLE_DRIVE_VAULT_WEBHOOK_URL");
      if (kvVal && typeof kvVal === "string" && kvVal.trim()) {
        const dec = await decryptSecretOrLegacyPlaintext(kvVal.trim(), env);
        activeDriveWebhookUrl = dec.value;
        lastDriveConfigCheck = now;
        return activeDriveWebhookUrl || DEFAULT_DRIVE_VAULT_URL;
      }
    } catch {}
  }

  // 3. Fallback to env binding
  const fromEnv = (env.GOOGLE_DRIVE_VAULT_WEBHOOK_URL || "").trim();
  if (fromEnv) {
    activeDriveWebhookUrl = fromEnv;
    lastDriveConfigCheck = now;
    return activeDriveWebhookUrl || DEFAULT_DRIVE_VAULT_URL;
  }

  // 4. Default to live 5TB Drive Apps Script Web App URL
  activeDriveWebhookUrl = DEFAULT_DRIVE_VAULT_URL;
  lastDriveConfigCheck = now;
  return DEFAULT_DRIVE_VAULT_URL;
}

export function setActiveDriveWebhookUrl(url: string) {
  activeDriveWebhookUrl = (url || "").trim();
  lastDriveConfigCheck = Date.now();
}

async function parseDriveWebhookJson(res: Response): Promise<{ ok: true; data: any } | { ok: false; error: string }> {
  const raw = await res.text().catch(() => "");
  if (!res.ok) {
    return { ok: false, error: `Drive webhook returned HTTP ${res.status}: ${res.statusText}` };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Drive webhook returned an empty response body instead of JSON confirmation." };
  }
  let data: any;
  try {
    data = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: "Google Apps Script returned a non-JSON / HTML response instead of JSON confirmation. Check Web App access (Anyone) or use Google Drive OAuth.",
    };
  }
  if (!data || typeof data !== "object" || data.status === "error" || data.error) {
    return { ok: false, error: String(data?.error || "Drive Apps Script reported an upload error.") };
  }
  const verified = data.status === "ok" || data.status === "success" || data.success === true || data.ok === true || Boolean(data.fileId);
  if (!verified) {
    return { ok: false, error: "Drive webhook response lacked explicit status:'ok' or fileId confirmation." };
  }
  return { ok: true, data };
}

/**
 * Pings Google Drive Webhook Bridge to verify connectivity.
 */
export async function testDriveConnection(webhookUrl: string): Promise<{
  connected: boolean;
  latencyMs: number;
  folder: string;
  error?: string;
}> {
  const startTime = Date.now();
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl) {
    return { connected: false, latencyMs: 0, folder: "Steve_AI_5TB_Vault", error: "No Drive Webhook URL provided" };
  }

  try {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 8000);

    const res = await fetch(cleanUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DriveVault/3.0" },
      body: JSON.stringify({ action: "ping", timestamp: new Date().toISOString() }),
      signal: ctrl.signal,
    });
    clearTimeout(timeout);

    const latencyMs = Date.now() - startTime;
    const parsed = await parseDriveWebhookJson(res);
    if (parsed.ok) {
      return {
        connected: true,
        latencyMs,
        folder: parsed.data.folder || "Steve_AI_5TB_Vault",
      };
    }

    return {
      connected: false,
      latencyMs,
      folder: "Steve_AI_5TB_Vault",
      error: parsed.error,
    };
  } catch (err: any) {
    return {
      connected: false,
      latencyMs: Date.now() - startTime,
      folder: "Steve_AI_5TB_Vault",
      error: err.message || "Failed to reach Google Drive Webhook",
    };
  }
}

/**
 * Generic sync helper for any category to 5TB Google Drive Vault.
 * Uses standard { category: "Projects" | "Chats" | "Skills" | "Tools", fileName, data }
 */
export async function syncVaultItemToDrive(
  item: {
    category: "Projects" | "Chats" | "Skills" | "Tools";
    fileName: string;
    data: any;
    action?: string;
  },
  env: any
): Promise<DriveSyncResult> {
  const webhookUrl = await resolveDriveWebhookUrl(env);
  if (!webhookUrl) {
    return { success: false, error: "Google Drive Vault Webhook is not configured" };
  }

  const startTime = Date.now();
  try {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 12000);

    const payload = {
      action: item.action || `save_${item.category.toLowerCase()}`,
      category: item.category,
      folder: item.category,
      fileName: item.fileName,
      data: item.data,
      timestamp: new Date().toISOString(),
    };

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DriveVault/3.0" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    clearTimeout(timeout);

    const parsed = await parseDriveWebhookJson(res);
    if (parsed.ok) {
      return {
        success: true,
        driveFileId: parsed.data.fileId || `drive_${item.category.toLowerCase()}_${Date.now()}`,
        driveViewUrl: parsed.data.viewUrl || "",
        folder: `Steve_AI_5TB_Vault/${item.category}`,
        latencyMs: Date.now() - startTime,
      };
    }
    return { success: false, error: parsed.error };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed syncing item to Drive Vault" };
  }
}

/**
 * Syncs a full project (files, code, framework) into 5TB Google Drive Vault /Projects.
 */
export async function syncProjectToDrive(
  project: {
    id: string;
    name: string;
    slug: string;
    framework: string;
    files: Record<string, string>;
  },
  env: any
): Promise<DriveSyncResult> {
  const webhookUrl = await resolveDriveWebhookUrl(env);
  if (!webhookUrl) {
    return { success: false, error: "Google Drive Vault Webhook is not configured" };
  }

  const startTime = Date.now();
  try {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 15000);

    const fileName = `${project.slug || "project"}_${project.id || Date.now()}.json`;
    const dataObj = {
      projectId: project.id,
      slug: project.slug,
      name: project.name,
      framework: project.framework,
      files: project.files,
      timestamp: new Date().toISOString(),
    };

    const payload = {
      action: "save_project",
      category: "Projects",
      folder: "Projects",
      fileName,
      data: dataObj,
      // Root-level fields for backwards compatibility with earlier Apps Script revisions
      projectId: project.id,
      slug: project.slug,
      name: project.name,
      framework: project.framework,
      files: project.files,
      timestamp: new Date().toISOString(),
    };

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DriveVault/3.0" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    clearTimeout(timeout);

    const parsed = await parseDriveWebhookJson(res);
    if (parsed.ok) {
      return {
        success: true,
        driveFileId: parsed.data.fileId || `drive_${project.slug}_${Date.now()}`,
        driveViewUrl: parsed.data.viewUrl || "",
        folder: "Steve_AI_5TB_Vault/Projects",
        latencyMs: Date.now() - startTime,
      };
    }
    return { success: false, error: parsed.error };
  } catch (err: any) {
    return { success: false, error: err.message || "Network error syncing project to Drive" };
  }
}

/**
 * Syncs a learned skill module into 5TB Google Drive Vault /Skills.
 */
export async function syncSkillToDrive(
  skill: {
    id: string;
    domain: string;
    title: string;
    skill_rules_md: string;
    tools_json?: string;
  },
  env: any
): Promise<DriveSyncResult> {
  const webhookUrl = await resolveDriveWebhookUrl(env);
  if (!webhookUrl) {
    return { success: false, error: "Google Drive Vault Webhook is not configured" };
  }

  const startTime = Date.now();
  try {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 12000);

    const fileName = `skill_${skill.domain || "general"}_${skill.id || Date.now()}.json`;
    const dataObj = {
      skillId: skill.id,
      domain: skill.domain,
      title: skill.title,
      rulesMd: skill.skill_rules_md,
      toolsJson: skill.tools_json || "[]",
      timestamp: new Date().toISOString(),
    };

    const payload = {
      action: "save_skill",
      category: "Skills",
      folder: "Skills",
      fileName,
      data: dataObj,
      // Backwards compatibility
      skillId: skill.id,
      domain: skill.domain,
      title: skill.title,
      rulesMd: skill.skill_rules_md,
      toolsJson: skill.tools_json || "[]",
      timestamp: new Date().toISOString(),
    };

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DriveVault/3.0" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    clearTimeout(timeout);

    const parsed = await parseDriveWebhookJson(res);
    if (parsed.ok) {
      return {
        success: true,
        driveFileId: parsed.data.fileId || `drive_skill_${skill.domain}`,
        driveViewUrl: parsed.data.viewUrl || "",
        folder: "Steve_AI_5TB_Vault/Skills",
        latencyMs: Date.now() - startTime,
      };
    }
    return { success: false, error: parsed.error };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Syncs chat session archives into 5TB Google Drive Vault /Chats.
 */
export async function syncChatSessionToDrive(
  session: {
    id: string;
    title: string;
    messages: Array<{ role: string; content: string; thought_process?: string; created_at?: string }>;
  },
  env: any
): Promise<DriveSyncResult> {
  const webhookUrl = await resolveDriveWebhookUrl(env);
  if (!webhookUrl) {
    return { success: false, error: "Google Drive Vault Webhook is not configured" };
  }

  const startTime = Date.now();
  try {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 12000);

    const fileName = `chat_${session.id || Date.now()}.json`;
    const dataObj = {
      sessionId: session.id,
      title: session.title,
      messages: session.messages,
      timestamp: new Date().toISOString(),
    };

    const payload = {
      action: "save_chat",
      category: "Chats",
      folder: "Chats",
      fileName,
      data: dataObj,
      // Backwards compatibility
      sessionId: session.id,
      title: session.title,
      messages: session.messages,
      timestamp: new Date().toISOString(),
    };

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DriveVault/3.0" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    clearTimeout(timeout);

    const parsed = await parseDriveWebhookJson(res);
    if (parsed.ok) {
      return {
        success: true,
        driveFileId: parsed.data.fileId || `drive_chat_${session.id}`,
        driveViewUrl: parsed.data.viewUrl || "",
        folder: "Steve_AI_5TB_Vault/Chats",
        latencyMs: Date.now() - startTime,
      };
    }
    return { success: false, error: parsed.error };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Standalone Google Apps Script source code template that the user can deploy
 * directly on their 5TB Google Drive to act as the permanent cloud bridge.
 */
export const GOOGLE_APPS_SCRIPT_VAULT_TEMPLATE = `
/**
 * Steve 5TB Google Drive Cloud Storage Vault - Google Apps Script Bridge
 * Deploy as Web App -> Execute as: Me -> Who has access: Anyone
 */
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var action = data.action || "ping";
    
    // Get or create root vault folder
    var rootFolders = DriveApp.getFoldersByName("Steve_AI_5TB_Vault");
    var vault = rootFolders.hasNext() ? rootFolders.next() : DriveApp.createFolder("Steve_AI_5TB_Vault");
    
    if (action === "ping") {
      return ContentService.createTextOutput(JSON.stringify({
        status: "ok",
        folder: "Steve_AI_5TB_Vault",
        storageUsed: DriveApp.getStorageUsed()
      })).setMimeType(ContentService.MimeType.JSON);
    }
    
    var subfolderName = data.category || data.folder || "Projects";
    var subfolders = vault.getFoldersByName(subfolderName);
    var subfolder = subfolders.hasNext() ? subfolders.next() : vault.createFolder(subfolderName);
    
    var fileName = data.fileName || "";
    var content = "";
    
    if (!fileName) {
      if (action === "save_project") {
        fileName = (data.slug || "project") + "_" + (data.projectId || Date.now()) + ".json";
      } else if (action === "save_skill") {
        fileName = "skill_" + (data.domain || "general") + ".json";
      } else if (action === "save_chat") {
        fileName = "chat_" + (data.sessionId || Date.now()) + ".json";
      } else {
        fileName = "data_" + Date.now() + ".json";
      }
    }
    
    content = JSON.stringify(data.data !== undefined ? data.data : data, null, 2);
    
    // Overwrite or create
    var existingFiles = subfolder.getFilesByName(fileName);
    var file;
    if (existingFiles.hasNext()) {
      file = existingFiles.next();
      file.setContent(content);
    } else {
      file = subfolder.createFile(fileName, content, MimeType.PLAIN_TEXT);
    }
    
    return ContentService.createTextOutput(JSON.stringify({
      status: "ok",
      fileId: file.getId(),
      fileName: fileName,
      viewUrl: file.getUrl()
    })).setMimeType(ContentService.MimeType.JSON);
    
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}
`.trim();

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
}

/**
 * Queries real storage quota strictly from the isolated 'drive_5tb_vault' OAuth slot.
 * Never reads from 'gmail_primary'.
 */
export async function getDriveVaultQuota(
  db: any,
  env: any
): Promise<{
  connected: boolean;
  mode: "google_oauth_api" | "apps_script_vault" | "offline";
  email: string;
  displayName: string;
  usageBytes: number;
  limitBytes: number;
  usageFormatted: string;
  limitFormatted: string;
  percentUsed: number;
  error?: string;
}> {
  const driveAuth = await getValidAccessTokenForSlot(db, env, "drive_5tb_vault");
  if (driveAuth) {
    try {
      const res = await fetch(
        "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName),storageQuota(usage,limit,usageInDrive)",
        { headers: { Authorization: `Bearer ${driveAuth.accessToken}` } }
      );
      if (res.ok) {
        const data: any = await res.json();
        const email = String(data?.user?.emailAddress || driveAuth.email || "");
        const displayName = String(data?.user?.displayName || driveAuth.displayName || "");
        const usageBytes = Number(data?.storageQuota?.usage || 0);
        const limitBytes = Number(data?.storageQuota?.limit || 0);

        if (db) {
          await db
            .prepare(
              "UPDATE google_oauth_accounts SET email = ?, display_name = ?, storage_used_bytes = ?, storage_limit_bytes = ?, updated_at = ? WHERE slot = 'drive_5tb_vault'"
            )
            .bind(email, displayName, usageBytes, limitBytes, Date.now())
            .run()
            .catch(() => {});
        }

        const percentUsed = limitBytes > 0 ? Math.min(100, Math.round((usageBytes / limitBytes) * 1000) / 10) : 0;
        return {
          connected: true,
          mode: "google_oauth_api",
          email,
          displayName,
          usageBytes,
          limitBytes,
          usageFormatted: formatStorageBytes(usageBytes),
          limitFormatted: limitBytes > 0 ? formatStorageBytes(limitBytes) : "Unlimited",
          percentUsed,
        };
      }
      return {
        connected: false,
        mode: "google_oauth_api",
        email: driveAuth.email,
        displayName: driveAuth.displayName,
        usageBytes: driveAuth.storageUsedBytes,
        limitBytes: driveAuth.storageLimitBytes,
        usageFormatted: formatStorageBytes(driveAuth.storageUsedBytes),
        limitFormatted: driveAuth.storageLimitBytes > 0 ? formatStorageBytes(driveAuth.storageLimitBytes) : "5.0 TB",
        percentUsed: 0,
        error: `Google Drive quota API returned HTTP ${res.status}`,
      };
    } catch (err: any) {
      return {
        connected: false,
        mode: "google_oauth_api",
        email: driveAuth.email,
        displayName: driveAuth.displayName,
        usageBytes: driveAuth.storageUsedBytes,
        limitBytes: driveAuth.storageLimitBytes,
        usageFormatted: formatStorageBytes(driveAuth.storageUsedBytes),
        limitFormatted: "5.0 TB",
        percentUsed: 0,
        error: err?.message || "Failed querying Google Drive quota",
      };
    }
  }

  // Fallback: check configured 5TB Apps Script Webhook
  const webhookUrl = await resolveDriveWebhookUrl(env);
  if (webhookUrl) {
    const ping = await testDriveConnection(webhookUrl);
    return {
      connected: ping.connected,
      mode: "apps_script_vault",
      email: "Apps Script Vault Bridge",
      displayName: ping.folder,
      usageBytes: 0,
      limitBytes: 5 * 1024 * 1024 * 1024 * 1024,
      usageFormatted: "Apps Script Active",
      limitFormatted: "5.0 TB",
      percentUsed: 0,
      error: ping.error,
    };
  }

  return {
    connected: false,
    mode: "offline",
    email: "",
    displayName: "",
    usageBytes: 0,
    limitBytes: 0,
    usageFormatted: "0 B",
    limitFormatted: "0 B",
    percentUsed: 0,
    error: "No 5TB Drive Vault OAuth account or Apps Script webhook configured.",
  };
}

/**
 * Uploads an asset to Google Drive using multipart (<256KB) or Resumable Upload (>=256KB)
 * and strictly requires a verified fileId in Google Drive's JSON response.
 */
export async function uploadFileToGoogleDriveVault(params: {
  accessToken: string;
  parentFolderId: string;
  fileName: string;
  mimeType: string;
  content: string | Uint8Array;
}): Promise<{ id: string; name: string; webViewLink?: string }> {
  const bytes = typeof params.content === "string"
    ? new TextEncoder().encode(params.content)
    : params.content;
  const authHeaders = { Authorization: `Bearer ${params.accessToken}` };

  // Large payloads (>= 256 KB) use Google Drive Resumable Upload API
  if (bytes.byteLength >= 262_144) {
    const initRes = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink",
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": params.mimeType,
          "X-Upload-Content-Length": String(bytes.byteLength),
        },
        body: JSON.stringify({
          name: params.fileName,
          parents: [params.parentFolderId],
        }),
      }
    );
    const sessionUri = initRes.headers.get("location") || "";
    if (!initRes.ok || !sessionUri) {
      throw new Error(`Failed initiating resumable Drive upload for '${params.fileName}' (HTTP ${initRes.status})`);
    }

    const putRes = await fetch(sessionUri, {
      method: "PUT",
      headers: {
        "Content-Type": params.mimeType,
        "Content-Length": String(bytes.byteLength),
      },
      body: bytes,
    });
    const uploaded: any = await putRes.json().catch(() => null);
    if (!putRes.ok || !uploaded?.id) {
      throw new Error(`Resumable Drive upload failed verification for '${params.fileName}' (HTTP ${putRes.status})`);
    }
    return {
      id: String(uploaded.id),
      name: String(uploaded.name || params.fileName),
      webViewLink: uploaded.webViewLink,
    };
  }

  // Standard multipart upload for files < 256 KB
  const textPayload = typeof params.content === "string" ? params.content : new TextDecoder().decode(bytes);
  const boundary = `steve_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const metaPart = JSON.stringify({
    name: params.fileName,
    parents: [params.parentFolderId],
  });
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metaPart}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${params.mimeType}\r\n\r\n` +
    `${textPayload}\r\n` +
    `--${boundary}--`;

  const upRes = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        ...authHeaders,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
  const upData: any = await upRes.json().catch(() => null);
  if (!upRes.ok || !upData?.id) {
    throw new Error(`Drive upload failed verification for '${params.fileName}' (HTTP ${upRes.status})`);
  }
  return {
    id: String(upData.id),
    name: String(upData.name || params.fileName),
    webViewLink: upData.webViewLink,
  };
}
