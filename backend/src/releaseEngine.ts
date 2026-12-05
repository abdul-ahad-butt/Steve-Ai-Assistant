/**
 * Steve App Release & Over-The-Air (OTA) Self-Update Engine
 *
 * Powers:
 *  - Semantic release versioning in D1 `app_releases` (1.0.0 -> 1.0.1 / 1.1.0)
 *  - Public `/api/apps/:projectId/manifest.json` & standalone `/download` bundles
 *  - Lightweight idempotent `SteveAutoUpdater` module injected into generated apps
 */

export interface AppReleaseRecord {
  id: string;
  projectId: string;
  name: string;
  version: string;
  changelog: string;
  targetOs: string;
  minAndroidApi: number;
  maxAndroidApi: number;
  files: Record<string, string>;
  apkDownloadUrl: string;
  filesHash: string;
  createdAt: string;
}

const PAGES_APP_ORIGIN = "https://steve-ai-assistant.pages.dev";
const WORKER_API_ORIGIN = "https://steve-ai-assistant.ahad35738.workers.dev";

export function bumpSemver(current?: string | null, bump: "patch" | "minor" | "major" = "patch"): string {
  const clean = String(current || "").trim().replace(/^v/i, "");
  const m = clean.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return "1.0.0";
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

export async function hashFilesMap(files: Record<string, string>): Promise<string> {
  const keys = Object.keys(files).sort();
  const payload = keys.map((k) => `${k}:${files[k]}`).join("\n");
  const bytes = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function buildSteveAutoUpdaterScript(
  projectId: string,
  currentVersion: string,
  apiOrigin = WORKER_API_ORIGIN
): string {
  const safeOrigin = apiOrigin.replace(/\/+$/, "");
  const safePid = encodeURIComponent(projectId);
  return `<!-- STEVE_AUTO_UPDATER_START -->
<script data-steve-updater="true">
(function(){
  if (window.__steveUpdaterBound) return;
  window.__steveUpdaterBound = true;
  var PROJECT_ID = ${JSON.stringify(projectId)};
  var CURRENT_VERSION = ${JSON.stringify(currentVersion)};
  var MANIFEST_URL = ${JSON.stringify(`${safeOrigin}/api/apps/${safePid}/manifest.json`)};

  function showUpdateBanner(nextVer, changelog, applyFn) {
    if (document.getElementById('steve-ota-banner')) return;
    var bar = document.createElement('div');
    bar.id = 'steve-ota-banner';
    bar.style.cssText = 'position:fixed;bottom:14px;left:14px;right:14px;z-index:99999;background:#091426;color:#e2e8f0;border:1px solid rgba(6,182,212,0.55);border-radius:14px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;font-family:system-ui,sans-serif;font-size:12px;box-shadow:0 10px 30px rgba(0,0,0,0.45);';
    var info = document.createElement('div');
    info.innerHTML = '<strong style="color:#67e8f9">Update v' + String(nextVer).replace(/</g,'') + ' ready</strong><div style="color:#94a3b8;font-size:11px;margin-top:2px">' + String(changelog || 'New features & improvements').replace(/</g,'') + '</div>';
    var btn = document.createElement('button');
    btn.textContent = 'Apply OTA';
    btn.style.cssText = 'background:linear-gradient(135deg,#06b6d4,#10b981);color:#04121b;border:none;border-radius:10px;padding:7px 12px;font-weight:700;cursor:pointer;white-space:nowrap;';
    btn.onclick = applyFn;
    bar.appendChild(info);
    bar.appendChild(btn);
    document.body && document.body.appendChild(bar);
  }

  async function checkForUpdate(autoApply) {
    try {
      var res = await fetch(MANIFEST_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return null;
      var manifest = await res.json();
      if (!manifest || !manifest.version || manifest.version === CURRENT_VERSION) return { upToDate: true, manifest: manifest };

      var applyUpdate = async function() {
        try {
          if (manifest.bundleUrl) {
            var bRes = await fetch(manifest.bundleUrl + (manifest.bundleUrl.indexOf('?') >= 0 ? '&' : '?') + 'v=' + encodeURIComponent(manifest.version), { cache: 'no-store' });
            if (bRes.ok) {
              var nextHtml = await bRes.text();
              try { localStorage.setItem('steve_ota_ver_' + PROJECT_ID, manifest.version); } catch (e) {}
              document.open();
              document.write(nextHtml);
              document.close();
              return;
            }
          }
          window.location.reload();
        } catch (e) {}
      };

      if (autoApply) {
        await applyUpdate();
      } else {
        showUpdateBanner(manifest.version, manifest.changelog, applyUpdate);
      }
      return { upToDate: false, manifest: manifest };
    } catch (err) {
      return null;
    }
  }

  window.SteveAutoUpdater = { version: CURRENT_VERSION, projectId: PROJECT_ID, checkNow: checkForUpdate };
  if (typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.protocol)) {
    setTimeout(function() { checkForUpdate(false); }, 1800);
  }
})();
</script>
<!-- STEVE_AUTO_UPDATER_END -->`;
}

export function injectAutoUpdaterIntoFiles(
  files: Record<string, string>,
  projectId: string,
  version: string,
  apiOrigin = WORKER_API_ORIGIN
): Record<string, string> {
  const nextFiles: Record<string, string> = { ...files };
  const htmlKey = Object.keys(nextFiles).find((k) => k.toLowerCase() === "index.html");
  if (!htmlKey) return nextFiles;

  let html = nextFiles[htmlKey].replace(
    /<!-- STEVE_AUTO_UPDATER_START -->[\s\S]*?<!-- STEVE_AUTO_UPDATER_END -->/gi,
    ""
  );
  const scriptBlock = buildSteveAutoUpdaterScript(projectId, version, apiOrigin);

  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, () => `${scriptBlock}\n</body>`);
  } else {
    html = `${html}\n${scriptBlock}`;
  }
  nextFiles[htmlKey] = html;
  return nextFiles;
}

export function buildStandaloneBundleHtml(files: Record<string, string>, title = "Steve App"): string {
  const rawHtml = files["index.html"] || `<!DOCTYPE html><html><head><title>${title}</title></head><body><div id="app"></div></body></html>`;
  const cssBlocks = Object.entries(files)
    .filter(([k]) => k.toLowerCase().endsWith(".css"))
    .map(([, v]) => `<style>\n${v}\n</style>`)
    .join("\n");
  const jsBlocks = Object.entries(files)
    .filter(([k]) => {
      const lower = k.toLowerCase();
      return (lower.endsWith(".js") || lower.endsWith(".mjs")) && !["sw.js", "worker.js", "server.js"].includes(lower);
    })
    .map(([, v]) => `<script>\n${v.replace(/<\/script/gi, "<\\/script")}\n</script>`)
    .join("\n");

  let out = rawHtml
    .replace(/<link[^>]*href=["'][^"']+\.css["'][^>]*>/gi, "")
    .replace(/<script[^>]*src=["'][^"']+\.(?:js|mjs)["'][^>]*><\/script>/gi, "");

  if (cssBlocks) {
    out = /<\/head>/i.test(out) ? out.replace(/<\/head>/i, () => `${cssBlocks}\n</head>`) : `${cssBlocks}\n${out}`;
  }
  if (jsBlocks) {
    out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, () => `${jsBlocks}\n</body>`) : `${out}\n${jsBlocks}`;
  }
  return out;
}

export async function ensureAppReleasesSchema(db: any): Promise<void> {
  if (!db) return;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS app_releases (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT DEFAULT '',
      version TEXT NOT NULL,
      changelog TEXT DEFAULT '',
      target_os TEXT DEFAULT 'android',
      min_android_api INTEGER DEFAULT 31,
      max_android_api INTEGER DEFAULT 36,
      bundle_json TEXT NOT NULL,
      apk_download_url TEXT DEFAULT '',
      files_hash TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
}

export async function publishProjectRelease(
  db: any,
  params: {
    projectId: string;
    name?: string;
    files?: Record<string, string>;
    version?: string;
    bump?: "patch" | "minor" | "major";
    changelog?: string;
    targetOs?: string;
    minAndroidApi?: number;
    maxAndroidApi?: number;
    apkDownloadUrl?: string;
    apiOrigin?: string;
    pagesOrigin?: string;
    embedUpdater?: boolean;
  }
): Promise<{
  release: AppReleaseRecord;
  installUrl: string;
  manifestUrl: string;
  downloadUrl: string;
}> {
  if (!db) throw new Error("Cloudflare D1 database binding is required to publish app releases.");
  await ensureAppReleasesSchema(db);

  const projectId = String(params.projectId || "").trim();
  if (!projectId) throw new Error("projectId is required");

  let baseFiles = params.files && Object.keys(params.files).length > 0 ? { ...params.files } : null;
  let projName = String(params.name || "").trim();

  if (!baseFiles || !projName) {
    const savedRow: any = await db
      .prepare("SELECT name, files_json, framework FROM saved_projects WHERE id = ? LIMIT 1")
      .bind(projectId)
      .first()
      .catch(() => null);
    if (savedRow) {
      if (!projName) projName = String(savedRow.name || projectId);
      if (!baseFiles && savedRow.files_json) {
        try {
          baseFiles = JSON.parse(savedRow.files_json);
        } catch {}
      }
    }
  }

  if (!baseFiles || Object.keys(baseFiles).length === 0) {
    throw new Error(`Project '${projectId}' has no files to publish.`);
  }
  if (!projName) projName = projectId;

  const latestPrev: any = await db
    .prepare("SELECT version FROM app_releases WHERE project_id = ? ORDER BY created_at DESC LIMIT 1")
    .bind(projectId)
    .first()
    .catch(() => null);

  const nextVersion =
    (params.version && String(params.version).trim().replace(/^v/i, "")) ||
    bumpSemver(latestPrev?.version, params.bump || (latestPrev ? "minor" : "patch"));

  const apiOrigin = (params.apiOrigin || WORKER_API_ORIGIN).replace(/\/+$/, "");
  const pagesOrigin = (params.pagesOrigin || PAGES_APP_ORIGIN).replace(/\/+$/, "");

  const preparedFiles =
    params.embedUpdater === false
      ? baseFiles
      : injectAutoUpdaterIntoFiles(baseFiles, projectId, nextVersion, apiOrigin);

  const filesHash = await hashFilesMap(preparedFiles);
  const releaseId = `rel_${projectId}_${nextVersion.replace(/[^a-z0-9._-]/gi, "_")}_${Date.now().toString(36)}`;
  const targetOs = String(params.targetOs || "android").trim().toLowerCase();
  const minApi = Number(params.minAndroidApi || 31);
  const maxApi = Number(params.maxAndroidApi || 36);
  const changelog = String(params.changelog || (latestPrev ? `OTA Update v${nextVersion}` : "Initial Production Release")).trim();
  const apkUrl = String(params.apkDownloadUrl || "").trim();
  const createdAt = new Date().toISOString();

  await db.prepare(`
    INSERT INTO app_releases (
      id, project_id, name, version, changelog, target_os, min_android_api, max_android_api,
      bundle_json, apk_download_url, files_hash, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    releaseId,
    projectId,
    projName,
    nextVersion,
    changelog,
    targetOs,
    minApi,
    maxApi,
    JSON.stringify(preparedFiles),
    apkUrl,
    filesHash,
    createdAt
  ).run();

  const installUrl = `${pagesOrigin}/install/${encodeURIComponent(projectId)}`;
  const manifestUrl = `${apiOrigin}/api/apps/${encodeURIComponent(projectId)}/manifest.json`;
  const downloadUrl = `${apiOrigin}/api/apps/${encodeURIComponent(projectId)}/download?format=html&dl=1`;

  await db.prepare(`
    UPDATE saved_projects
    SET files_json = ?, deploy_status = 'published', deploy_url = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).bind(JSON.stringify(preparedFiles), installUrl, projectId).run().catch(() => {});

  return {
    release: {
      id: releaseId,
      projectId,
      name: projName,
      version: nextVersion,
      changelog,
      targetOs,
      minAndroidApi: minApi,
      maxAndroidApi: maxApi,
      files: preparedFiles,
      apkDownloadUrl: apkUrl,
      filesHash,
      createdAt,
    },
    installUrl,
    manifestUrl,
    downloadUrl,
  };
}

export async function getLatestAppManifest(
  db: any,
  projectId: string,
  apiOrigin = WORKER_API_ORIGIN,
  pagesOrigin = PAGES_APP_ORIGIN
): Promise<{
  projectId: string;
  name: string;
  version: string;
  changelog: string;
  targetOs: string;
  minAndroidApi: number;
  maxAndroidApi: number;
  filesHash: string;
  updatedAt: string;
  installUrl: string;
  bundleUrl: string;
  apkUrl: string;
  files: Record<string, string>;
} | null> {
  if (!db) return null;
  await ensureAppReleasesSchema(db);

  const safeOrigin = apiOrigin.replace(/\/+$/, "");
  const safePages = pagesOrigin.replace(/\/+$/, "");
  const safePid = encodeURIComponent(projectId);

  const relRow: any = await db
    .prepare("SELECT * FROM app_releases WHERE project_id = ? ORDER BY created_at DESC LIMIT 1")
    .bind(projectId)
    .first()
    .catch(() => null);

  if (relRow) {
    let files: Record<string, string> = {};
    try {
      files = JSON.parse(relRow.bundle_json || "{}");
    } catch {}
    return {
      projectId,
      name: String(relRow.name || projectId),
      version: String(relRow.version || "1.0.0"),
      changelog: String(relRow.changelog || "Latest release"),
      targetOs: String(relRow.target_os || "android"),
      minAndroidApi: Number(relRow.min_android_api || 31),
      maxAndroidApi: Number(relRow.max_android_api || 36),
      filesHash: String(relRow.files_hash || ""),
      updatedAt: String(relRow.created_at || new Date().toISOString()),
      installUrl: `${safePages}/install/${safePid}`,
      bundleUrl: `${safeOrigin}/api/apps/${safePid}/download?format=html`,
      apkUrl: relRow.apk_download_url
        ? String(relRow.apk_download_url)
        : `${safeOrigin}/api/apps/${safePid}/download?format=html&dl=1`,
      files,
    };
  }

  const savedRow: any = await db
    .prepare("SELECT id, name, framework, files_json, updated_at FROM saved_projects WHERE id = ? LIMIT 1")
    .bind(projectId)
    .first()
    .catch(() => null);
  if (!savedRow) return null;

  let files: Record<string, string> = {};
  try {
    files = JSON.parse(savedRow.files_json || "{}");
  } catch {}
  return {
    projectId,
    name: String(savedRow.name || projectId),
    version: "1.0.0",
    changelog: "Initial workspace snapshot",
    targetOs: String(savedRow.framework || "android"),
    minAndroidApi: 31,
    maxAndroidApi: 36,
    filesHash: await hashFilesMap(files),
    updatedAt: String(savedRow.updated_at || new Date().toISOString()),
    installUrl: `${safePages}/install/${safePid}`,
    bundleUrl: `${safeOrigin}/api/apps/${safePid}/download?format=html`,
    apkUrl: `${safeOrigin}/api/apps/${safePid}/download?format=html&dl=1`,
    files,
  };
}
