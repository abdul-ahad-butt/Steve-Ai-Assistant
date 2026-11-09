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
        return activeDriveWebhookUrl || "";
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
        return activeDriveWebhookUrl || "";
      }
    } catch {}
  }

  // 3. Fallback to env binding
  const fromEnv = (env.GOOGLE_DRIVE_VAULT_WEBHOOK_URL || "").trim();
  if (fromEnv) {
    activeDriveWebhookUrl = fromEnv;
  }
  lastDriveConfigCheck = now;
  return activeDriveWebhookUrl || "";
}

export function setActiveDriveWebhookUrl(url: string) {
  activeDriveWebhookUrl = (url || "").trim();
  lastDriveConfigCheck = Date.now();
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
    if (res.ok) {
      const data: any = await res.json().catch(() => ({ status: "ok" }));
      return {
        connected: true,
        latencyMs,
        folder: data.folder || "Steve_AI_5TB_Vault",
      };
    }

    return {
      connected: false,
      latencyMs,
      folder: "Steve_AI_5TB_Vault",
      error: `HTTP ${res.status}: ${res.statusText}`,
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

    const payload = {
      action: "save_project",
      folder: "Projects",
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

    if (res.ok) {
      const data: any = await res.json().catch(() => ({ status: "ok" }));
      return {
        success: true,
        driveFileId: data.fileId || `drive_${project.slug}_${Date.now()}`,
        driveViewUrl: data.viewUrl || "",
        folder: "Steve_AI_5TB_Vault/Projects",
        latencyMs: Date.now() - startTime,
      };
    }
    return { success: false, error: `Drive webhook returned ${res.status}` };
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

    const payload = {
      action: "save_skill",
      folder: "Skills",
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

    if (res.ok) {
      const data: any = await res.json().catch(() => ({ status: "ok" }));
      return {
        success: true,
        driveFileId: data.fileId || `drive_skill_${skill.domain}`,
        driveViewUrl: data.viewUrl || "",
        folder: "Steve_AI_5TB_Vault/Skills",
        latencyMs: Date.now() - startTime,
      };
    }
    return { success: false, error: `Drive webhook returned ${res.status}` };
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

    const payload = {
      action: "save_chat",
      folder: "Chats",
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

    if (res.ok) {
      const data: any = await res.json().catch(() => ({ status: "ok" }));
      return {
        success: true,
        driveFileId: data.fileId || `drive_chat_${session.id}`,
        driveViewUrl: data.viewUrl || "",
        folder: "Steve_AI_5TB_Vault/Chats",
        latencyMs: Date.now() - startTime,
      };
    }
    return { success: false, error: `Drive webhook returned ${res.status}` };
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
    
    var subfolderName = data.folder || "Projects";
    var subfolders = vault.getFoldersByName(subfolderName);
    var subfolder = subfolders.hasNext() ? subfolders.next() : vault.createFolder(subfolderName);
    
    var fileName = "";
    var content = "";
    
    if (action === "save_project") {
      fileName = (data.slug || "project") + "_" + (data.projectId || Date.now()) + ".json";
      content = JSON.stringify(data, null, 2);
    } else if (action === "save_skill") {
      fileName = "skill_" + (data.domain || "general") + ".json";
      content = JSON.stringify(data, null, 2);
    } else if (action === "save_chat") {
      fileName = "chat_" + (data.sessionId || Date.now()) + ".json";
      content = JSON.stringify(data, null, 2);
    } else {
      fileName = "data_" + Date.now() + ".json";
      content = JSON.stringify(data, null, 2);
    }
    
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
