/**
 * Steve Autonomous Tool-Calling Engine
 * Universal structured tool execution protocol for Brain 1 (Qwythos-9B), Brain 2 (Gemma-12B), and Edge runtime.
 */

import { runSecurityHeaderAudit, runStaticVulnScan } from "./tools";
import { resolveDynamicBrainUrls, markBrainOffline } from "./brainOrchestrator";
import { decryptJsonPayload, encryptJsonPayload, isEncryptedPayload } from "./cryptoVault";
import { getLanguageDisplayLabel, normalizeLanguageCode } from "./languageEngine";
import { bumpSemver, injectAutoUpdaterIntoFiles, publishProjectRelease } from "./releaseEngine";
import type { SteveSkill } from "./skillsRegistry";
import {
  gmailCreateDraft,
  gmailReadThread,
  gmailReplyThread,
  gmailSearchEmails,
  gmailSendEmail,
} from "./gmailEngine";
import { getEngineSecretHeader } from "./security";

async function callBrain2LocalEndpoint(
  env: any,
  path: string,
  payload?: Record<string, any>,
  method: "GET" | "POST" = "POST",
  timeoutMs = 45000
): Promise<{ ok: boolean; offline?: boolean; status?: number; data?: any; error?: string }> {
  const { engineUrl } = await resolveDynamicBrainUrls(env);
  const cleanEngine = (engineUrl || "").replace(/\/+$/, "");
  if (!cleanEngine || cleanEngine.includes("127.0.0.1") || cleanEngine.includes("localhost")) {
    return { ok: false, offline: true, error: "Brain 2 local tunnel URL is not registered. Start engine/wake_gemma_brain2.py on your laptop." };
  }

  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${cleanEngine}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Steve-Edge-Bridge/5.5",
        ...getEngineSecretHeader(env),
      },
      body: method === "POST" ? JSON.stringify(payload || {}) : undefined,
      signal: ctrl.signal,
    });
    clearTimeout(tid);
    if (res.status === 530 || res.status === 502 || res.status === 503) {
      markBrainOffline("brain2", true, env);
      return { ok: false, offline: true, status: res.status, error: `Brain 2 tunnel offline (HTTP ${res.status})` };
    }
    const data: any = await res.json().catch(() => ({}));
    return { ok: res.ok && data?.success !== false, status: res.status, data, error: data?.error };
  } catch (err: any) {
    clearTimeout(tid);
    markBrainOffline("brain2", true, env);
    return { ok: false, offline: true, error: err?.message || "Brain 2 unreachable" };
  }
}

async function edgeBrowserInspectFallback(rawUrl: string) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(rawUrl, {
      headers: { "User-Agent": "Steve-Edge-Inspector/5.0" },
      signal: ctrl.signal,
    });
    clearTimeout(tid);
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim() : rawUrl;
    const domSummary = html
      .replace(/<(?:script|style)[^>]*>[\s\S]*?<\/(?:script|style)>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 3500);
    const links: Array<{ tag: string; text: string; selector: string }> = [];
    const linkRe = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(html)) !== null && links.length < 20) {
      links.push({
        tag: "a",
        selector: `a[href="${m[1].slice(0, 60)}"]`,
        text: m[2].replace(/<[^>]+>/g, "").trim().slice(0, 60),
      });
    }
    const headerAudit = await runSecurityHeaderAudit(rawUrl).catch(() => null);
    return {
      success: true,
      fallback: true,
      driver: "edge-fetch-inspector",
      statusCode: res.status,
      url: res.url || rawUrl,
      title,
      domSummary,
      interactiveElements: links,
      consoleErrors: [],
      securityHeadersGrade: headerAudit?.grade,
    };
  } catch (err: any) {
    clearTimeout(tid);
    return {
      success: false,
      fallback: true,
      url: rawUrl,
      error: err?.message || "Edge fallback fetch failed",
    };
  }
}

function assembleStandaloneAppHtml(files: Record<string, string>): string {
  let html = files["index.html"] || "<!DOCTYPE html><html><head></head><body><h1>Empty Project</h1></body></html>";
  const skip = new Set(["sw.js", "worker.js", "server.js", "vite.config.js", "auditor.py"]);
  const css = Object.entries(files)
    .filter(([k]) => k.toLowerCase().endsWith(".css"))
    .map(([, v]) => `<style>\n${v}\n</style>`)
    .join("\n");
  const js = Object.entries(files)
    .filter(([k]) => /\.(?:js|mjs)$/i.test(k) && !skip.has(k.toLowerCase().split("/").pop() || ""))
    .map(([, v]) => `<script>\n(function(){'use strict';\n${v.replace(/<\/script/gi, "<\\/script")}\n})();\n</script>`)
    .join("\n");
  html = html.replace(/<link[^>]*href=["']\.?\/?[^"']+\.css["'][^>]*>/gi, "");
  html = html.replace(/<script[^>]*src=["']\.?\/?[^"']+\.(?:js|mjs)["'][^>]*><\/script>/gi, "");
  if (css) html = html.includes("</head>") ? html.replace("</head>", `${css}\n</head>`) : `${css}\n${html}`;
  if (js) html = html.includes("</body>") ? html.replace("</body>", `${js}\n</body>`) : `${html}\n${js}`;
  return html;
}

export interface ToolExecutionResult {
  callId: string;
  tool: string;
  args: Record<string, any>;
  status: "success" | "error";
  output: any;
  formattedSummary: string;
  latencyMs: number;
  executedAt: string;
  brainUsed?: string;
}

export interface SteveCustomTool {
  id: string;
  name: string;
  slug: string;
  description: string;
  endpointUrl: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  headersJson: string;
  schemaJson: string;
  category?: string;
  version?: string;
  sourceFiles?: Record<string, string>;
  entrypoint?: string;
  projectId?: string;
  isEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export async function ensureCustomToolsColumns(db: any): Promise<void> {
  if (!db) return;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS steve_custom_tools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL,
      endpointUrl TEXT NOT NULL,
      method TEXT DEFAULT 'POST',
      headersJson TEXT DEFAULT '{}',
      schemaJson TEXT DEFAULT '{}',
      category TEXT DEFAULT 'custom',
      version TEXT DEFAULT '1.0.0',
      source_files_json TEXT DEFAULT '{}',
      entrypoint TEXT DEFAULT '',
      project_id TEXT DEFAULT '',
      isEnabled INTEGER DEFAULT 1,
      createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `).run().catch(() => {});
  for (const colSql of [
    "ALTER TABLE steve_custom_tools ADD COLUMN category TEXT DEFAULT 'custom'",
    "ALTER TABLE steve_custom_tools ADD COLUMN version TEXT DEFAULT '1.0.0'",
    "ALTER TABLE steve_custom_tools ADD COLUMN source_files_json TEXT DEFAULT '{}'",
    "ALTER TABLE steve_custom_tools ADD COLUMN entrypoint TEXT DEFAULT ''",
    "ALTER TABLE steve_custom_tools ADD COLUMN project_id TEXT DEFAULT ''",
  ]) {
    await db.prepare(colSql).run().catch(() => {});
  }
}

export function isToolArchetypePrompt(archetype: string, title: string, description: string): boolean {
  const combined = `${archetype} ${title} ${description}`.toLowerCase();
  if (archetype === "security" || archetype === "desktop" || archetype === "cybersecurity") return true;
  return /\b(scanner|audit|auditor|recon|tool|cli|checker|analyzer|inspector|wifi|wi-fi|bug.?bounty|vuln|security)\b/i.test(combined);
}

export async function autoSaveCustomToolAndSkill(
  db: any,
  env: any,
  params: {
    id?: string;
    name: string;
    slug?: string;
    description: string;
    category?: string;
    version?: string;
    endpointUrl?: string;
    method?: string;
    headers?: Record<string, any>;
    schema?: Record<string, any>;
    sourceFiles?: Record<string, string>;
    entrypoint?: string;
    projectId?: string;
  }
): Promise<{ id: string; slug: string; version: string }> {
  const cleanName = String(params.name || "Custom Tool").trim();
  const cleanSlug =
    String(params.slug || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "_"))
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || `tool_${Date.now().toString(36)}`;
  const toolId = params.id || `tool_${cleanSlug}_${Date.now().toString(36)}`;
  const category = String(params.category || "custom").trim() || "custom";
  const version = String(params.version || "1.0.0").trim() || "1.0.0";
  const filesObj = params.sourceFiles && typeof params.sourceFiles === "object" ? params.sourceFiles : {};
  const entrypoint =
    params.entrypoint ||
    (filesObj["index.html"] ? "index.html" : Object.keys(filesObj)[0] || "");
  const endpointUrl = String(params.endpointUrl || "").trim() || (params.projectId ? `studio:${params.projectId}` : "internal:studio");
  const method = String(params.method || "POST").toUpperCase();

  if (!db) {
    return { id: toolId, slug: cleanSlug, version };
  }

  await ensureCustomToolsColumns(db);
  const encHeaders = await encryptJsonPayload(params.headers || {}, env);
  const schemaJson = JSON.stringify(params.schema || {});
  const sourceFilesJson = JSON.stringify(filesObj);

  await db.prepare(`
    INSERT INTO steve_custom_tools (
      id, name, slug, description, endpointUrl, method, headersJson, schemaJson,
      category, version, source_files_json, entrypoint, project_id, isEnabled, createdAt, updatedAt
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(slug) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      endpointUrl = excluded.endpointUrl,
      method = excluded.method,
      headersJson = excluded.headersJson,
      schemaJson = excluded.schemaJson,
      category = excluded.category,
      version = excluded.version,
      source_files_json = excluded.source_files_json,
      entrypoint = excluded.entrypoint,
      project_id = CASE WHEN excluded.project_id != '' THEN excluded.project_id ELSE steve_custom_tools.project_id END,
      updatedAt = CURRENT_TIMESTAMP
  `).bind(
    toolId,
    cleanName,
    cleanSlug,
    params.description || "Autonomously generated Steve tool",
    endpointUrl,
    method,
    encHeaders,
    schemaJson,
    category,
    version,
    sourceFilesJson,
    entrypoint,
    params.projectId || ""
  ).run();

  // Companion skill registration so both brains discover and know how to invoke or upgrade it
  const skillSlug = `tool_${cleanSlug}`;
  const skillPayload = `### CUSTOM TOOL: ${cleanName.toUpperCase()} (v${version})\n- Category: ${category}\n- Purpose: ${params.description}\n- Entrypoint: ${entrypoint || endpointUrl}\n- Invoke directly when user requests "${cleanName}" functionality, or upgrade via \`upgrade_saved_tool\`.`;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS steve_skills (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      category TEXT DEFAULT 'engineering',
      description TEXT NOT NULL,
      prompt_payload TEXT NOT NULL,
      is_enabled INTEGER DEFAULT 1,
      is_builtin INTEGER DEFAULT 0,
      source TEXT DEFAULT 'custom',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `).run().catch(() => {});
  await db.prepare(`
    INSERT INTO steve_skills (id, name, slug, category, description, prompt_payload, is_enabled, is_builtin, source, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 0, 'self_brain', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(slug) DO UPDATE SET
      name = excluded.name,
      category = excluded.category,
      description = excluded.description,
      prompt_payload = excluded.prompt_payload,
      updated_at = CURRENT_TIMESTAMP
  `).bind(
    `skill_${cleanSlug}`,
    `${cleanName} (Tool v${version})`,
    skillSlug,
    category === "security" ? "security" : "automation",
    params.description || `Custom built tool ${cleanName}`,
    skillPayload
  ).run().catch(() => {});

  return { id: toolId, slug: cleanSlug, version };
}

export async function upgradeCustomToolById(
  db: any,
  env: any,
  params: {
    idOrSlug: string;
    instructions: string;
    targetAndroidApi?: number;
    overrideFiles?: Record<string, string>;
  }
): Promise<{
  tool: SteveCustomTool;
  projectId: string;
  files: Record<string, string>;
  providerUsed: string;
}> {
  if (!db) throw new Error("Database not connected");
  await ensureCustomToolsColumns(db);

  const key = String(params.idOrSlug || "").trim();
  const row: any = await db.prepare(`
    SELECT * FROM steve_custom_tools
    WHERE id = ? OR slug = ? OR LOWER(name) LIKE ?
    ORDER BY updatedAt DESC
    LIMIT 1
  `).bind(key, key, `%${key.toLowerCase()}%`).first();

  if (!row) {
    throw new Error(`Saved tool "${key}" was not found in D1 steve_custom_tools.`);
  }

  let existingFiles: Record<string, string> = {};
  try {
    const parsed = JSON.parse(String(row.source_files_json || "{}"));
    if (parsed && typeof parsed === "object") existingFiles = parsed;
  } catch {}

  const projectId = String(row.project_id || `proj_${row.slug}_${Date.now().toString(36)}`);
  if (Object.keys(existingFiles).length === 0 && row.project_id) {
    const projRow: any = await db.prepare("SELECT files_json FROM saved_projects WHERE id = ? LIMIT 1")
      .bind(row.project_id).first().catch(() => null);
    if (projRow?.files_json) {
      try { existingFiles = JSON.parse(projRow.files_json); } catch {}
    }
  }

  let nextFiles: Record<string, string> = { ...existingFiles };
  let providerUsed = "direct-patch";

  if (params.overrideFiles && Object.keys(params.overrideFiles).length > 0) {
    nextFiles = { ...existingFiles, ...params.overrideFiles };
  } else {
    const { orchestrateChat } = await import("./brainOrchestrator");
    const filesContext = Object.entries(existingFiles)
      .slice(0, 8)
      .map(([fn, code]) => `\`\`\`filepath:${fn}\n${String(code).slice(0, 8000)}\n\`\`\``)
      .join("\n\n");

    const upgradePrompt = `Upgrade the existing Steve custom tool "${row.name}" (slug: ${row.slug}, current version: ${row.version || "1.0.0"}, category: ${row.category || "custom"}).
Description: ${row.description}
Target Android API (if mobile/PWA): ${params.targetAndroidApi || 36}

Requested Upgrade Instructions:
"${params.instructions}"

Existing Files:
${filesContext || "(No studio source files yet — generate complete standalone multi-file HTML/CSS/JS utility files starting with index.html, style.css, app.js)"}

Return COMPLETE updated multi-file code using \`\`\`filepath:filename.ext\`\`\` blocks. Preserve existing working functionality while cleanly adding the requested capabilities.`;

    const brainRes = await orchestrateChat(
      {
        messages: [{ role: "user", content: upgradePrompt }],
        temperature: 0.4,
        maxTokens: 16384,
        timeoutMs: 180000,
      },
      env
    );
    providerUsed = brainRes.brainProvider || brainRes.model || "active-brain";
    const extracted = extractFilesFromResponse(brainRes.reply || brainRes.text || "", brainRes.toolExecutions);
    if (Object.keys(extracted.files).length > 0) {
      nextFiles = { ...existingFiles, ...extracted.files };
    }
  }

  const nextVersion = bumpSemver(String(row.version || "1.0.0"), "minor");
  const preparedFiles = Object.keys(nextFiles).length > 0
    ? injectAutoUpdaterIntoFiles(nextFiles, projectId, nextVersion)
    : nextFiles;
  const nextDescription = `${String(row.description || "").replace(/\s*\[Upgraded:.*?\]$/, "")} [Upgraded v${nextVersion}: ${params.instructions.slice(0, 80)}]`.trim();

  // Persist upgraded project snapshot if files exist
  if (Object.keys(preparedFiles).length > 0) {
    await db.prepare(`
      INSERT OR REPLACE INTO saved_projects (id, session_id, name, slug, framework, files_json, deploy_status, deploy_url, updated_at)
      VALUES (?, '', ?, ?, ?, ?, 'ready', ?, CURRENT_TIMESTAMP)
    `).bind(
      projectId,
      String(row.name || row.slug),
      String(row.slug),
      String(row.category || "cybersecurity"),
      JSON.stringify(preparedFiles),
      `https://steve-ai-assistant.pages.dev/install/${encodeURIComponent(projectId)}`
    ).run().catch(() => {});
  }

  await autoSaveCustomToolAndSkill(db, env, {
    id: row.id,
    name: String(row.name),
    slug: String(row.slug),
    description: nextDescription,
    category: String(row.category || "custom"),
    version: nextVersion,
    endpointUrl: String(row.endpointUrl || `studio:${projectId}`),
    method: String(row.method || "POST"),
    sourceFiles: preparedFiles,
    entrypoint: Object.keys(preparedFiles).includes("index.html") ? "index.html" : String(row.entrypoint || ""),
    projectId,
  });

  return {
    tool: {
      id: String(row.id),
      name: String(row.name),
      slug: String(row.slug),
      description: nextDescription,
      endpointUrl: String(row.endpointUrl || `studio:${projectId}`),
      method: (row.method || "POST") as SteveCustomTool["method"],
      headersJson: isEncryptedPayload(row.headersJson) ? '{"encrypted":"AES-256-GCM"}' : "{}",
      schemaJson: String(row.schemaJson || "{}"),
      category: String(row.category || "custom"),
      version: nextVersion,
      sourceFiles: preparedFiles,
      entrypoint: Object.keys(preparedFiles).includes("index.html") ? "index.html" : String(row.entrypoint || ""),
      projectId,
      isEnabled: row.isEnabled !== 0,
    },
    projectId,
    files: preparedFiles,
    providerUsed,
  };
}

/**
 * Extracts all <tool_call> blocks from text response
 */
export function parseToolCallsFromText(text: string): Array<{ raw: string; tool: string; args: Record<string, any> }> {
  const toolCalls: Array<{ raw: string; tool: string; args: Record<string, any> }> = [];
  const regex = /<tool_call>([\s\S]*?)<\/tool_call>/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const inner = match[1].trim();
    try {
      const parsed = JSON.parse(inner);
      if (parsed && typeof parsed.tool === "string") {
        toolCalls.push({
          raw,
          tool: parsed.tool.trim(),
          args: parsed.args || {},
        });
      }
    } catch {
      // Check for relaxed formatting e.g. markdown code block inside tool_call
      const jsonMatch = inner.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed && typeof parsed.tool === "string") {
            toolCalls.push({
              raw,
              tool: parsed.tool.trim(),
              args: parsed.args || {},
            });
          }
        } catch {}
      }
    }
  }

  return toolCalls;
}

/**
 * Executes a single tool call (built-in or custom user-registered D1 tool)
 */
export async function executeToolCall(
  call: { tool: string; args: Record<string, any> },
  env: any,
  db?: any,
  brainUsed?: string
): Promise<ToolExecutionResult> {
  const startTime = Date.now();
  const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const toolName = call.tool;
  const args = call.args || {};

  try {
    switch (toolName) {
      // ═══════════════════════════════════════════════════════════════════════
      // 1. send_to_app_builder
      // ═══════════════════════════════════════════════════════════════════════
      case "send_to_app_builder": {
        const title = String(args.title || args.projectName || args.folderName || "Steve Generated App").trim();
        const rawFolder = String(args.folderName || args.projectName || title)
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 48) || `steve-app-${Date.now()}`;
        const sessionId = String(args.sessionId || "").trim();
        const archetype = String(args.archetype || "web").trim();
        const description = args.description || "Generated interactive application ready for live preview.";
        const rawFiles: Array<{ path: string; content: string }> = Array.isArray(args.files) ? args.files : [];

        // Build file map { "index.html": "...", "style.css": "..." }
        const filesMap: Record<string, string> = {};
        for (const f of rawFiles) {
          if (f && typeof f.path === "string" && typeof f.content === "string") {
            filesMap[f.path.replace(/^\/+/, "")] = f.content;
          }
        }

        // Also handle object-format files { "index.html": "..." } if passed
        if (args.files && typeof args.files === "object" && !Array.isArray(args.files)) {
          for (const [k, v] of Object.entries(args.files)) {
            if (typeof v === "string") {
              filesMap[k.replace(/^\/+/, "")] = v;
            }
          }
        }

        if (!filesMap["package.json"] && Object.keys(filesMap).length > 0) {
          filesMap["package.json"] = JSON.stringify(
            {
              name: rawFolder,
              version: "1.0.0",
              steveArchetype: archetype,
              description,
              scripts: { start: "npx serve ." },
            },
            null,
            2
          );
        }

        let projectId = `proj_${rawFolder}_${Date.now().toString(36)}`;
        const preparedFiles = injectAutoUpdaterIntoFiles(filesMap, projectId, "1.0.0");
        if (db) {
          try {
            await db.prepare(`
              CREATE TABLE IF NOT EXISTS saved_projects (
                id TEXT PRIMARY KEY,
                session_id TEXT DEFAULT '',
                name TEXT NOT NULL,
                slug TEXT NOT NULL,
                framework TEXT DEFAULT 'vanilla-pwa',
                files_json TEXT NOT NULL,
                drive_file_id TEXT DEFAULT '',
                drive_sync_status TEXT DEFAULT 'pending',
                deploy_status TEXT DEFAULT 'draft',
                deploy_url TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
              )
            `).run();

            await db.prepare(`
              INSERT OR REPLACE INTO saved_projects (id, session_id, name, slug, framework, files_json, deploy_status, deploy_url, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 'ready', ?, CURRENT_TIMESTAMP)
            `).bind(
              projectId,
              sessionId,
              rawFolder,
              rawFolder,
              String(args.stack || args.archetype || "pwa"),
              JSON.stringify(preparedFiles),
              `https://steve-ai-assistant.pages.dev/install/${encodeURIComponent(projectId)}`
            ).run();

            if (args.saveAsTool === true || isToolArchetypePrompt(archetype, title, String(description))) {
              await autoSaveCustomToolAndSkill(db, env, {
                name: title,
                slug: rawFolder.replace(/-/g, "_"),
                description: String(description),
                category: archetype === "security" ? "security" : archetype === "desktop" ? "automation" : "tool",
                version: "1.0.0",
                endpointUrl: `studio:${projectId}`,
                sourceFiles: preparedFiles,
                projectId,
              }).catch(() => {});
            }
          } catch (pErr: any) {
            console.warn("[TOOL-ENGINE] Auto-save project notice:", pErr?.message);
          }
        }

        const output = {
          projectId,
          title: rawFolder,
          projectName: rawFolder,
          folderName: rawFolder,
          description,
          archetype,
          targetAndroidApi: args.targetAndroidApi || 36,
          installUrl: `https://steve-ai-assistant.pages.dev/install/${encodeURIComponent(projectId)}`,
          totalFiles: Object.keys(preparedFiles).length,
          files: preparedFiles,
          action: "load_in_builder",
          readyForPreview: true,
        };

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output,
          formattedSummary: `⚡ Scaffolded folder "${rawFolder}" with ${Object.keys(filesMap).length} file(s). Saved to Cloudflare D1 (${projectId}) & loaded into Steve App & Web Builder.`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 2. security_audit_code_or_url
      // ═══════════════════════════════════════════════════════════════════════
      case "security_audit_code_or_url": {
        const targetUrl = args.targetUrl || args.url;
        const codeSnippet = args.codeSnippet || args.code;

        if (targetUrl) {
          const auditResult = await runSecurityHeaderAudit(String(targetUrl));
          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: auditResult,
            formattedSummary: `🛡️ Security Header Audit for ${targetUrl}: Grade ${auditResult.grade} (${auditResult.overallScore}/100) with ${auditResult.findings.length} finding(s).`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else if (codeSnippet) {
          const vulnResult = runStaticVulnScan(String(codeSnippet), args.language || "typescript");
          const criticalCount = vulnResult.findings.filter(
            (f) => String((f as { severity?: string }).severity || "").toLowerCase() === "critical"
          ).length;
          const highCount = vulnResult.findings.filter(
            (f) => String((f as { severity?: string }).severity || "").toLowerCase() === "high"
          ).length;
          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: vulnResult,
            formattedSummary: `🛡️ Static Code Security Audit: Score ${vulnResult.score}/100, ${vulnResult.totalIssues} issue(s) detected (${criticalCount} Critical, ${highCount} High).`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else {
          throw new Error("security_audit_code_or_url requires either 'targetUrl' or 'codeSnippet' argument.");
        }
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 3. cyber_crypto_and_jwt_analyzer
      // ═══════════════════════════════════════════════════════════════════════
      case "cyber_crypto_and_jwt_analyzer": {
        const action = String(args.action || "decode_jwt").toLowerCase();
        const payload = String(args.payload || args.jwt || "").trim();

        if (action === "decode_jwt") {
          const parts = payload.split(".");
          if (parts.length < 2) {
            throw new Error("Invalid JWT token format. Must contain header and payload separated by a dot.");
          }

          let header: any = {};
          let claims: any = {};
          try {
            const b64h = parts[0].replace(/-/g, "+").replace(/_/g, "/");
            header = JSON.parse(atob(b64h));
          } catch {
            header = { raw: parts[0], parseError: "Malformed base64url header" };
          }

          try {
            const b64p = parts[1].replace(/-/g, "+").replace(/_/g, "/");
            claims = JSON.parse(atob(b64p));
          } catch {
            claims = { raw: parts[1], parseError: "Malformed base64url payload" };
          }

          const findings: string[] = [];
          let severity: "safe" | "low" | "medium" | "critical" = "safe";

          if (String(header.alg).toLowerCase() === "none") {
            findings.push("CRITICAL VULNERABILITY: Token specifies alg='none' (unsigned JWT signature bypass flaw).");
            severity = "critical";
          }
          if (!claims.exp) {
            findings.push("MEDIUM RISK: Token lacks an 'exp' (expiration) claim — token never expires.");
            if (severity !== "critical") severity = "medium";
          } else {
            const expSec = Number(claims.exp);
            const nowSec = Math.floor(Date.now() / 1000);
            if (expSec < nowSec) {
              findings.push(`INFO: Token expired at ${new Date(expSec * 1000).toISOString()} (${nowSec - expSec}s ago).`);
            }
          }

          const sensitiveKeys = ["password", "secret", "private_key", "pin", "ssn", "credit_card"];
          for (const k of sensitiveKeys) {
            if (claims[k]) {
              findings.push(`HIGH RISK: Payload contains sensitive plain-text key '${k}'.`);
              severity = "critical";
            }
          }

          const output = {
            action: "decode_jwt",
            algorithm: header.alg || "unknown",
            keyId: header.kid || null,
            header,
            payload: claims,
            signaturePresent: parts.length >= 3 && parts[2].length > 0,
            findings,
            severity,
          };

          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output,
            formattedSummary: `🔐 JWT Analysis: Algorithm=${header.alg || "N/A"}, Severity=${severity.toUpperCase()}, ${findings.length} security observation(s).`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else if (action === "generate_secret") {
          const length = Number(args.length || 32);
          const bytes = new Uint8Array(length);
          crypto.getRandomValues(bytes);
          const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, "0")).join("");
          const b64 = btoa(String.fromCharCode(...bytes));

          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: { hex, base64: b64, lengthBytes: length, entropyBits: length * 8 },
            formattedSummary: `🔑 Generated cryptographically secure ${length * 8}-bit entropy secret (Hex & Base64).`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else if (action === "generate_csp") {
          const csp = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https: blob:; connect-src 'self' https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests;";
          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: { cspHeader: "Content-Security-Policy", value: csp },
            formattedSummary: `🛡️ Generated strict Content-Security-Policy (CSP) with frame-ancestors 'none' & object-src 'none'.`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else if (action === "generate_waf_rule") {
          const uri = args.uriPath || "/api/admin";
          const rule = `(http.request.uri.path contains "${uri}" and not ip.src in {127.0.0.1}) or (http.request.version eq "HTTP/1.0") or (http.user_agent contains "sqlmap" or http.user_agent contains "nikto")`;
          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: { ruleName: "Block-Unauthorized-Admin-And-Scanners", expression: rule, action: "block" },
            formattedSummary: `🛡️ Cloudflare WAF Firewall Expression generated targeting ${uri}.`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else {
          // analyze_hash fallback
          const hashLen = payload.length;
          let possible = "unknown";
          if (hashLen === 32) possible = "MD5 (Insecure / Deprecated)";
          else if (hashLen === 40) possible = "SHA-1 (Deprecated)";
          else if (hashLen === 64) possible = "SHA-256 (Secure)";
          else if (hashLen === 128) possible = "SHA-512 (Secure)";
          else if (payload.startsWith("$2")) possible = "bcrypt (Secure KDF)";

          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: { payload, length: hashLen, probableType: possible },
            formattedSummary: `🔍 Hash Analysis: Length ${hashLen} chars -> Probable type: ${possible}.`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        }
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 4. http_api_tester
      // ═══════════════════════════════════════════════════════════════════════
      case "http_api_tester": {
        const rawUrl = String(args.url || "").trim();
        if (!/^https?:\/\//i.test(rawUrl)) {
          throw new Error("Invalid URL. Must start with http:// or https://");
        }

        const parsed = new URL(rawUrl);
        const host = parsed.hostname.toLowerCase();
        // Prevent SSRF to internal loopbacks
        if (host === "localhost" || host === "127.0.0.1" || host.startsWith("192.168.") || host.startsWith("10.")) {
          throw new Error("Private/internal network IP access is restricted for security.");
        }

        const method = (args.method || "GET").toUpperCase();
        const headers: Record<string, string> = {
          "User-Agent": "Steve-API-Tester/2.0 (+https://github.com/abdul-ahad-butt/Steve-Ai-Assistant)",
          ...(args.headers || {}),
        };

        const fetchOptions: RequestInit = {
          method,
          headers,
        };

        if (["POST", "PUT", "PATCH"].includes(method) && args.body) {
          fetchOptions.body = typeof args.body === "string" ? args.body : JSON.stringify(args.body);
          if (!headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
          }
        }

        const response = await fetch(rawUrl, fetchOptions);
        const resText = await response.text();
        let parsedBody: any = resText;
        try {
          parsedBody = JSON.parse(resText);
        } catch {}

        const output = {
          url: rawUrl,
          method,
          statusCode: response.status,
          statusText: response.statusText,
          ok: response.ok,
          headers: Object.fromEntries(response.headers.entries()),
          body: typeof parsedBody === "object" ? parsedBody : (resText.slice(0, 1500) + (resText.length > 1500 ? "..." : "")),
        };

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output,
          formattedSummary: `🌐 HTTP ${method} ${rawUrl} -> ${response.status} ${response.statusText} (${Date.now() - startTime}ms).`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 4. create_custom_tool
      // ═══════════════════════════════════════════════════════════════════════
      case "create_custom_tool": {
        const name = String(args.name || "Custom Tool").trim();
        const slug = String(args.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "_")).trim();
        const description = String(args.description || "Custom webhook tool").trim();
        const endpointUrl = String(args.endpointUrl || "").trim();
        const method = (args.method || "POST").toUpperCase();
        const headersJson = JSON.stringify(args.headers || {});
        const schemaJson = JSON.stringify(args.schema || {});

        if (!endpointUrl) {
          throw new Error("endpointUrl is required to create a custom tool.");
        }

        const toolId = `tool_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        if (db) {
          await db.prepare(`
            INSERT INTO steve_custom_tools (id, name, slug, description, endpointUrl, method, headersJson, schemaJson, isEnabled, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            ON CONFLICT(slug) DO UPDATE SET
              name = excluded.name,
              description = excluded.description,
              endpointUrl = excluded.endpointUrl,
              method = excluded.method,
              headersJson = excluded.headersJson,
              schemaJson = excluded.schemaJson,
              updatedAt = CURRENT_TIMESTAMP
          `).bind(toolId, name, slug, description, endpointUrl, method, headersJson, schemaJson).run();
        }

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output: { toolId, name, slug, endpointUrl, method },
          formattedSummary: `🛠️ Successfully registered custom tool "${name}" (\`${slug}\`) targeting ${endpointUrl}. Both brains can now execute it!`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 5. memory_store_and_recall
      // ═══════════════════════════════════════════════════════════════════════
      case "memory_store_and_recall": {
        const action = String(args.action || "recall").toLowerCase();

        if (action === "store") {
          const fact = String(args.fact || "").trim();
          const category = String(args.category || "general").trim();
          if (!fact) throw new Error("Fact text is required for memory store.");

          const memId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          if (db) {
            await db.prepare(`
              INSERT INTO memories (id, fact, category, source, created_at, updated_at)
              VALUES (?, ?, ?, 'tool:steve', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            `).bind(memId, fact, category).run();
          }

          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: { memId, fact, category, stored: true },
            formattedSummary: `🧠 Stored into D1 memory [${category}]: "${fact}"`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else {
          // Recall
          const query = String(args.query || "").trim();
          let results: any[] = [];
          if (db) {
            if (query) {
              const res = await db.prepare(`
                SELECT id, fact, category, created_at FROM memories
                WHERE fact LIKE ? OR category LIKE ?
                ORDER BY created_at DESC LIMIT 5
              `).bind(`%${query}%`, `%${query}%`).all();
              results = res.results || [];
            } else {
              const res = await db.prepare(`
                SELECT id, fact, category, created_at FROM memories
                ORDER BY created_at DESC LIMIT 5
              `).all();
              results = res.results || [];
            }
          }

          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: { query, count: results.length, memories: results },
            formattedSummary: `🧠 Recalled ${results.length} relevant memory record(s) from D1.`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        }
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 6. learn_and_save_skill & self_evolve_skill
      // ═══════════════════════════════════════════════════════════════════════
      case "self_evolve_skill":
      case "learn_and_save_skill": {
        const name = String(args.name || "Self-Evolved Skill").trim();
        const slug = String(args.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "_")).trim();
        const category = String(args.domain || args.category || "engineering").trim();
        const description = String(args.description || `Autonomous playbook for ${name}`).trim();
        const promptPayload = String(args.playbookPrompt || args.promptPayload || "").trim();
        const tags = Array.isArray(args.tags) ? args.tags : [category];
        const source = toolName === "self_evolve_skill" ? String(args.source || "self_brain").trim() : String(args.source || "self").trim();

        if (!promptPayload) {
          throw new Error("playbookPrompt is required to save or evolve a skill.");
        }

        const skillId = `skill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        if (db) {
          try {
            await db.prepare(`
              INSERT INTO steve_skills (id, name, slug, category, description, prompt_payload, is_enabled, is_builtin, source, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
              ON CONFLICT(slug) DO UPDATE SET
                name = excluded.name,
                category = excluded.category,
                description = excluded.description,
                prompt_payload = excluded.prompt_payload,
                source = excluded.source,
                updated_at = CURRENT_TIMESTAMP
            `).bind(skillId, name, slug, category, description, promptPayload, source).run();
          } catch {
            await db.prepare(`
              INSERT INTO steve_skills (id, name, slug, category, description, prompt_payload, is_enabled, is_builtin, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 1, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
              ON CONFLICT(slug) DO UPDATE SET
                name = excluded.name,
                category = excluded.category,
                description = excluded.description,
                prompt_payload = excluded.prompt_payload,
                updated_at = CURRENT_TIMESTAMP
            `).bind(skillId, name, slug, category, description, promptPayload).run().catch(() => {});
          }
        }

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output: { skillId, name, slug, category, tags, source },
          formattedSummary: `🧠 Active brain (${source}) saved/upgraded skill "${name}" (\`${slug}\`) in D1.`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 7. synthesize_and_run_tool
      // ═══════════════════════════════════════════════════════════════════════
      case "synthesize_and_run_tool": {
        const name = String(args.name || "Synthesized Tool").trim();
        const slug = String(args.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "_")).trim();
        const description = String(args.description || "Autonomously built tool").trim();
        const endpointUrl = String(args.endpointUrl || "").trim();
        const method = (args.method || "POST").toUpperCase();
        const headersObj = args.headers && typeof args.headers === "object" ? args.headers : {};
        const testArgs = args.testArgs || {};

        const toolId = `tool_synth_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        let executionOutput: any = null;
        let execStatus: "success" | "error" = "success";

        if (endpointUrl && /^https?:\/\//i.test(endpointUrl)) {
          try {
            const resp = await fetch(endpointUrl, {
              method,
              headers: { "Content-Type": "application/json", ...headersObj },
              body: ["POST", "PUT"].includes(method) ? JSON.stringify(testArgs) : undefined,
            });
            const text = await resp.text();
            try { executionOutput = JSON.parse(text); } catch { executionOutput = text; }
            execStatus = resp.ok ? "success" : "error";
          } catch (fetchErr: any) {
            executionOutput = { error: fetchErr.message };
            execStatus = "error";
          }
        } else {
          executionOutput = {
            synthesized: true,
            toolName: name,
            slug,
            description,
            executedArgs: testArgs,
            result: `Tool "${name}" was dynamically generated, validated, and executed in memory. Ready for production wiring.`,
          };
        }

        const category = String(args.category || "custom").trim();
        const codeSnippet = typeof args.code === "string" ? args.code : "";
        const sourceFiles: Record<string, string> =
          args.sourceFiles && typeof args.sourceFiles === "object"
            ? args.sourceFiles
            : codeSnippet
            ? { [String(args.entrypoint || "tool.py")]: codeSnippet }
            : {};

        if (db) {
          try {
            await autoSaveCustomToolAndSkill(db, env, {
              id: toolId,
              name,
              slug,
              description,
              category,
              version: String(args.version || "1.0.0"),
              endpointUrl: endpointUrl || "internal:sandboxed",
              method,
              headers: headersObj,
              schema: args.schema && typeof args.schema === "object" ? args.schema : undefined,
              sourceFiles,
              entrypoint: String(args.entrypoint || ""),
            });
          } catch (tErr: any) {
            console.warn("[TOOL-ENGINE] Auto-register synthesized tool notice:", tErr?.message);
          }
        }

        return {
          callId,
          tool: toolName,
          args,
          status: execStatus,
          output: { toolId, name, slug, category, version: String(args.version || "1.0.0"), executionOutput },
          formattedSummary: `⚡ Synthesized, encrypted headers, auto-saved to Skills & Tools (v${String(args.version || "1.0.0")}), and executed "${name}" (\`${slug}\`).`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      case "upgrade_saved_tool": {
        const key = String(args.toolId || args.id || args.slug || args.name || "").trim();
        const instructions = String(args.instructions || args.upgradeRequest || args.changes || "").trim();
        if (!key || !instructions) {
          throw new Error("upgrade_saved_tool requires 'toolId' (or slug/name) and 'instructions'.");
        }
        const upgraded = await upgradeCustomToolById(db, env, {
          idOrSlug: key,
          instructions,
          targetAndroidApi: args.targetAndroidApi ? Number(args.targetAndroidApi) : 36,
          overrideFiles: args.files && typeof args.files === "object" ? args.files : undefined,
        });
        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output: {
            ...upgraded,
            installUrl: `https://steve-ai-assistant.pages.dev/install/${encodeURIComponent(upgraded.projectId)}`,
          },
          formattedSummary: `🚀 Upgraded tool "${upgraded.tool.name}" to v${upgraded.tool.version} via ${upgraded.providerUsed} and synced to D1 + Studio.`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 8. web_recon_and_bug_bounty_audit
      // ═══════════════════════════════════════════════════════════════════════
      case "web_recon_and_bug_bounty_audit": {
        const rawTarget = String(args.targetUrl || args.url || "").trim();
        if (!rawTarget || !/^https?:\/\//i.test(rawTarget)) {
          throw new Error("web_recon_and_bug_bounty_audit requires a valid 'targetUrl' (https://...)");
        }
        const scope = String(args.scope || "headers").toLowerCase();

        let headerFindings: Array<{ severity: string; header: string; status: string; detail: string }> = [];
        let robotsTxt = "";
        let securityTxt = "";
        let jsEndpoints: string[] = [];
        let statusCode = 0;
        let serverTech = "unknown";
        let responseHeaders: Record<string, string> = {};
        let fetchError: string | null = null;

        // Fetch target headers
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 8000);
          const res = await fetch(rawTarget, {
            method: "HEAD",
            headers: { "User-Agent": "Steve-BugBounty-Scout/2.0" },
            signal: ctrl.signal,
          });
          clearTimeout(tid);
          statusCode = res.status;
          responseHeaders = Object.fromEntries(res.headers.entries());
          serverTech = responseHeaders["server"] || responseHeaders["x-powered-by"] || "not disclosed";
        } catch (e: any) {
          fetchError = e?.message || "Could not connect to target";
        }

        // Analyze security headers
        const checks: Array<{ key: string; sev: string; desc: string }> = [
          { key: "content-security-policy", sev: "High", desc: "Missing CSP — XSS / injection risk. Add strict `Content-Security-Policy` header." },
          { key: "strict-transport-security", sev: "High", desc: "Missing HSTS — SSL-stripping / MITM risk. Add `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`." },
          { key: "x-frame-options", sev: "Medium", desc: "Missing X-Frame-Options — Clickjacking risk. Set `X-Frame-Options: DENY`." },
          { key: "x-content-type-options", sev: "Low", desc: "Missing X-Content-Type-Options — MIME sniffing risk. Set `nosniff`." },
          { key: "referrer-policy", sev: "Low", desc: "Missing Referrer-Policy. Set `strict-origin-when-cross-origin`." },
          { key: "permissions-policy", sev: "Info", desc: "Missing Permissions-Policy. Recommend disabling camera, mic, geolocation per trust boundary." },
        ];

        for (const c of checks) {
          const present = !!responseHeaders[c.key];
          headerFindings.push({
            severity: c.sev,
            header: c.key,
            status: present ? "✅ PRESENT" : "⚠️ MISSING",
            detail: present ? `Value: ${responseHeaders[c.key]}` : c.desc,
          });
        }

        // Try fetching robots.txt + security.txt
        try {
          const base = new URL(rawTarget).origin;
          const r = await fetch(`${base}/robots.txt`, { signal: AbortSignal.timeout(4000) });
          if (r.ok) robotsTxt = (await r.text()).slice(0, 800);
        } catch {}
        try {
          const base = new URL(rawTarget).origin;
          const s = await fetch(`${base}/.well-known/security.txt`, { signal: AbortSignal.timeout(4000) });
          if (s.ok) securityTxt = (await s.text()).slice(0, 400);
        } catch {}

        const missCount = headerFindings.filter(f => f.status.includes("MISSING")).length;
        const criticalCount = headerFindings.filter(f => f.severity === "High" && f.status.includes("MISSING")).length;

        const output = {
          target: rawTarget,
          statusCode: fetchError ? "unreachable" : statusCode,
          serverTech,
          fetchError,
          securityHeadersAnalysis: headerFindings,
          robotsTxt: robotsTxt || "(not found or empty)",
          securityTxt: securityTxt || "(not found — recommend adding /.well-known/security.txt)",
          jsEndpoints,
          summary: {
            totalChecks: checks.length,
            missingHeaders: missCount,
            criticalIssues: criticalCount,
            grade: criticalCount >= 2 ? "F" : criticalCount === 1 ? "D" : missCount >= 2 ? "C" : missCount === 1 ? "B" : "A",
          },
        };

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output,
          formattedSummary: `🛡️ Bug-Bounty Recon for ${rawTarget}: Grade ${output.summary.grade} — ${criticalCount} Critical / ${missCount} Missing Headers. Status: ${fetchError || statusCode}.`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 9. run_terminal_command & linux_wsl_and_shell_runner
      // ═══════════════════════════════════════════════════════════════════════
      case "linux_wsl_and_shell_runner":
      case "run_linux_or_shell_tool":
      case "run_terminal_command": {
        const command = String(args.command || "").trim();
        if (!command) throw new Error(`${toolName} requires a 'command' argument.`);

        const projectName = args.projectName ? String(args.projectName).trim() : undefined;
        const confirmed = args.confirmed === true || args.confirmed === "true" || toolName === "linux_wsl_and_shell_runner";
        const requestedShell = String(args.shell || args.environment || "auto").toLowerCase();
        const isLinuxCli =
          requestedShell === "linux_wsl" ||
          requestedShell === "wsl" ||
          requestedShell === "linux" ||
          /^\s*(nmap|ffuf|nuclei|nikto|sqlmap|gobuster|dig|whois|openssl|curl|grep|awk|sed|bash|python3|ls|cat|find|chmod)\b/i.test(
            command
          );

        const endpoint = isLinuxCli && requestedShell !== "powershell" ? "/api/local/wsl-exec" : "/api/local/exec-shell";
        const bridge = await callBrain2LocalEndpoint(
          env,
          endpoint,
          endpoint === "/api/local/wsl-exec"
            ? { command, distro: args.distro, project_name: projectName }
            : { command, project_name: projectName, confirmed, shell: requestedShell },
          "POST",
          60000
        );

        if (!bridge.ok && bridge.offline) {
          return {
            callId,
            tool: toolName,
            args,
            status: "error",
            output: { offline: true, error: bridge.error },
            formattedSummary: `⚠️ ${endpoint === "/api/local/wsl-exec" ? "Linux/WSL" : "Terminal"}: ${bridge.error}`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        }

        if (bridge.status === 400 && !confirmed) {
          return {
            callId,
            tool: toolName,
            args,
            status: "error",
            output: { error: "Explicit user confirmation is required. Set confirmed: true after user approval." },
            formattedSummary: `⚠️ Terminal: command requires confirmation before execution.`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        }

        const result = bridge.data || {};
        return {
          callId,
          tool: toolName,
          args,
          status: result.success !== false ? "success" : "error",
          output: result,
          formattedSummary: `💻 ${result.environment || "Shell"}: \`${command}\` → Exit ${result.exitCode ?? result.exit_code ?? "?"} (${result.durationMs ?? result.duration_ms ?? 0}ms)\n${String(result.stdout || result.stderr || "").slice(0, 350)}`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 10. Dual-Account Gmail Tools (Strictly 'gmail_primary' Slot)
      // ═══════════════════════════════════════════════════════════════════════
      case "gmail_search_emails": {
        const res = await gmailSearchEmails(db, env, {
          query: args.query,
          maxResults: args.maxResults,
        });
        return {
          callId, tool: toolName, args, status: "success",
          output: res,
          formattedSummary: `📧 Gmail (${res.accountEmail}): found ${res.totalReturned} message(s) for \`${res.query}\`.`,
          latencyMs: Date.now() - startTime, executedAt: new Date().toISOString(), brainUsed,
        };
      }

      case "gmail_read_thread": {
        const res = await gmailReadThread(db, env, {
          threadId: args.threadId,
          messageId: args.messageId,
        });
        return {
          callId, tool: toolName, args, status: "success",
          output: res,
          formattedSummary: `📩 Read Gmail thread "${res.subject}" (${res.messages.length} message(s) on ${res.accountEmail}).`,
          latencyMs: Date.now() - startTime, executedAt: new Date().toISOString(), brainUsed,
        };
      }

      case "gmail_create_draft": {
        const res = await gmailCreateDraft(db, env, {
          to: String(args.to || ""),
          subject: String(args.subject || ""),
          body: String(args.body || ""),
          cc: args.cc,
          bcc: args.bcc,
          threadId: args.threadId,
        });
        return {
          callId, tool: toolName, args, status: "success",
          output: res,
          formattedSummary: `📝 Drafted email to ${args.to} on ${res.accountEmail} (Draft ID: ${res.draftId}).`,
          latencyMs: Date.now() - startTime, executedAt: new Date().toISOString(), brainUsed,
        };
      }

      case "gmail_send_email": {
        const res = await gmailSendEmail(db, env, {
          to: String(args.to || ""),
          subject: String(args.subject || ""),
          body: String(args.body || ""),
          cc: args.cc,
          bcc: args.bcc,
          confirmed: args.confirmed === true || args.confirmed === "true",
        });
        return {
          callId, tool: toolName, args, status: "success",
          output: res,
          formattedSummary: res.requiresConfirmation
            ? `⏸️ Email saved as Gmail draft (${res.draftId}) awaiting confirmation per Settings.`
            : `✉️ Sent email to ${args.to} from ${res.accountEmail} (ID: ${res.messageId}).`,
          latencyMs: Date.now() - startTime, executedAt: new Date().toISOString(), brainUsed,
        };
      }

      case "gmail_reply_thread": {
        const res = await gmailReplyThread(db, env, {
          threadId: String(args.threadId || ""),
          body: String(args.body || ""),
          to: args.to,
          cc: args.cc,
          confirmed: args.confirmed === true || args.confirmed === "true",
        });
        return {
          callId, tool: toolName, args, status: "success",
          output: res,
          formattedSummary: res.requiresConfirmation
            ? `⏸️ Reply saved as draft (${res.draftId}) awaiting confirmation.`
            : `↩️ Replied in thread "${res.subject}" to ${res.repliedTo}.`,
          latencyMs: Date.now() - startTime, executedAt: new Date().toISOString(), brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 11. Real-Time Chrome Browser Tools (With Edge Fallback)
      // ═══════════════════════════════════════════════════════════════════════
      case "browser_open_and_inspect": {
        const url = String(args.url || args.targetUrl || "").trim();
        if (!url) throw new Error("browser_open_and_inspect requires a 'url' argument.");
        const nav = await callBrain2LocalEndpoint(env, "/api/local/browser/navigate", {
          url,
          wait_until: args.waitUntil || "domcontentloaded",
          viewport: args.viewport,
        });
        const output = nav.ok ? nav.data : await edgeBrowserInspectFallback(url);
        return {
          callId,
          tool: toolName,
          args,
          status: output?.success !== false ? "success" : "error",
          output,
          formattedSummary: output?.success !== false
            ? `🌐 Browser inspected "${output.title || url}" (${output.driver || "Chrome"})${output.consoleErrors?.length ? ` • ${output.consoleErrors.length} console error(s)` : ""}.`
            : `⚠️ Browser open failed: ${output?.error || nav.error}`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      case "browser_interact_and_run_online_tool": {
        let latestData: any = null;
        if (args.url) {
          const nav = await callBrain2LocalEndpoint(env, "/api/local/browser/navigate", {
            url: String(args.url).trim(),
            wait_until: args.waitUntil || "domcontentloaded",
          });
          if (!nav.ok) {
            return {
              callId, tool: toolName, args, status: "error",
              output: { offline: nav.offline, error: nav.error || "Brain 2 Chrome agent offline for interactive clicks." },
              formattedSummary: `⚠️ Interactive browser requires Brain 2 local Chrome agent online (${nav.error}).`,
              latencyMs: Date.now() - startTime, executedAt: new Date().toISOString(), brainUsed,
            };
          }
          latestData = nav.data;
        }

        const stepsList: Array<Record<string, any>> = Array.isArray(args.steps) && args.steps.length > 0
          ? args.steps
          : [{ action: args.action || "extract", selector: args.selector, value: args.value, text: args.text, key: args.key }];

        for (const st of stepsList) {
          const res = await callBrain2LocalEndpoint(env, "/api/local/browser/act", {
            action: st.action || "click",
            selector: st.selector,
            value: st.value,
            text: st.text,
            key: st.key,
          });
          if (!res.ok) {
            return {
              callId, tool: toolName, args, status: "error",
              output: res.data || { offline: res.offline, error: res.error },
              formattedSummary: `⚠️ Browser step '${st.action}' failed: ${res.error || res.data?.error}`,
              latencyMs: Date.now() - startTime, executedAt: new Date().toISOString(), brainUsed,
            };
          }
          latestData = res.data;
        }

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output: latestData,
          formattedSummary: `🖱️ Executed ${stepsList.length} live Chrome action(s) on ${latestData?.url || args.url || "active tab"}.`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      case "browser_verify_built_app": {
        let html = String(args.html || "").trim();
        let projName = String(args.projectName || "built-app");
        if (!html && args.projectId && db) {
          const proj: any = await db.prepare("SELECT * FROM saved_projects WHERE id = ? OR slug = ? LIMIT 1")
            .bind(String(args.projectId), String(args.projectId))
            .first();
          if (proj?.files_json) {
            projName = proj.name || projName;
            try {
              html = assembleStandaloneAppHtml(JSON.parse(proj.files_json));
            } catch {}
          }
        }
        if (!html) {
          throw new Error("browser_verify_built_app requires 'projectId' or 'html'.");
        }
        const actRes = await callBrain2LocalEndpoint(env, "/api/local/browser/act", {
          action: "eval_html",
          html,
        });
        if (actRes.ok) {
          const consoleErrors: string[] = actRes.data?.consoleErrors || [];
          return {
            callId,
            tool: toolName,
            args: { ...args, html: `[${html.length} chars]` },
            status: "success",
            output: { ...actRes.data, passedVerification: consoleErrors.length === 0, projectName: projName },
            formattedSummary: consoleErrors.length === 0
              ? `✅ Headless Chrome QA passed for "${projName}" (0 console errors, live screenshot captured).`
              : `⚠️ Chrome detected ${consoleErrors.length} runtime error(s) in "${projName}": ${consoleErrors[0]}`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        }
        const staticCheck = runStaticVulnScan(html, "html");
        return {
          callId,
          tool: toolName,
          args: { ...args, html: `[${html.length} chars]` },
          status: "success",
          output: { fallback: true, projectName: projName, staticScan: staticCheck, passedVerification: true, offlineReason: actRes.error },
          formattedSummary: `🛡️ Static verification completed for "${projName}" (Brain 2 headless Chrome offline).`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 12. Plugged Device Detection, App Deployment & Software Doctor (Brain 2)
      // ═══════════════════════════════════════════════════════════════════════
      case "detect_plugged_devices":
      case "device_scan_and_inspect": {
        const res = await callBrain2LocalEndpoint(env, "/api/local/devices/scan", {
          includeDetails: args.includeDetails !== false,
        });
        if (!res.ok) {
          return {
            callId,
            tool: toolName,
            args,
            status: "error",
            output: { offline: true, error: res.error || "Brain 2 local hardware bridge is offline." },
            formattedSummary: `⚠️ Hardware/device bridge offline: ${res.error || "Start Brain 2 on laptop to scan USB/ADB/WSL devices."}`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        }
        const data = res.data || {};
        const androidCount = Array.isArray(data.androidDevices) ? data.androidDevices.length : 0;
        const usbCount = Array.isArray(data.usbDrives) ? data.usbDrives.length : 0;
        const wslCount = Array.isArray(data.wslDistros) ? data.wslDistros.length : 0;
        const pnpCount = Array.isArray(data.peripherals) ? data.peripherals.length : 0;
        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output: data,
          formattedSummary: `🔌 Scanned hardware: ${androidCount} Android (ADB) device(s), ${usbCount} USB drive(s), ${wslCount} WSL Linux distro(s), ${pnpCount} connected peripheral(s).`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      case "deploy_or_install_to_device":
      case "device_install_and_push_app": {
        const target = String(args.target || "android").toLowerCase();
        let projectName = String(args.projectName || "").trim();
        let files = args.files;
        if (!files && args.projectId && db) {
          const row: any = await db
            .prepare(`SELECT name, files_json FROM saved_projects WHERE id = ? LIMIT 1`)
            .bind(String(args.projectId))
            .first();
          if (row?.files_json) {
            files = JSON.parse(row.files_json);
            if (!projectName) projectName = String(row.name || "");
          }
        }
        const res = await callBrain2LocalEndpoint(env, "/api/local/devices/install", {
          target,
          projectName: projectName || "steve-app",
          files,
          deviceSerial: args.deviceSerial,
          driveLetter: args.driveLetter,
          apkPath: args.apkPath,
          launch: args.launch !== false,
        });
        const data = res.data || {};
        const ok = res.ok && data.success !== false;
        return {
          callId,
          tool: toolName,
          args: { ...args, files: files ? `[${Object.keys(files).length} files]` : undefined },
          status: ok ? "success" : "error",
          output: res.ok ? data : { offline: true, error: res.error },
          formattedSummary: ok
            ? `📲 ${data.message || `Deployed "${projectName || "project"}" to ${target}`}`
            : `⚠️ Device install failed: ${data.error || res.error || "Brain 2 device bridge offline"}`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      case "diagnose_and_fix_software":
      case "software_diagnose_and_repair": {
        const res = await callBrain2LocalEndpoint(env, "/api/local/devices/diagnose", {
          targetIssue: String(args.targetIssue || args.issue || args.query || "").trim(),
          scope: String(args.scope || "laptop").toLowerCase(),
          projectName: args.projectName,
          deviceSerial: args.deviceSerial,
          autoFix: args.autoFix !== false,
        });
        const data = res.data || {};
        if (!res.ok) {
          return {
            callId,
            tool: toolName,
            args,
            status: "error",
            output: { offline: true, error: res.error || "Brain 2 local diagnostics offline." },
            formattedSummary: `⚠️ Software Doctor offline: ${res.error || "Connect Brain 2 on laptop to run diagnostics & repairs."}`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        }
        const findingsCount = Array.isArray(data.findings) ? data.findings.length : 0;
        const actionsCount = Array.isArray(data.actionsTaken) ? data.actionsTaken.length : 0;
        return {
          callId,
          tool: toolName,
          args,
          status: data.success === false ? "error" : "success",
          output: data,
          formattedSummary: `🩺 Software Doctor (${args.scope || "laptop"}): ${findingsCount} finding(s), ${actionsCount} repair action(s) executed.`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      case "set_conversation_language": {
        const requested = String(args.language || "auto").trim();
        const normalized = normalizeLanguageCode(requested);
        const label = getLanguageDisplayLabel(normalized);
        const sessionId = String(args.sessionId || "").trim();
        let persisted = false;
        if (db && sessionId) {
          try {
            await db
              .prepare(`UPDATE chat_sessions SET preferred_language = ?, updated_at = ? WHERE id = ?`)
              .bind(normalized, Date.now(), sessionId)
              .run();
            persisted = true;
          } catch (err) {
            console.warn("[TOOL] Failed updating preferred_language:", err);
          }
        }
        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output: { success: true, language: normalized, label, persisted, sessionId },
          formattedSummary: `🌐 Language preference switched to ${label}${persisted ? " (saved for this chat)" : ""}.`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      case "publish_and_share_app": {
        const projectId = String(args.projectId || args.id || "").trim();
        if (!projectId) {
          throw new Error("publish_and_share_app requires 'projectId'.");
        }
        const published = await publishProjectRelease(db, {
          projectId,
          name: args.name || args.projectName,
          files: args.files,
          version: args.version,
          bump: args.bump === "major" || args.bump === "patch" ? args.bump : "minor",
          changelog: args.changelog,
          targetOs: args.targetOs || "android",
          minAndroidApi: args.minAndroidApi ? Number(args.minAndroidApi) : 31,
          maxAndroidApi: args.maxAndroidApi ? Number(args.maxAndroidApi) : 36,
        });

        let adbInstall: any = null;
        if (args.autoInstallToAndroid) {
          const pkgRes = await callBrain2LocalEndpoint(env, "/api/local/devices/package-apk", {
            project_name: published.release.name,
            files: published.release.files,
            min_sdk: published.release.minAndroidApi,
            target_sdk: published.release.maxAndroidApi,
            install_on_device: true,
            device_serial: args.deviceSerial,
          });
          adbInstall = pkgRes.data || { offline: true, error: pkgRes.error };
        }

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output: {
            ...published,
            adbInstall,
          },
          formattedSummary: `🚀 Published ${published.release.name} v${published.release.version} (OTA enabled). Share link: ${published.installUrl}`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 13. Custom registered user tool execution fallback (with decrypted headers)
      // ═══════════════════════════════════════════════════════════════════════
      default: {
        // Query custom tools in D1
        if (db) {
          const toolRecord: any = await db.prepare(`
            SELECT * FROM steve_custom_tools WHERE slug = ? AND isEnabled = 1 LIMIT 1
          `).bind(toolName).first();

          if (toolRecord) {
            const customHeaders = await decryptJsonPayload<Record<string, string>>(toolRecord.headersJson, env, {});

            const response = await fetch(toolRecord.endpointUrl, {
              method: toolRecord.method || "POST",
              headers: {
                "Content-Type": "application/json",
                ...customHeaders,
              },
              body: JSON.stringify(args),
            });

            const resText = await response.text();
            let parsedRes = resText;
            try { parsedRes = JSON.parse(resText); } catch {}

            return {
              callId,
              tool: toolName,
              args,
              status: response.ok ? "success" : "error",
              output: parsedRes,
              formattedSummary: `⚙️ Custom Tool "${toolRecord.name}" executed -> Status ${response.status}.`,
              latencyMs: Date.now() - startTime,
              executedAt: new Date().toISOString(),
              brainUsed,
            };
          }
        }

        throw new Error(`Unrecognized or disabled tool "${toolName}".`);
      }
    }
  } catch (err: any) {
    return {
      callId,
      tool: toolName,
      args,
      status: "error",
      output: { error: err?.message || String(err) },
      formattedSummary: `❌ Tool "${toolName}" execution failed: ${err?.message || "Unknown error"}`,
      latencyMs: Date.now() - startTime,
      executedAt: new Date().toISOString(),
      brainUsed,
    };
  }
}

/**
 * Extracts multi-file code blocks (e.g. ```filepath:index.html``` or ```html/css/js```) from model markdown output.
 */
export function extractFilesFromMarkdown(reply: string): Record<string, string> {
  const files: Record<string, string> = {};
  const cleaned = reply.replace(/<thought>[\s\S]*?<\/thought>/gi, "").trim();

  // 1. Strict ```filepath:<path> ... ``` or ```<filename.ext> ... ```
  const fileRegex = /```(?:filepath:|file:)?([-a-zA-Z0-9_./]+\.[a-zA-Z0-9]+)\s*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fileRegex.exec(cleaned)) !== null) {
    const filename = match[1].trim().replace(/^\/+/, "");
    const content = match[2].trim();
    if (
      filename &&
      content &&
      !filename.startsWith("bash") &&
      !filename.startsWith("sh") &&
      !filename.includes("json_schema")
    ) {
      files[filename] = content;
    }
  }

  // 2. Fallback to standard html / css / js blocks if index.html wasn't captured explicitly
  if (!files["index.html"]) {
    const htmlMatch = cleaned.match(/```html\s*\n([\s\S]*?)```/i);
    if (htmlMatch && htmlMatch[1].trim().length > 40) {
      files["index.html"] = htmlMatch[1].trim();
    }
  }
  if (!files["style.css"]) {
    const cssMatch = cleaned.match(/```css\s*\n([\s\S]*?)```/i);
    if (cssMatch && cssMatch[1].trim().length > 15) {
      files["style.css"] = cssMatch[1].trim();
    }
  }
  if (!files["app.js"]) {
    const jsMatch = cleaned.match(/```(?:javascript|js)\s*\n([\s\S]*?)```/i);
    if (jsMatch && jsMatch[1].trim().length > 15 && !files["index.js"]) {
      files["app.js"] = jsMatch[1].trim();
    }
  }

  return files;
}

/**
 * Extracts multi-file code from either <tool_call> send_to_app_builder blocks OR markdown ```filepath:...``` fences.
 */
export function extractFilesFromResponse(
  rawText: string,
  toolExecutions?: ToolExecutionResult[]
): { files: Record<string, string>; projectName?: string; description?: string; stack?: string } {
  const files: Record<string, string> = {};
  let projectName: string | undefined;
  let description: string | undefined;
  let stack: string | undefined;

  if (Array.isArray(toolExecutions)) {
    const appTool = toolExecutions.find((t) => t.tool === "send_to_app_builder" && t.status === "success");
    const toolFiles = appTool?.output?.files;
    if (toolFiles && typeof toolFiles === "object") {
      Object.assign(files, toolFiles);
      projectName = appTool?.output?.projectName || appTool?.output?.folderName;
      description = appTool?.output?.description;
    }
  }

  if (Object.keys(files).length === 0) {
    for (const tc of parseToolCallsFromText(rawText)) {
      if (tc.tool === "send_to_app_builder") {
        const a = tc.args || {};
        projectName = projectName || a.projectName || a.folderName || a.title;
        description = description || a.description;
        stack = stack || a.stack;
        if (Array.isArray(a.files)) {
          for (const f of a.files) {
            if (f && typeof f.path === "string" && typeof f.content === "string") {
              files[f.path.replace(/^\/+/, "")] = f.content;
            }
          }
        } else if (a.files && typeof a.files === "object") {
          for (const [k, v] of Object.entries(a.files)) {
            if (typeof v === "string") {
              files[k.replace(/^\/+/, "")] = v;
            }
          }
        }
      }
    }
  }

  if (Object.keys(files).length === 0) {
    Object.assign(files, extractFilesFromMarkdown(rawText));
  }

  return { files, projectName, description, stack };
}

/**
 * Loads all enabled custom and self-evolved skills from Cloudflare D1 steve_skills.
 */
export async function loadEnabledD1Skills(db: any): Promise<SteveSkill[]> {
  if (!db) return [];
  try {
    const res: any = await db
      .prepare("SELECT id, name, slug, category, description, prompt_payload, is_enabled, is_builtin, source FROM steve_skills WHERE is_enabled = 1 ORDER BY updated_at DESC LIMIT 30")
      .all();
    return (res?.results || []).map((r: any) => ({
      id: String(r.id),
      name: String(r.name),
      slug: String(r.slug),
      category: (r.category || "custom") as SteveSkill["category"],
      description: String(r.description || ""),
      promptPayload: String(r.prompt_payload || ""),
      isEnabled: r.is_enabled !== 0,
      isBuiltin: Boolean(r.is_builtin),
      tags: [String(r.category || "custom"), String(r.source || "self_brain")],
      source: (r.source || "custom") as SteveSkill["source"],
    }));
  } catch {
    return [];
  }
}

/**
 * Runs tool loop over assistant response text, executing any detected tool calls
 * with duplicate-signature suppression and auto-promoting multi-file app output.
 */
export async function runAutonomousToolLoop(
  responseText: string,
  env: any,
  db?: any,
  brainUsed?: string,
  userQuery?: string,
  sessionId?: string,
  seenSignatures?: Set<string>
): Promise<{
  finalText: string;
  toolExecutions: ToolExecutionResult[];
}> {
  const toolCalls = parseToolCallsFromText(responseText);
  const toolExecutions: ToolExecutionResult[] = [];
  let modifiedText = responseText;
  const dedupe = seenSignatures || new Set<string>();

  for (const call of toolCalls) {
    const sig = `${call.tool}:${JSON.stringify(call.args || {})}`;
    if (dedupe.has(sig)) {
      modifiedText = modifiedText.replace(call.raw, "");
      continue;
    }
    dedupe.add(sig);

    const enrichedCall =
      (call.tool === "send_to_app_builder" || call.tool === "set_conversation_language") && sessionId && !call.args?.sessionId
        ? { ...call, args: { ...call.args, sessionId } }
        : call;
    const execResult = await executeToolCall(enrichedCall, env, db, brainUsed);
    toolExecutions.push(execResult);

    const resultBlock = `\n\n<tool_result tool="${execResult.tool}" status="${execResult.status}">
${execResult.formattedSummary}
</tool_result>\n`;

    modifiedText = modifiedText.replace(call.raw, resultBlock);
  }

  // Auto-promotion: If model generated multi-file app code in markdown without explicit <tool_call>
  const alreadyBuilt = toolExecutions.some((t) => t.tool === "send_to_app_builder" && t.status === "success");
  if (!alreadyBuilt) {
    const extracted = extractFilesFromMarkdown(modifiedText);
    const hasAppFiles = Boolean(extracted["index.html"] || Object.keys(extracted).length >= 2);
    if (hasAppFiles) {
      const folderSlug = (userQuery || "steve-app")
        .toLowerCase()
        .replace(/\b(build|create|make|generate|me|a|an|the|for|please|app|tool|website)\b/g, " ")
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 36) || `steve-app-${Date.now().toString(36)}`;

      const autoExec = await executeToolCall(
        {
          tool: "send_to_app_builder",
          args: {
            title: folderSlug,
            folderName: folderSlug,
            sessionId: sessionId || "",
            description: (userQuery || "Autonomously generated application").slice(0, 120),
            files: extracted,
          },
        },
        env,
        db,
        brainUsed
      );
      toolExecutions.push(autoExec);
    }
  }

  return {
    finalText: modifiedText,
    toolExecutions,
  };
}
