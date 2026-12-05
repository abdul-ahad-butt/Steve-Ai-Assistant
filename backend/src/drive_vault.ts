/**
 * 5TB Google Drive Cloud Storage Vault Bridge
 * Connects Cloudflare Edge Worker and Google Colab Brain to Google Drive for zero-cost bulk storage.
 * Automatically mirrors generated projects, skills, chat session archives, and tool scripts
 * into Steve_AI_5TB_Vault/ on Google Drive.
 */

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
        activeDriveWebhookUrl = row.value.trim();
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
        activeDriveWebhookUrl = kvVal.trim();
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
