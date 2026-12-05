import React, { useState, useEffect, useMemo } from "react";
import {
  Folder,
  FileCode,
  FileText,
  Smartphone,
  Play,
  Download,
  Terminal,
  Check,
  Copy,
  Plus,
  Trash2,
  Laptop,
  CheckCircle2,
  HardDrive,
  Sparkles,
  Zap,
  Loader2,
  Save,
  Rocket,
  Cloud,
  Pencil,
  StopCircle,
  ExternalLink,
  Share2,
  MoreVertical,
  ShieldCheck,
  X,
} from "lucide-react";
import { downloadZip } from "../lib/zip";
import {
  api,
  type SavedProjectItem,
  type AttachmentItem,
  type PublishReleaseResponse,
  type PackageApkResponse,
} from "../lib/api";
import { DeploymentActionCard } from "./DeploymentActionCard";
import { TerminalDrawer } from "./TerminalDrawer";
import { AttachmentButtons, AttachmentPreviewList } from "./AttachmentBar";
import { extractClipboardAttachments, extractDropAttachments } from "../lib/attachments";
import { VirtualDevicePreview, type DevicePreviewMode } from "./VirtualDevicePreview";
import { QrSvgCode } from "./AppInstallPage";

// Pre-packaged Starter Templates
const STARTER_TEMPLATES: Record<
  string,
  { name: string; type: string; description: string; files: Record<string, string> }
> = {
  pwa_expense_tracker: {
    name: "Mobile Expense Tracker",
    type: "PWA (No Android Studio Needed)",
    description: "Installable Mobile Expense Tracker with offline service worker & touch gestures.",
    files: {
      "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no, viewport-fit=cover">
  <meta name="theme-color" content="#0a0f1d">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <link rel="manifest" href="manifest.json">
  <title>Expense Tracker</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="mobile-frame">
    <header class="app-header">
      <div class="header-brand">
        <span class="status-pulse"></span>
        <h1>Steve Expenses</h1>
      </div>
      <span class="pwa-badge">PWA Ready</span>
    </header>

    <main class="app-body">
      <!-- Balance Card -->
      <section class="balance-card">
        <span class="card-subtitle">Total Net Balance</span>
        <h2 id="totalBalance">$2,840.50</h2>
        <div class="metrics-grid">
          <div class="metric"><span class="badge income">↓ +$3,400</span> Income</div>
          <div class="metric"><span class="badge expense">↑ -$559.50</span> Spent</div>
        </div>
      </section>

      <!-- Transaction Form -->
      <section class="form-card">
        <h3>+ New Expense</h3>
        <form id="expenseForm">
          <input type="text" id="desc" placeholder="Expense title (e.g. Server hosting)" required>
          <div class="split-inputs">
            <input type="number" id="amount" placeholder="Amount ($)" step="0.01" required>
            <select id="category">
              <option value="💻 Tech">💻 Tech</option>
              <option value="🍔 Food">🍔 Food</option>
              <option value="🚗 Travel">🚗 Travel</option>
              <option value="⚡ Utilities">⚡ Utilities</option>
            </select>
          </div>
          <button type="submit" class="primary-btn">Record Transaction</button>
        </form>
      </section>

      <!-- Transactions List -->
      <section class="activity-section">
        <h3>Recent Transactions</h3>
        <ul id="txList" class="tx-list"></ul>
      </section>
    </main>

    <!-- Mobile Navigation Bar -->
    <nav class="bottom-bar">
      <button class="bar-btn active">📊 Vault</button>
      <button class="bar-btn">📈 Analytics</button>
      <button class="bar-btn">⚙️ Settings</button>
    </nav>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
      "style.css": `:root {
  --bg-dark: #070b14;
  --bg-card: #0f172a;
  --cyan: #00f0ff;
  --emerald: #10b981;
  --rose: #f43f5e;
  --text: #f8fafc;
  --muted: #94a3b8;
  --border: rgba(0, 240, 255, 0.15);
}
* { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
body { background: var(--bg-dark); color: var(--text); min-height: 100vh; display: flex; justify-content: center; }
.mobile-frame { width: 100%; max-width: 440px; min-height: 100vh; background: var(--bg-dark); display: flex; flex-direction: column; border-left: 1px solid var(--border); border-right: 1px solid var(--border); }
.app-header { display: flex; justify-content: space-between; align-items: center; padding: 1.25rem; background: rgba(15, 23, 42, 0.85); backdrop-filter: blur(12px); border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 10; }
.header-brand { display: flex; align-items: center; gap: 0.5rem; }
.status-pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--emerald); box-shadow: 0 0 10px var(--emerald); }
.app-header h1 { font-size: 1.15rem; font-weight: 700; color: #fff; }
.pwa-badge { font-size: 0.7rem; font-weight: 700; padding: 0.2rem 0.5rem; border-radius: 9999px; background: rgba(0, 240, 255, 0.1); border: 1px solid var(--cyan); color: var(--cyan); }
.app-body { padding: 1.25rem; flex: 1; display: flex; flex-direction: column; gap: 1.25rem; }
.balance-card { background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); border: 1px solid rgba(0, 240, 255, 0.25); border-radius: 1.25rem; padding: 1.5rem; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5); }
.card-subtitle { font-size: 0.75rem; text-transform: uppercase; color: var(--muted); letter-spacing: 0.05em; }
.balance-card h2 { font-size: 2.3rem; font-weight: 800; color: var(--cyan); margin: 0.5rem 0 1rem; }
.metrics-grid { display: flex; gap: 1rem; }
.metric { font-size: 0.85rem; color: var(--muted); }
.badge.income { color: var(--emerald); font-weight: 700; }
.badge.expense { color: var(--rose); font-weight: 700; }
.form-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: 1.25rem; padding: 1.25rem; display: flex; flex-direction: column; gap: 0.75rem; }
.form-card h3 { font-size: 0.95rem; color: #fff; }
.form-card input, .form-card select { background: #070b14; border: 1px solid var(--border); border-radius: 0.75rem; padding: 0.75rem 0.65rem; color: var(--text); font-size: 0.82rem; outline: none; width: 100%; box-sizing: border-box; }
.split-inputs { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; width: 100%; }
.primary-btn { background: linear-gradient(135deg, var(--cyan), #0284c7); color: #040811; font-weight: 700; border: none; border-radius: 0.75rem; padding: 0.85rem; font-size: 0.95rem; cursor: pointer; transition: transform 0.1s ease; }
.primary-btn:active { transform: scale(0.98); }
.activity-section h3 { font-size: 0.95rem; color: var(--muted); margin-bottom: 0.75rem; }
.tx-list { list-style: none; display: flex; flex-direction: column; gap: 0.5rem; }
.tx-item { background: var(--bg-card); border: 1px solid var(--border); border-radius: 0.75rem; padding: 0.85rem 1rem; display: flex; justify-content: space-between; align-items: center; }
.tx-title { font-weight: 600; font-size: 0.9rem; }
.tx-meta { font-size: 0.75rem; color: var(--muted); }
.tx-amount { font-weight: 700; color: var(--rose); }
.bottom-bar { display: flex; justify-content: space-around; background: rgba(15, 23, 42, 0.95); backdrop-filter: blur(12px); border-top: 1px solid var(--border); padding: 0.85rem; position: sticky; bottom: 0; }
.bar-btn { background: none; border: none; color: var(--muted); font-size: 0.85rem; font-weight: 600; cursor: pointer; }
.bar-btn.active { color: var(--cyan); }`,
      "app.js": `function safeGetStorage(key, fallback) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    }
  } catch (e) {}
  return fallback;
}
function safeSetStorage(key, val) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(val));
    }
  } catch (e) {}
}

let items = safeGetStorage('steve_expenses', [
  { desc: "Cloudflare Edge Deployment", amount: 20.00, category: "💻 Tech", date: new Date().toISOString() },
  { desc: "Domain Registration (.dev)", amount: 14.50, category: "💻 Tech", date: new Date().toISOString() },
  { desc: "Espresso & Team Lunch", amount: 35.00, category: "🍔 Food", date: new Date().toISOString() }
]);

const form = document.getElementById('expenseForm');
const txList = document.getElementById('txList');
const totalBalance = document.getElementById('totalBalance');

function render() {
  txList.innerHTML = '';
  let sum = 0;
  items.forEach((item, index) => {
    sum += Number(item.amount);
    const li = document.createElement('li');
    li.className = 'tx-item';
    li.innerHTML = \`
      <div>
        <div class="tx-title">\${item.desc}</div>
        <div class="tx-meta">\${item.category} • \${new Date(item.date).toLocaleDateString()}</div>
      </div>
      <div class="tx-amount">-$\${Number(item.amount).toFixed(2)}</div>
    \`;
    txList.appendChild(li);
  });

  const net = 3400 - sum;
  totalBalance.textContent = \`$\${net.toFixed(2)}\`;
  safeSetStorage('steve_expenses', items);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const desc = document.getElementById('desc').value.trim();
  const amount = parseFloat(document.getElementById('amount').value);
  const category = document.getElementById('category').value;
  if (!desc || isNaN(amount)) return;

  items.unshift({ desc, amount, category, date: new Date().toISOString() });
  form.reset();
  render();
});

render();`,
      "manifest.json": `{
  "name": "Steve Mobile Expense Tracker",
  "short_name": "Expenses",
  "start_url": "./index.html",
  "display": "standalone",
  "background_color": "#070b14",
  "theme_color": "#00f0ff",
  "icons": [
    {
      "src": "icon-192.png",
      "sizes": "192x192",
      "type": "image/png"
    }
  ]
}`,
      "sw.js": `const CACHE_NAME = 'steve-pwa-v1';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('fetch', e => e.respondWith(fetch(e.request).catch(() => caches.match(e.request))));`,
      "package.json": `{
  "name": "steve-mobile-expense-tracker",
  "version": "1.0.0",
  "description": "Progressive Web App - No Android Studio Required",
  "scripts": {
    "start": "npx serve ."
  }
}`
    }
  },
  portfolio_website: {
    name: "Modern Polymath Portfolio",
    type: "Web Application (Vite / HTML5)",
    description: "Cyberpunk high-contrast developer portfolio with animated neon accents.",
    files: {
      "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Steve Polymath Portfolio</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <nav class="nav">
    <div class="brand">⚡ STEVE ARCHITECT</div>
    <div class="links">
      <a href="#about">About</a>
      <a href="#projects">Projects</a>
      <a href="#security">Security</a>
    </div>
  </nav>

  <header class="hero">
    <div class="status-pill">● System Online • Autonomous Agent Platform</div>
    <h1>Full-Stack & Security Engineering</h1>
    <p>Zero-downtime edge architecture, automated bug-bounty assessment, and multi-modal AI telepresence.</p>
    <div class="actions">
      <button class="btn glow" onclick="alert('Viewing Featured Projects')">Explore Projects</button>
      <button class="btn outline" onclick="alert('Connecting via WebCrypto')">Contact Terminal</button>
    </div>
  </header>

  <section id="projects" class="container">
    <h2>Active Architectures</h2>
    <div class="cards-grid">
      <div class="project-card">
        <h3>Cloudflare Edge Engine</h3>
        <p>Hono + WebCrypto authenticated gateway handling streaming SSE tokens with 12ms latency.</p>
        <div class="tags"><span>Workers</span><span>D1</span><span>KV</span></div>
      </div>
      <div class="project-card">
        <h3>Bug-Bounty Recon Suite</h3>
        <p>Automated CSP, HSTS, and CORS inspector with OWASP Top 10 vulnerability remediation.</p>
        <div class="tags"><span>Security</span><span>Zero-Trust</span></div>
      </div>
    </div>
  </section>
</body>
</html>`,
      "style.css": `* { margin:0; padding:0; box-sizing:border-box; font-family:-apple-system, sans-serif; }
body { background:#030712; color:#f8fafc; line-height:1.6; }
.nav { display:flex; justify-content:space-between; padding:1.25rem 2rem; border-bottom:1px solid rgba(0,240,255,0.15); background:rgba(3,7,18,0.85); backdrop-filter:blur(10px); position:sticky; top:0; }
.brand { font-weight:800; color:#00f0ff; letter-spacing:0.05em; }
.links a { color:#94a3b8; text-decoration:none; margin-left:1.5rem; transition:color 0.2s; }
.links a:hover { color:#00f0ff; }
.hero { text-align:center; padding:6rem 2rem 4rem; max-width:800px; margin:0 auto; }
.status-pill { display:inline-block; font-size:0.75rem; font-weight:700; color:#10b981; background:rgba(16,185,129,0.1); border:1px solid #10b981; padding:0.3rem 0.8rem; border-radius:9999px; margin-bottom:1.5rem; }
.hero h1 { font-size:3rem; font-weight:800; margin-bottom:1rem; letter-spacing:-0.03em; }
.hero p { color:#94a3b8; font-size:1.15rem; margin-bottom:2rem; }
.actions { display:flex; gap:1rem; justify-content:center; }
.btn { padding:0.85rem 1.75rem; border-radius:0.75rem; font-weight:700; cursor:pointer; border:none; }
.btn.glow { background:#00f0ff; color:#020617; box-shadow:0 0 25px rgba(0,240,255,0.4); }
.btn.outline { background:transparent; border:1px solid rgba(255,255,255,0.2); color:#fff; }
.container { max-width:1000px; margin:0 auto; padding:3rem 2rem; }
.container h2 { font-size:1.8rem; color:#00f0ff; margin-bottom:2rem; text-align:center; }
.cards-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:1.5rem; }
.project-card { background:#0b1324; border:1px solid rgba(0,240,255,0.15); border-radius:1rem; padding:1.75rem; transition:transform 0.2s; }
.project-card:hover { transform:translateY(-4px); }
.project-card h3 { font-size:1.25rem; margin-bottom:0.75rem; }
.project-card p { color:#94a3b8; font-size:0.95rem; margin-bottom:1.25rem; }
.tags span { display:inline-block; background:rgba(0,240,255,0.1); color:#00f0ff; font-size:0.75rem; padding:0.25rem 0.6rem; border-radius:0.3rem; margin-right:0.5rem; font-weight:600; }`,
      "package.json": `{\n  "name": "steve-portfolio",\n  "version": "1.0.0",\n  "scripts": { "start": "npx serve ." }\n}`
    }
  }
};

export const ProjectBuilderTab: React.FC = () => {
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<string>("pwa_expense_tracker");
  const [projectName, setProjectName] = useState<string>("mobile-expense-tracker");
  const [files, setFiles] = useState<Record<string, string>>(
    STARTER_TEMPLATES["pwa_expense_tracker"].files
  );
  const [activeFile, setActiveFile] = useState<string>("index.html");
  const [editorContent, setEditorContent] = useState<string>(
    STARTER_TEMPLATES["pwa_expense_tracker"].files["index.html"] || ""
  );

  // Viewport mode: android vs iphone vs tablet vs desktop
  const [viewportMode, setViewportMode] = useState<DevicePreviewMode>("android");
  const [targetAndroidApi, setTargetAndroidApi] = useState<number>(36);

  // Mobile layout switcher: files vs code vs preview (<1024px)
  const [mobileTab, setMobileTab] = useState<"files" | "code" | "preview">("preview");

  // Local Engine Terminal execution states
  const [shellMode, setShellMode] = useState<"powershell" | "wsl">("powershell");
  const [shellCommand, setShellCommand] = useState<string>("npm run start");
  const [isExecutingShell, setIsExecutingShell] = useState<boolean>(false);
  const [shellOutput, setShellOutput] = useState<{ stdout?: string; stderr?: string; exitCode?: number } | null>(null);
  const [isWritingToDisk, setIsWritingToDisk] = useState<boolean>(false);
  const [writeDiskResult, setWriteDiskResult] = useState<string | null>(null);
  const [copiedFile, setCopiedFile] = useState<boolean>(false);
  const [customPrompt, setCustomPrompt] = useState<string>("");
  const [appFramework, setAppFramework] = useState<string>("pwa");
  const [autoSaveAsTool, setAutoSaveAsTool] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationStatus, setGenerationStatus] = useState<string | null>(null);

  // Cloudflare D1, Google Drive, Share QR & OTA Release states
  const [savedProjects, setSavedProjects] = useState<SavedProjectItem[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string>("");
  const [isSavingProject, setIsSavingProject] = useState<boolean>(false);
  const [isUploadingToDrive, setIsUploadingToDrive] = useState<boolean>(false);
  const [isDeletingProject, setIsDeletingProject] = useState<boolean>(false);
  const [isRenamingFolder, setIsRenamingFolder] = useState<boolean>(false);
  const [renameDraft, setRenameDraft] = useState<string>("");
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<{ text: string; url?: string } | null>(null);
  const [showDeploymentPanel, setShowDeploymentPanel] = useState<boolean>(false);
  const [deployModalTab, setDeployModalTab] = useState<"github" | "cloudflare" | "firebase">("github");
  const [showTerminalDrawer, setShowTerminalDrawer] = useState<boolean>(false);
  const [showActionsMenu, setShowActionsMenu] = useState<boolean>(false);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [publishBump, setPublishBump] = useState<"patch" | "minor">("minor");
  const [publishChangelog, setPublishChangelog] = useState<string>("");
  const [publishingRelease, setPublishingRelease] = useState<boolean>(false);
  const [publishedRelease, setPublishedRelease] = useState<PublishReleaseResponse | null>(null);
  const [packagingApk, setPackagingApk] = useState<boolean>(false);
  const [packageApkResult, setPackageApkResult] = useState<PackageApkResponse | null>(null);
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [builderAttachments, setBuilderAttachments] = useState<AttachmentItem[]>([]);
  const [isDraggingBuilder, setIsDraggingBuilder] = useState<boolean>(false);
  const [brainMode, setBrainMode] = useState<"dual" | "brain1_only" | "brain2_only" | "offline">("offline");
  const builderAbortRef = React.useRef<AbortController | null>(null);

  // Track live Brain 1 / Brain 2 topology dynamically for CTA label
  useEffect(() => {
    const syncBrains = async () => {
      try {
        const st = await api.getLiveBrainStatus(true);
        const b1 = Boolean(st?.primaryBrain?.online);
        const b2 = Boolean(st?.secondaryBrain?.online);
        setBrainMode(b1 && b2 ? "dual" : b1 ? "brain1_only" : b2 ? "brain2_only" : "offline");
      } catch {}
    };
    syncBrains();
    const t = setInterval(syncBrains, 12000);
    window.addEventListener("steve:brain-endpoints-updated", syncBrains);
    return () => {
      clearInterval(t);
      window.removeEventListener("steve:brain-endpoints-updated", syncBrains);
    };
  }, []);

  // Listen for quick-option deploy/Drive triggers from Chat
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("steve:builder-project-changed", {
        detail: { projectId: currentProjectId, projectName },
      })
    );
  }, [currentProjectId, projectName]);

  // Listen for quick-option deploy/Drive triggers from Chat
  useEffect(() => {
    const handleOpenDeploy = (e: Event) => {
      const custom = e as CustomEvent<{ mode?: "github" | "cloudflare" | "firebase" }>;
      if (custom.detail?.mode) setDeployModalTab(custom.detail.mode);
      setShowDeploymentPanel(true);
    };
    window.addEventListener("steve:open-deploy-modal", handleOpenDeploy);
    return () => window.removeEventListener("steve:open-deploy-modal", handleOpenDeploy);
  }, []);

  // Auto-restore previous project from Cloudflare D1 or ?project=<id> URL parameter on mount
  useEffect(() => {
    const loadSaved = async () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const queryPid = urlParams.get("project");

        const res = await api.getSavedProjects();
        if (res.projects && res.projects.length > 0) {
          setSavedProjects(res.projects);
          const storedId = localStorage.getItem("steve_active_project_id");
          const targetId = queryPid || storedId;
          const target = (targetId && res.projects.find((p) => p.id === targetId)) || res.projects[0];
          if (target && target.files && Object.keys(target.files).length > 0) {
            setCurrentProjectId(target.id);
            setProjectName(target.name);
            setFiles(target.files);
            const firstFile = target.files["index.html"] ? "index.html" : Object.keys(target.files)[0];
            setActiveFile(firstFile);
            setEditorContent(target.files[firstFile] || "");
            if (target.framework) setAppFramework(target.framework);
            if (queryPid) {
              setGenerationStatus(`Loaded project "${target.name}" via live URL link.`);
              setTimeout(() => setGenerationStatus(null), 4000);
            }
          }
        }
      } catch {}
    };
    loadSaved();
  }, []);

  // Listen for deep-link project loads
  useEffect(() => {
    const handleLoadById = async (e: Event) => {
      const custom = e as CustomEvent<{ projectId: string }>;
      const pid = custom.detail?.projectId;
      if (!pid) return;
      try {
        const res = await api.getSavedProject(pid);
        if (res.project && res.project.files) {
          setCurrentProjectId(res.project.id);
          setProjectName(res.project.name);
          setFiles(res.project.files);
          const first = res.project.files["index.html"] ? "index.html" : Object.keys(res.project.files)[0];
          setActiveFile(first);
          setEditorContent(res.project.files[first] || "");
          if (res.project.framework) setAppFramework(res.project.framework);
          setGenerationStatus(`Deep-linked project "${res.project.name}" loaded successfully.`);
          setTimeout(() => setGenerationStatus(null), 4000);
        }
      } catch {}
    };

    window.addEventListener("steve:load-project-by-id", handleLoadById);
    return () => window.removeEventListener("steve:load-project-by-id", handleLoadById);
  }, []);

  // Listen for real-time app builder project dispatch from Chat / Voice Tool Execution
  useEffect(() => {
    const handleLoadProjectEvent = (e: Event) => {
      const custom = e as CustomEvent<{ files: Record<string, string>; name?: string; projectId?: string; framework?: string }>;
      if (!custom.detail || !custom.detail.files) return;
      const { files: newFiles, name: newName, projectId: newPid, framework: newFw } = custom.detail;
      setFiles(newFiles);
      const firstFile = newFiles["index.html"] ? "index.html" : Object.keys(newFiles)[0];
      if (firstFile) {
        setActiveFile(firstFile);
        setEditorContent(newFiles[firstFile] || "");
      }
      if (newName) setProjectName(newName);
      if (newPid) {
        setCurrentProjectId(newPid);
        localStorage.setItem("steve_active_project_id", newPid);
        setSavedProjects((prev) => {
          const item: SavedProjectItem = {
            id: newPid,
            name: newName || "Generated App",
            slug: newName || "generated-app",
            framework: newFw || "pwa",
            files: newFiles,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          const filtered = prev.filter((p) => p.id !== newPid);
          return [item, ...filtered];
        });
      }
      if (newFw) setAppFramework(newFw);
      api.getSavedProjects().then((pRes) => {
        if (pRes.projects) setSavedProjects(pRes.projects);
      }).catch(() => {});
      setGenerationStatus(`Project "${newName || 'Generated App'}" loaded live into Builder canvas.`);
      setTimeout(() => setGenerationStatus(null), 5000);
    };

    window.addEventListener("steve:load-app-builder-project", handleLoadProjectEvent);
    return () => window.removeEventListener("steve:load-app-builder-project", handleLoadProjectEvent);
  }, []);

  const handleSelectSavedProject = (projId: string) => {
    const proj = savedProjects.find((p) => p.id === projId);
    if (!proj || !proj.files) return;
    const projFiles = proj.files;
    setCurrentProjectId(proj.id);
    localStorage.setItem("steve_active_project_id", proj.id);
    setProjectName(proj.name);
    setFiles(projFiles);
    const firstFile = projFiles["index.html"] ? "index.html" : Object.keys(projFiles)[0];
    if (firstFile) {
      setActiveFile(firstFile);
      setEditorContent(projFiles[firstFile] || "");
    }
    if (proj.framework) setAppFramework(proj.framework);
  };

  const ensurePersistedProjectId = async (): Promise<string> => {
    if (currentProjectId && currentProjectId !== "active-builder") return currentProjectId;
    const pid = `proj_${projectName.replace(/[^a-z0-9_-]+/gi, "-")}_${Date.now().toString(36)}`;
    const res = await api.saveProject({
      id: pid,
      name: projectName,
      files,
      framework: appFramework,
    });
    const finalId = res.project?.id || pid;
    setCurrentProjectId(finalId);
    localStorage.setItem("steve_active_project_id", finalId);
    return finalId;
  };

  const handleOpenShareAndOta = async () => {
    setShareModalOpen(true);
    setPackageApkResult(null);
    try {
      const pid = await ensurePersistedProjectId();
      const manifest = await api.getAppManifest(pid).catch(() => null);
      if (manifest) {
        setPublishedRelease({
          success: true,
          release: {
            id: `rel_${manifest.projectId}`,
            projectId: manifest.projectId,
            name: manifest.name,
            version: manifest.version,
            changelog: manifest.changelog,
            targetOs: manifest.targetOs,
            minAndroidApi: manifest.minAndroidApi,
            maxAndroidApi: manifest.maxAndroidApi,
            filesHash: manifest.filesHash,
            createdAt: manifest.updatedAt,
          },
          installUrl: manifest.installUrl,
          manifestUrl: `/api/apps/${encodeURIComponent(pid)}/manifest.json`,
          downloadUrl: manifest.bundleUrl,
        });
      }
    } catch {}
  };

  const handlePublishOtaRelease = async () => {
    setPublishingRelease(true);
    try {
      const pid = await ensurePersistedProjectId();
      const res = await api.publishAppRelease(pid, {
        name: projectName,
        files,
        bump: publishBump,
        changelog: publishChangelog.trim() || undefined,
        targetOs: appFramework === "ios" ? "ios" : appFramework === "desktop" ? "desktop" : "android",
        minAndroidApi: 31,
        maxAndroidApi: targetAndroidApi,
      });
      setPublishedRelease(res);
      setPublishChangelog("");
      setSaveSuccessMsg({
        text: `Published ${res.release.name} v${res.release.version} (OTA live at ${res.installUrl})`,
      });
      setTimeout(() => setSaveSuccessMsg(null), 5000);
      api.getSavedProjects().then((p) => p.projects && setSavedProjects(p.projects)).catch(() => {});
    } catch (err: unknown) {
      alert(`Failed publishing OTA release: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPublishingRelease(false);
    }
  };

  const handleCompileApkBundle = async (installToPhone = false) => {
    setPackagingApk(true);
    setPackageApkResult(null);
    try {
      const pid = await ensurePersistedProjectId();
      const res = await api.packageAndroidApk({
        projectId: pid,
        projectName,
        files,
        minSdk: 31,
        targetSdk: targetAndroidApi,
        installOnDevice: installToPhone,
      });
      setPackageApkResult(res);
    } catch (err: unknown) {
      setPackageApkResult({
        success: false,
        error: err instanceof Error ? err.message : "Failed packaging Android bundle",
      });
    } finally {
      setPackagingApk(false);
    }
  };

  const handleSaveToD1 = async () => {
    setIsSavingProject(true);
    setSaveSuccessMsg(null);
    try {
      const res = await api.saveProject({
        id: currentProjectId || `proj_${projectName}_${Date.now()}`,
        name: projectName,
        files,
        framework: appFramework,
      });
      if (res.success && res.project) {
        setCurrentProjectId(res.project.id);
        localStorage.setItem("steve_active_project_id", res.project.id);
        setSaveSuccessMsg({ text: `Folder "${projectName}" saved to Cloudflare D1.` });
        setTimeout(() => setSaveSuccessMsg(null), 4000);
        const updated = await api.getSavedProjects();
        if (updated.projects) setSavedProjects(updated.projects);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Failed to save project to D1: ${msg}`);
    } finally {
      setIsSavingProject(false);
    }
  };

  // Upload entire project folder to Google Drive AND automatically delete from D1 upon HTTP 200 confirmation
  const handleSaveToGoogleDriveAndPurge = async () => {
    if (!Object.keys(files).length) return;
    setIsUploadingToDrive(true);
    setSaveSuccessMsg(null);
    try {
      const pid = currentProjectId || `proj_${projectName}_${Date.now()}`;
      const res = await api.saveProjectToDrive(pid, {
        name: projectName,
        framework: appFramework,
        files,
      });
      if (res.success) {
        if (res.purgedFromD1) {
          setSavedProjects((prev) => prev.filter((p) => p.id !== pid));
          if (currentProjectId === pid) {
            setCurrentProjectId("");
            localStorage.removeItem("steve_active_project_id");
          }
        }
        setSaveSuccessMsg({
          text: res.purgedFromD1
            ? `Saved "${projectName}" to Google Drive & automatically deleted from Cloudflare D1!`
            : `Saved "${projectName}" to Google Drive!`,
          url: res.driveViewUrl,
        });
      } else {
        const shouldOpenDrive = window.confirm(
          `Google Drive upload failed (your project remains safely stored in D1):\n${res.error || "Drive credentials or Apps Script need setup."}\n\nOpen Vault & Google Drive OAuth Settings now?`
        );
        if (shouldOpenDrive) {
          window.dispatchEvent(new CustomEvent("steve:open-drive-vault"));
        }
      }
    } catch (err: any) {
      alert(`Google Drive upload error (project kept safely in D1): ${err?.message || String(err)}`);
    } finally {
      setIsUploadingToDrive(false);
    }
  };

  const saveToDriveRef = React.useRef(handleSaveToGoogleDriveAndPurge);
  useEffect(() => {
    saveToDriveRef.current = handleSaveToGoogleDriveAndPurge;
  });

  useEffect(() => {
    const onDriveTrigger = () => {
      saveToDriveRef.current();
    };
    window.addEventListener("steve:trigger-save-to-drive", onDriveTrigger);
    return () => window.removeEventListener("steve:trigger-save-to-drive", onDriveTrigger);
  }, []);

  // Inline Rename Project Folder (updates Cloudflare D1 immediately)
  const handleConfirmRenameFolder = async () => {
    const clean = renameDraft.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    setIsRenamingFolder(false);
    if (!clean || clean === projectName) return;
    setProjectName(clean);
    if (currentProjectId) {
      try {
        await api.renameProject(currentProjectId, clean);
        const updated = await api.getSavedProjects();
        if (updated.projects) setSavedProjects(updated.projects);
        setSaveSuccessMsg({ text: `Renamed folder to "${clean}" in D1.` });
        setTimeout(() => setSaveSuccessMsg(null), 3000);
      } catch {}
    }
  };

  // Delete entire project (immediately purges Cloudflare D1)
  const handleDeleteProjectFromD1 = async () => {
    if (!confirm(`Delete project "${projectName}" and purge its code & metadata from Cloudflare D1 immediately?`)) {
      return;
    }
    setIsDeletingProject(true);
    try {
      const pidToDelete = currentProjectId;
      if (pidToDelete) {
        await api.deleteProject(pidToDelete);
      }
      const nextList = savedProjects.filter((p) => p.id !== pidToDelete);
      setSavedProjects(nextList);
      localStorage.removeItem("steve_active_project_id");

      if (nextList.length > 0 && nextList[0].files) {
        const nextProj = nextList[0];
        setCurrentProjectId(nextProj.id);
        setProjectName(nextProj.name);
        setFiles(nextProj.files || {});
        const firstF = Object.keys(nextProj.files || {})[0] || "index.html";
        setActiveFile(firstF);
        setEditorContent((nextProj.files && nextProj.files[firstF]) || "");
      } else {
        setCurrentProjectId("");
        const fallbackTmpl = STARTER_TEMPLATES["pwa_expense_tracker"];
        setProjectName("mobile-expense-tracker");
        setFiles(fallbackTmpl.files);
        setActiveFile("index.html");
        setEditorContent(fallbackTmpl.files["index.html"]);
      }

      setSaveSuccessMsg({ text: `Purged "${projectName}" cleanly from Cloudflare D1.` });
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (err: any) {
      alert(`Failed to delete project: ${err?.message || String(err)}`);
    } finally {
      setIsDeletingProject(false);
    }
  };

  const handleStopGeneration = () => {
    builderAbortRef.current?.abort("Cancelled by user");
    builderAbortRef.current = null;
    setIsGenerating(false);
    setGenerationStatus("Generation cancelled.");
  };

  const handleGenerateCustomApp = async () => {
    const trimmed = customPrompt.trim();
    if (!trimmed && builderAttachments.length === 0) return;

    const currentAtts = [...builderAttachments];
    const imageUrls: string[] = [];
    for (const a of currentAtts) {
      if (a.dataUrl) imageUrls.push(a.dataUrl);
      if (a.frames) imageUrls.push(...a.frames);
    }

    const ctrl = new AbortController();
    builderAbortRef.current = ctrl;

    setIsGenerating(true);
    setGenerationStatus(`Connecting to active brain(s) & creating project folder...`);

    let streamedRaw = "";

    try {
      const res = await api.generateAppStream(trimmed || "Build app based on attached files/screenshots", appFramework, {
        sessionId: localStorage.getItem("steve_active_session_id") || undefined,
        targetAndroidApi,
        saveAsTool: autoSaveAsTool || appFramework === "cybersecurity" || appFramework === "desktop",
        attachments: currentAtts,
        images: imageUrls,
        signal: ctrl.signal,
        onEvent: (event) => {
          if (event.type === "step") {
            setGenerationStatus(event.message);
          } else if (event.type === "token") {
            streamedRaw += event.content;
            // Live stream output in editor while building
            setEditorContent(streamedRaw.slice(-12000));
          }
        },
      });

      if (res.success && res.files && Object.keys(res.files).length > 0) {
        setFiles(res.files);
        const firstFile = res.files["index.html"] ? "index.html" : Object.keys(res.files)[0];
        setActiveFile(firstFile);
        setEditorContent(res.files[firstFile] || "");
        const pName = res.projectName || "steve-app";
        setProjectName(pName);
        if (res.projectId) {
          setCurrentProjectId(res.projectId);
          localStorage.setItem("steve_active_project_id", res.projectId);
        }
        setBuilderAttachments([]);
        setGenerationStatus(`Built "${pName}" (${Object.keys(res.files).length} files) via ${res.routing || "Active Brain"} (${res.latencyMs || 0}ms). Saved in D1.`);
        setTimeout(() => setGenerationStatus(null), 6000);

        api.getSavedProjects().then((pRes) => {
          if (pRes.projects) setSavedProjects(pRes.projects);
        }).catch(() => {});
      } else {
        setGenerationStatus(res.error || "Generation complete");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setGenerationStatus(msg.includes("aborted") ? "Generation cancelled." : `Generation failed: ${msg}`);
    } finally {
      setIsGenerating(false);
      builderAbortRef.current = null;
    }
  };

  // Sync editor content with active file without cascading synchronous effect renders
  useEffect(() => {
    const syncTimer = setTimeout(() => {
      setEditorContent(files[activeFile] || "");
    }, 0);
    return () => clearTimeout(syncTimer);
  }, [activeFile, files]);

  // Update file content in state
  const handleEditorChange = (newVal: string) => {
    setEditorContent(newVal);
    setFiles((prev) => ({
      ...prev,
      [activeFile]: newVal,
    }));
  };

  // Switch template
  const handleSelectTemplate = (key: string) => {
    setSelectedTemplateKey(key);
    const tmpl = STARTER_TEMPLATES[key];
    if (tmpl) {
      setFiles(tmpl.files);
      const firstKey = Object.keys(tmpl.files)[0] || "index.html";
      setActiveFile(firstKey);
      setEditorContent(tmpl.files[firstKey]);
      setProjectName(key.replace(/_/g, "-"));
    }
  };

  // Add new file (and sync to D1 if persisted)
  const handleAddFile = () => {
    const name = prompt("Enter new filename (e.g. utils.js, components/Header.jsx):");
    if (!name) return;
    const cleanName = name.trim().replace(/^\/+/, "");
    if (!cleanName) return;
    if (files[cleanName] !== undefined) {
      alert("A file with this name already exists.");
      return;
    }
    const nextFiles = { ...files, [cleanName]: "// " + cleanName + "\n" };
    setFiles(nextFiles);
    setActiveFile(cleanName);
    if (currentProjectId && currentProjectId !== "active-builder") {
      api.updateProjectFiles(currentProjectId, nextFiles).catch(() => {});
    }
  };

  // Delete current file (and sync deletion to D1 if project is persisted)
  const handleDeleteFile = async (fileName: string) => {
    if (Object.keys(files).length <= 1) {
      alert("Cannot delete the only file in the project.");
      return;
    }
    if (!confirm(`Are you sure you want to delete ${fileName}?`)) return;

    const next = { ...files };
    delete next[fileName];
    setFiles(next);
    const remaining = Object.keys(next);
    if (activeFile === fileName && remaining.length > 0) {
      setActiveFile(remaining[0]);
    }
    if (currentProjectId && currentProjectId !== "active-builder") {
      try {
        await api.updateProjectFiles(currentProjectId, next);
      } catch (err) {
        console.warn("D1 file delete sync warning:", err);
      }
    }
  };

  // Generate live preview HTML bundle with IIFE isolation & early localStorage shim
  const livePreviewHtml = useMemo(() => {
    const html = files["index.html"] || "<h1>No index.html found</h1>";
    const nonPreviewScripts = new Set(["sw.js", "worker.js", "server.js", "vite.config.js", "tailwind.config.js", "auditor.py"]);

    const cssEntries = Object.entries(files)
      .filter(([name]) => name.toLowerCase().endsWith(".css"))
      .sort(([a], [b]) => (a === "style.css" ? -1 : b === "style.css" ? 1 : a.localeCompare(b)));

    const jsEntries = Object.entries(files)
      .filter(([name]) => {
        const lower = name.toLowerCase();
        return /\.(?:js|mjs)$/i.test(lower) && !nonPreviewScripts.has(lower.split("/").pop() || lower);
      })
      .sort(([a], [b]) => (a === "app.js" ? 1 : b === "app.js" ? -1 : a.localeCompare(b)));

    // In-memory localStorage fallback shim to prevent SecurityError in sandboxed previews
    const storageShim = `<script>
(function() {
  var _mem = {};
  var mockStorage = {
    getItem: function(k) { return Object.prototype.hasOwnProperty.call(_mem, k) ? _mem[k] : null; },
    setItem: function(k, v) { _mem[k] = String(v); },
    removeItem: function(k) { delete _mem[k]; },
    clear: function() { _mem = {}; },
    key: function(i) { return Object.keys(_mem)[i] || null; },
    get length() { return Object.keys(_mem).length; }
  };
  var works = false;
  try {
    if (typeof window !== 'undefined' && 'localStorage' in window) {
      var t = '__test_ls__';
      window.localStorage.setItem(t, '1');
      window.localStorage.removeItem(t);
      works = true;
    }
  } catch(e) {
    works = false;
  }
  if (!works) {
    try {
      Object.defineProperty(window, 'localStorage', {
        value: mockStorage,
        configurable: true,
        enumerable: true,
        writable: true
      });
    } catch(err) {
      try {
        Object.defineProperty(Object.getPrototypeOf(window), 'localStorage', {
          get: function() { return mockStorage; },
          configurable: true,
          enumerable: true
        });
      } catch(err2) {
        try { window.localStorage = mockStorage; } catch(err3) {}
      }
    }
  }
})();
<\\/script>`.replace("<\\/script>", "</script>");

    const escapeInlineScript = (code: string) => code.replace(/<\/script/gi, "<\\/script");
    const wrapScriptBlock = (code: string) => {
      const safe = escapeInlineScript(code);
      if (/^\s*(?:import|export)\s+/m.test(code)) {
        return `<script type="module">\n${safe}\n</script>`;
      }
      return `<script>\n(function(){\n'use strict';\n${safe}\n})();\n</script>`;
    };

    const injectedCss = new Set<string>();
    const injectedJs = new Set<string>();
    let bundled = html;

    // Strip external relative stylesheet tags and inline matching project CSS
    bundled = bundled.replace(
      /<link[^>]*href=["']\.?\/?([^"']+\.css)["'][^>]*>/gi,
      (fullMatch, hrefPath) => {
        const cleanHref = String(hrefPath || "").replace(/^\.\//, "");
        const matched = cssEntries.find(([n]) => n === cleanHref || n.endsWith("/" + cleanHref));
        if (!matched) return fullMatch;
        if (injectedCss.has(matched[0])) return "";
        injectedCss.add(matched[0]);
        return `<style>\n${matched[1]}\n</style>`;
      }
    );

    // Strip external relative script tags and inline matching project JS in isolated scopes
    bundled = bundled.replace(
      /<script[^>]*src=["']\.?\/?([^"']+\.(?:js|mjs))["'][^>]*><\/script>/gi,
      (fullMatch, srcPath) => {
        const cleanSrc = String(srcPath || "").replace(/^\.\//, "");
        const matched = jsEntries.find(([n]) => n === cleanSrc || n.endsWith("/" + cleanSrc));
        if (!matched) return fullMatch;
        if (injectedJs.has(matched[0])) return "";
        injectedJs.add(matched[0]);
        return wrapScriptBlock(matched[1]);
      }
    );

    const remainingCss = cssEntries
      .filter(([name]) => !injectedCss.has(name) && name !== "style.css" ? true : !injectedCss.has(name))
      .map(([, code]) => `<style>\n${code}\n</style>`)
      .join("\n");

    const remainingJs = jsEntries
      .filter(([name]) => !injectedJs.has(name))
      .map(([, code]) => wrapScriptBlock(code))
      .join("\n");

    // Inject storageShim at top of <head> BEFORE any inline script executes
    if (/<head[^>]*>/i.test(bundled)) {
      bundled = bundled.replace(/<head[^>]*>/i, (m) => `${m}\n${storageShim}`);
    } else {
      bundled = `${storageShim}\n${bundled}`;
    }

    if (remainingCss) {
      if (/<\/head>/i.test(bundled)) {
        bundled = bundled.replace(/<\/head>/i, () => `${remainingCss}\n</head>`);
      } else {
        bundled = `${remainingCss}\n${bundled}`;
      }
    }

    if (remainingJs) {
      if (/<\/body>/i.test(bundled)) {
        bundled = bundled.replace(/<\/body>/i, () => `${remainingJs}\n</body>`);
      } else {
        bundled = `${bundled}\n${remainingJs}`;
      }
    }

    return bundled;
  }, [files]);

  const previewKey = useMemo(() => {
    let hash = 0;
    for (let i = 0; i < livePreviewHtml.length; i++) {
      hash = (hash * 31 + livePreviewHtml.charCodeAt(i)) | 0;
    }
    return `${currentProjectId || "local"}-${livePreviewHtml.length}-${hash}`;
  }, [livePreviewHtml, currentProjectId]);

  // Download Project (.zip)
  const handleDownloadZip = () => {
    downloadZip(files, `${projectName}.zip`);
  };

  // Write Project to local disk via Cloudflare Worker proxy (never loopback from browser)
  const handleWriteToLocalDisk = async () => {
    setIsWritingToDisk(true);
    setWriteDiskResult(null);

    let success = false;
    let detailMsg = "";

    try {
      const data = await api.writeProjectToDisk(projectName, files);
      if (data && data.success) {
        detailMsg = `Successfully wrote ${data.written_count} files into ${data.project_path}`;
        success = true;
      } else if (data && (data as { error?: string }).error) {
        detailMsg = (data as { error?: string }).error || "";
      }
    } catch (err) {
      detailMsg = err instanceof Error ? err.message : "";
    }

    setIsWritingToDisk(false);
    if (success) {
      setWriteDiskResult(detailMsg);
    } else {
      setWriteDiskResult(
        detailMsg ||
          "Brain 2 laptop engine is offline. Projects are safely stored in Cloudflare D1 until Brain 2 reconnects."
      );
    }
  };

  // Run command in PowerShell or Linux/WSL via Cloudflare Worker proxy (never loopback from browser)
  const handleRunPowerShell = async () => {
    setIsExecutingShell(true);
    setShellOutput(null);

    let completed = false;

    try {
      const data =
        shellMode === "wsl"
          ? await api.execWsl({ command: shellCommand, projectName })
          : await api.execShellCommand(shellCommand, projectName);
      const exitVal = (data as any).exit_code ?? (data as any).exitCode ?? (data?.success === false ? 1 : 0);
      if (data && data.success !== false && !(data as { offline?: boolean }).offline) {
        setShellOutput({
          stdout: data.stdout,
          stderr: data.stderr,
          exitCode: exitVal,
        });
        completed = true;
      } else if (data && ((data as { stderr?: string; error?: string }).stderr || (data as { error?: string }).error)) {
        setShellOutput({
          stdout: (data as { stdout?: string }).stdout || "",
          stderr:
            (data as { stderr?: string }).stderr ||
            (data as { error?: string }).error ||
            "Brain 2 laptop engine is offline.",
          exitCode: exitVal || 1,
        });
        completed = true;
      }
    } catch {}

    setIsExecutingShell(false);
    if (!completed) {
      setShellOutput({
        stderr: "Brain 2 laptop bridge unreachable. Start wake_gemma_brain2.py on Windows laptop.",
        exitCode: 1,
      });
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(editorContent);
    setCopiedFile(true);
    setTimeout(() => setCopiedFile(false), 2000);
  };

  // Get file icon helper
  const getFileIcon = (filename: string) => {
    if (filename.endsWith(".html")) return <FileCode className="w-4 h-4 text-orange-400" />;
    if (filename.endsWith(".css")) return <FileCode className="w-4 h-4 text-cyan-400" />;
    if (filename.endsWith(".js") || filename.endsWith(".ts") || filename.endsWith(".jsx") || filename.endsWith(".tsx")) {
      return <FileCode className="w-4 h-4 text-yellow-400" />;
    }
    if (filename.endsWith(".json")) return <FileCode className="w-4 h-4 text-emerald-400" />;
    return <FileText className="w-4 h-4 text-slate-400" />;
  };

  return (
    <div className="flex-1 w-full flex flex-col bg-cyber-950 overflow-hidden">
      {/* Top Action & Template Bar */}
      {/* Single-Row Top Studio Command Bar */}
      <div className="glass-panel border-b border-cyber-border px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2.5 shrink-0 flex-wrap">
        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 shadow-glow-cyan shrink-0">
            <Laptop className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
              <h2 className="text-xs sm:text-sm font-bold text-white tracking-wide whitespace-nowrap">
                App &amp; Device Studio
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 whitespace-nowrap">
                OTA + Android 12–16
              </span>
            </div>
          </div>
        </div>

        {/* Clean Single-Row Studio Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {savedProjects.length > 0 ? (
            <select
              value={currentProjectId}
              onChange={(e) => handleSelectSavedProject(e.target.value)}
              className="bg-[#0b1320] border border-cyan-500/40 text-xs text-cyan-200 rounded-xl px-2.5 py-1.5 outline-none cursor-pointer max-w-[180px]"
              title="Saved Cloud Projects"
            >
              <option value="">📁 Projects ({savedProjects.length})</option>
              {savedProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({Object.keys(p.files || {}).length}f)
                </option>
              ))}
            </select>
          ) : null}

          <select
            value={selectedTemplateKey}
            onChange={(e) => handleSelectTemplate(e.target.value)}
            className="bg-[#0b1320] border border-[#1f314f] text-xs text-slate-200 rounded-xl px-2.5 py-1.5 outline-none cursor-pointer hover:border-cyan-500/50 max-w-[175px]"
            title="Starter Template"
          >
            <option value="pwa_expense_tracker">📱 Expense Tracker</option>
            <option value="portfolio_website">🌐 Portfolio Site</option>
          </select>

          <button
            type="button"
            onClick={handleOpenShareAndOta}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-110 text-slate-950 font-bold text-xs flex items-center space-x-1.5 transition-all shadow-glow-cyan cursor-pointer whitespace-nowrap"
            title="Publish OTA Release, QR Code Install Link & Compile Android APK"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share / OTA</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDeploymentPanel(!showDeploymentPanel)}
            className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
              showDeploymentPanel
                ? "bg-cyan-500 text-slate-950 border-cyan-400 shadow-glow-cyan"
                : "bg-[#0b1424] border-[#1e2e4a] text-cyan-300 hover:border-cyan-500/50"
            }`}
            title="Cloudflare Pages/Workers & GitHub Deployment"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Deploy</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTerminalDrawer(!showTerminalDrawer)}
            className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center space-x-1.5 transition-all cursor-pointer ${
              showTerminalDrawer
                ? "bg-emerald-500 text-slate-950 border-emerald-400 shadow-glow-emerald"
                : "bg-[#0b1424] border-[#1e2e4a] text-emerald-300 hover:border-emerald-500/50"
            }`}
            title="Open Terminal Runner"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Terminal</span>
          </button>

          {/* Actions Overflow Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowActionsMenu((prev) => !prev)}
              className="px-2.5 py-1.5 rounded-xl bg-[#0b1424] border border-white/15 hover:border-cyan-400/50 text-slate-200 text-xs font-semibold flex items-center space-x-1 cursor-pointer"
              title="Project Storage, Zip & Hardware Actions"
            >
              <MoreVertical className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Actions</span>
            </button>

            {showActionsMenu && (
              <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-[#0a1222]/95 border border-cyan-500/30 shadow-2xl p-1.5 z-40 font-mono text-xs space-y-1 backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => {
                    setShowActionsMenu(false);
                    void handleSaveToD1();
                  }}
                  disabled={isSavingProject}
                  className="w-full px-3 py-2 rounded-xl hover:bg-purple-500/20 text-purple-200 flex items-center space-x-2 cursor-pointer text-left"
                >
                  {isSavingProject ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save to Cloudflare D1</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowActionsMenu(false);
                    void handleSaveToGoogleDriveAndPurge();
                  }}
                  disabled={isUploadingToDrive}
                  className="w-full px-3 py-2 rounded-xl hover:bg-emerald-500/20 text-emerald-200 flex items-center space-x-2 cursor-pointer text-left"
                >
                  {isUploadingToDrive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
                  <span>Save to 5TB Drive &amp; Purge D1</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowActionsMenu(false);
                    handleDownloadZip();
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-cyan-500/20 text-cyan-200 flex items-center space-x-2 cursor-pointer text-left"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Project (.zip)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowActionsMenu(false);
                    void handleWriteToLocalDisk();
                  }}
                  disabled={isWritingToDisk}
                  className="w-full px-3 py-2 rounded-xl hover:bg-emerald-500/20 text-emerald-300 flex items-center space-x-2 cursor-pointer text-left"
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>{isWritingToDisk ? "Writing..." : "Write to Laptop Disk"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowActionsMenu(false);
                    window.dispatchEvent(
                      new CustomEvent("steve:builder-project-changed", {
                        detail: { projectId: currentProjectId, projectName },
                      })
                    );
                    window.dispatchEvent(new CustomEvent("steve:open-devices-drawer"));
                  }}
                  className="w-full px-3 py-2 rounded-xl hover:bg-cyan-500/20 text-cyan-300 flex items-center space-x-2 cursor-pointer text-left"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Install to Device (ADB/USB)</span>
                </button>
                <div className="border-t border-white/10 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setShowActionsMenu(false);
                    void handleDeleteProjectFromD1();
                  }}
                  disabled={isDeletingProject}
                  className="w-full px-3 py-2 rounded-xl hover:bg-rose-500/20 text-rose-300 flex items-center space-x-2 cursor-pointer text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Project from D1</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Save / Drive / Status Success Banner */}
      {saveSuccessMsg && (
        <div className="px-4 py-2 bg-emerald-950/80 border-b border-emerald-500/40 text-xs font-mono text-emerald-200 flex items-center justify-between animate-fade-in shrink-0">
          <span className="flex items-center space-x-2 flex-wrap gap-y-1">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{typeof saveSuccessMsg === "string" ? saveSuccessMsg : saveSuccessMsg.text}</span>
            {typeof saveSuccessMsg !== "string" && saveSuccessMsg.url && (
              <a
                href={saveSuccessMsg.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 hover:bg-emerald-500/30 transition-colors"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open in Drive</span>
              </a>
            )}
          </span>
          <button
            type="button"
            onClick={() => setSaveSuccessMsg(null)}
            className="text-slate-400 hover:text-white ml-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Expandable Deployment Card */}
      {showDeploymentPanel && (
        <div className="px-4 py-2 border-b border-cyber-border bg-[#050b16] shrink-0">
          <DeploymentActionCard
            projectId={currentProjectId || "active-builder"}
            projectName={projectName}
            files={files}
            initialTab={deployModalTab}
            onFilesUpdated={(updated) => setFiles(updated)}
            onDownloadZip={handleDownloadZip}
          />
        </div>
      )}

      {/* Expandable Terminal Drawer */}
      {showTerminalDrawer && (
        <div className="px-4 py-2 border-b border-cyber-border bg-[#050b16] shrink-0">
          <TerminalDrawer projectName={projectName} />
        </div>
      )}

      {/* Live Active-Brain App Generator Prompt Bar (Real-Time Streaming + Multimodal Attachments) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDraggingBuilder) setIsDraggingBuilder(true);
        }}
        onDragLeave={() => setIsDraggingBuilder(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setIsDraggingBuilder(false);
          const added = await extractDropAttachments(e.dataTransfer);
          if (added.length > 0) setBuilderAttachments((prev) => [...prev, ...added]);
        }}
        className={`border-b px-4 py-2.5 flex flex-col gap-2 shrink-0 transition-colors ${
          isDraggingBuilder ? "bg-cyan-950/25 border-cyan-400" : "bg-[#080e1b] border-cyber-border/80"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center space-x-1.5 text-xs font-mono text-purple-300 shrink-0">
            <Sparkles className="w-4 h-4 text-purple-400 animate-pulse" />
            <span className="font-bold">
              {brainMode === "dual"
                ? "Dual-Brain Architect:"
                : brainMode === "brain1_only"
                ? "Brain 1 Architect:"
                : brainMode === "brain2_only"
                ? "Brain 2 Architect:"
                : "Architect (Offline):"}
            </span>
          </div>
          <div className="flex-1 min-w-[260px] flex items-center gap-1.5 bg-[#050914] border border-[#1e2d44] focus-within:border-cyan-500/70 rounded-xl px-2.5 py-1 shadow-inner">
            <AttachmentButtons
              compact
              onAddAttachments={(items) => setBuilderAttachments((prev) => [...prev, ...items])}
            />
            <input
              type="text"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !isGenerating) handleGenerateCustomApp();
              }}
              onPaste={async (e) => {
                const pasted = await extractClipboardAttachments(e.clipboardData);
                if (pasted.length > 0) {
                  setBuilderAttachments((prev) => [...prev, ...pasted]);
                }
              }}
              placeholder="Describe any app/security suite or paste/drop screenshots, videos, or folders..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 outline-none font-mono py-0.5"
            />
          </div>
          <select
            value={appFramework}
            onChange={(e) => {
              const nextFw = e.target.value;
              setAppFramework(nextFw);
              if (nextFw === "cybersecurity" || nextFw === "desktop") {
                setAutoSaveAsTool(true);
              }
              if (nextFw === "ios") setViewportMode("iphone");
              else if (nextFw === "pwa") setViewportMode("android");
              else if (nextFw === "spa" || nextFw === "react" || nextFw === "desktop") setViewportMode("desktop");
            }}
            className="bg-[#0b1320] border border-[#1f314f] text-xs text-slate-200 rounded-xl px-2.5 py-1.5 outline-none cursor-pointer"
            title="Select Target Platform / Archetype"
          >
            <option value="pwa">📱 Android App / PWA</option>
            <option value="ios">🍎 iOS / Mobile Web</option>
            <option value="spa">🌐 Full-Stack Web / SaaS</option>
            <option value="desktop">💻 Desktop / CLI Tool</option>
            <option value="cybersecurity">🛡️ Security / AppSec Tool</option>
            <option value="react">⚛️ React / Modern UI</option>
          </select>

          <label
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-[#0b1320] border border-[#1f314f] text-[11px] font-mono text-slate-300 cursor-pointer hover:border-cyan-500/40"
            title="Auto-save generated tool into Built-In Skills & Tools library for future runs and upgrades"
          >
            <input
              type="checkbox"
              checked={autoSaveAsTool}
              onChange={(e) => setAutoSaveAsTool(e.target.checked)}
              className="accent-cyan-400 cursor-pointer"
            />
            <span>Auto-Save Tool</span>
          </label>

          {(appFramework === "pwa" || appFramework === "cybersecurity") && (
            <select
              value={targetAndroidApi}
              onChange={(e) => setTargetAndroidApi(Number(e.target.value))}
              className="bg-[#0b1320] border border-emerald-500/40 text-xs text-emerald-200 rounded-xl px-2.5 py-1.5 outline-none cursor-pointer"
              title="Target Android OS Version (API 31–36)"
            >
              <option value={36}>Android 16 (API 36)</option>
              <option value={35}>Android 15 (API 35)</option>
              <option value={34}>Android 14 (API 34)</option>
              <option value={33}>Android 13 (API 33)</option>
              <option value={32}>Android 12L (API 32)</option>
              <option value={31}>Android 12 (API 31)</option>
            </select>
          )}
          {isGenerating ? (
            <button
              type="button"
              onClick={handleStopGeneration}
              className="px-4 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
              title="Stop active generation stream"
            >
              <StopCircle className="w-3.5 h-3.5 animate-pulse" />
              <span>Halt Build</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGenerateCustomApp}
              disabled={!customPrompt.trim() && builderAttachments.length === 0}
              className={`px-4 py-1.5 rounded-xl font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                brainMode === "offline"
                  ? "bg-slate-800 border border-rose-500/40 text-rose-300"
                  : "bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white shadow-glow-purple"
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>
                {brainMode === "dual"
                  ? "Build with Dual Brains"
                  : brainMode === "brain1_only"
                  ? "Build with Brain 1"
                  : brainMode === "brain2_only"
                  ? "Build with Brain 2"
                  : "Brains Offline"}
              </span>
            </button>
          )}
        </div>
        <AttachmentPreviewList
          attachments={builderAttachments}
          onRemoveAttachment={(idx) =>
            setBuilderAttachments((prev) => prev.filter((_, i) => i !== idx))
          }
        />
      </div>

      {/* Generation Status Banner */}
      {generationStatus && (
        <div className="px-4 py-2 bg-purple-950/70 border-b border-purple-500/40 text-xs font-mono text-purple-200 flex items-center justify-between animate-fade-in shrink-0">
          <span className="flex items-center space-x-2 truncate">
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 text-purple-400 animate-spin shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{generationStatus}</span>
          </span>
          {!isGenerating && (
            <button
              type="button"
              onClick={() => setGenerationStatus(null)}
              className="text-slate-400 hover:text-white ml-2 cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      )}

      {/* Mobile 3-Way Mode Switcher (Files | Code | Live Preview for Phones & Tablets) */}
      <div className="lg:hidden flex items-center justify-around bg-[#080d19] border-b border-cyber-border p-1.5 shrink-0 text-xs font-mono">
        <button
          type="button"
          onClick={() => setMobileTab("files")}
          className={`flex-1 py-1.5 text-center rounded-lg font-bold transition-all ${
            mobileTab === "files" ? "bg-cyan-950 text-cyan-300 border border-cyan-500/40" : "text-slate-400"
          }`}
        >
          📁 Files ({Object.keys(files).length})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("code")}
          className={`flex-1 py-1.5 text-center rounded-lg font-bold transition-all ${
            mobileTab === "code" ? "bg-cyan-950 text-cyan-300 border border-cyan-500/40" : "text-slate-400"
          }`}
        >
          💻 Code
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("preview")}
          className={`flex-1 py-1.5 text-center rounded-lg font-bold transition-all ${
            mobileTab === "preview" ? "bg-cyan-950 text-cyan-300 border border-cyan-500/40" : "text-slate-400"
          }`}
        >
          👁️ Preview
        </button>
      </div>

      {/* Main Builder Grid: Left File Tree, Center Code Editor, Right Live Viewport */}
      <div className="flex-1 w-full flex flex-col lg:flex-row overflow-hidden">
        {/* Left: File Explorer Tree */}
        <div className={`w-full lg:w-60 border-r border-cyber-border bg-[#080d19] flex-col shrink-0 ${mobileTab === "files" ? "flex" : "hidden lg:flex"}`}>
          <div className="p-3 border-b border-cyber-border/70 flex items-center justify-between gap-1.5 text-xs font-mono text-slate-400">
            {isRenamingFolder ? (
              <div className="flex items-center space-x-1 flex-1 min-w-0">
                <Folder className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <input
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleConfirmRenameFolder();
                    if (e.key === "Escape") setIsRenamingFolder(false);
                  }}
                  autoFocus
                  className="w-full min-w-0 bg-[#040812] border border-cyan-500/60 rounded px-1.5 py-0.5 text-xs text-slate-100 outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleConfirmRenameFolder()}
                  className="text-emerald-400 hover:text-emerald-300 px-1 cursor-pointer shrink-0"
                  title="Confirm folder rename"
                >
                  ✓
                </button>
              </div>
            ) : (
              <span className="flex items-center space-x-1.5 font-bold uppercase tracking-wider text-slate-300 min-w-0">
                <Folder className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="truncate" title={projectName}>{projectName}</span>
              </span>
            )}
            <div className="flex items-center space-x-0.5 shrink-0">
              {!isRenamingFolder && (
                <button
                  type="button"
                  onClick={() => {
                    setRenameDraft(projectName);
                    setIsRenamingFolder(true);
                  }}
                  className="p-1 rounded hover:bg-cyan-950/60 text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                  title="Rename Project Folder"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveToGoogleDriveAndPurge}
                disabled={isUploadingToDrive}
                className="p-1 rounded hover:bg-emerald-950/60 text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer disabled:opacity-40"
                title="Save Folder to Google Drive"
              >
                <Cloud className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDeleteProjectFromD1}
                disabled={isDeletingProject}
                className="p-1 rounded hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-40"
                title="Delete Project from D1"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleAddFile}
                className="p-1 rounded hover:bg-cyan-950/60 text-slate-400 hover:text-cyan-400 transition-colors cursor-pointer"
                title="Add New File"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 p-2 space-y-1 overflow-y-auto">
            {Object.keys(files).map((fileName) => {
              const isActive = fileName === activeFile;
              return (
                <div
                  key={fileName}
                  onClick={() => setActiveFile(fileName)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-mono transition-all cursor-pointer group ${
                    isActive
                      ? "bg-cyan-950/60 border border-cyan-500/40 text-cyan-200 font-semibold"
                      : "text-slate-400 hover:bg-cyber-900 hover:text-slate-200"
                  }`}
                >
                  <div className="flex items-center space-x-2 truncate min-w-0 pr-1">
                    {getFileIcon(fileName)}
                    <span className="truncate">{fileName}</span>
                  </div>
                  {Object.keys(files).length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFile(fileName);
                      }}
                      className="opacity-75 sm:opacity-0 sm:group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-400 transition-opacity"
                      title="Delete file"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Project Details Footer */}
          <div className="p-3 border-t border-cyber-border/70 bg-[#060a14] text-[11px] font-mono text-slate-400 space-y-1">
            <div className="flex justify-between">
              <span>Total Files:</span>
              <span className="text-cyan-300 font-bold">{Object.keys(files).length}</span>
            </div>
            <div className="flex justify-between">
              <span>Environment:</span>
              <span className="text-emerald-300">Browser / PWA</span>
            </div>
          </div>
        </div>

        {/* Center: Code Editor & Viewer */}
        <div className={`flex-1 flex flex-col bg-[#050914] overflow-hidden border-r border-cyber-border ${mobileTab === "code" ? "flex" : "hidden lg:flex"}`}>
          {/* Editor Header Bar */}
          <div className="px-4 py-2 border-b border-cyber-border/60 bg-[#090f1f] flex items-center justify-between text-xs font-mono">
            <div className="flex items-center space-x-2 text-slate-300">
              {getFileIcon(activeFile)}
              <span className="font-semibold text-cyan-300">{activeFile}</span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="px-2.5 py-1 rounded bg-[#131e33] border border-[#213352] text-slate-300 hover:text-white flex items-center space-x-1 text-[11px] transition-colors cursor-pointer"
                title="Copy Active Code"
              >
                {copiedFile ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedFile ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </div>

          {/* Interactive Code Editor Area */}
          <div className="flex-1 relative overflow-hidden flex">
            <textarea
              value={editorContent}
              onChange={(e) => handleEditorChange(e.target.value)}
              spellCheck={false}
              className="w-full h-full bg-[#050914] text-slate-200 font-mono text-xs sm:text-sm p-4 leading-relaxed outline-none resize-none overflow-y-auto selection:bg-cyan-500/30 border-none"
            />
          </div>

          {/* Write Disk Status Banner */}
          {writeDiskResult && (
            <div className="px-4 py-2 bg-emerald-950/60 border-t border-emerald-500/40 text-xs font-mono text-emerald-300 flex items-center justify-between">
              <span className="flex items-center space-x-1.5 truncate">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">{writeDiskResult}</span>
              </span>
              <button
                type="button"
                onClick={() => setWriteDiskResult(null)}
                className="text-slate-400 hover:text-white ml-2"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        {/* Right: Auto-Scaled Virtual Device Studio + Pop-Out Modal */}
        <div className={`w-full lg:w-[460px] xl:w-[500px] bg-[#070b16] flex flex-col shrink-0 overflow-hidden ${mobileTab === "preview" ? "flex flex-1 lg:flex-none" : "hidden lg:flex"}`}>
          <div className="flex-1 min-h-0 overflow-hidden">
            <VirtualDevicePreview
              htmlContent={livePreviewHtml}
              previewKey={previewKey}
              mode={viewportMode}
              onChangeMode={setViewportMode}
              targetAndroidApi={targetAndroidApi}
              projectTitle={projectName}
            />
          </div>

          {/* Compact PowerShell & Linux (WSL) Execution Bridge Footer */}
          <div className="border-t border-cyber-border/70 bg-[#060a14] p-2.5 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-400 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="flex items-center space-x-1.5 font-bold text-slate-300">
                  <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Execution Bridge</span>
                </span>
                <div className="flex items-center bg-[#090f1d] border border-[#1e2d44] rounded-lg p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      setShellMode("powershell");
                      if (shellCommand === "uname -a") setShellCommand("npm run start");
                    }}
                    className={`px-2 py-0.5 rounded cursor-pointer font-semibold ${
                      shellMode === "powershell" ? "bg-cyan-500/25 text-cyan-200" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    PowerShell
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShellMode("wsl");
                      if (shellCommand === "npm run start") setShellCommand("uname -a");
                    }}
                    className={`px-2 py-0.5 rounded cursor-pointer font-semibold ${
                      shellMode === "wsl" ? "bg-emerald-500/25 text-emerald-200" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Linux (WSL)
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRunPowerShell}
                disabled={isExecutingShell}
                className="px-2.5 py-1 rounded bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 hover:text-white text-[11px] font-semibold flex items-center space-x-1 transition-all cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3 h-3 fill-cyan-400" />
                <span>{isExecutingShell ? "Running..." : shellMode === "wsl" ? "Run in WSL" : "Run in PowerShell"}</span>
              </button>
            </div>

            <div className="flex items-center space-x-1.5 bg-[#090f1d] border border-[#1e2d44] rounded-xl px-2.5 py-1">
              <span className={`font-mono text-xs font-bold ${shellMode === "wsl" ? "text-emerald-400" : "text-cyan-400"}`}>
                {shellMode === "wsl" ? "WSL $" : "PS >"}
              </span>
              <input
                type="text"
                value={shellCommand}
                onChange={(e) => setShellCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !isExecutingShell) void handleRunPowerShell();
                }}
                placeholder={shellMode === "wsl" ? "Enter Linux/WSL command (e.g. uname -a && python3 --version)" : "Enter PowerShell command (e.g. npx serve . or adb devices)"}
                className="flex-1 bg-transparent text-slate-200 font-mono text-xs outline-none"
              />
            </div>

            {/* Shell Output Display */}
            {shellOutput && (
              <div className="p-2.5 rounded-xl bg-[#04070e] border border-[#1a273c] font-mono text-[11px] max-h-24 overflow-y-auto space-y-1">
                {shellOutput.stdout && (
                  <pre className="text-emerald-300 whitespace-pre-wrap">{shellOutput.stdout}</pre>
                )}
                {shellOutput.stderr && (
                  <pre className="text-rose-400 whitespace-pre-wrap">{shellOutput.stderr}</pre>
                )}
                <div className="text-[10px] text-slate-500 flex justify-between pt-1 border-t border-[#1a273c]">
                  <span>Exit Code: {shellOutput.exitCode}</span>
                  <span>Execution Complete</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Shareable Install Link, QR Code & OTA Self-Update Release Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="w-full max-w-xl rounded-3xl bg-[#091120] border border-cyan-500/35 shadow-2xl overflow-hidden text-xs font-mono">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-[#0c1629]">
              <div className="flex items-center space-x-2">
                <Share2 className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-white text-sm">
                  Shareable App Distribution &amp; OTA Updater
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* Publish New / Updated OTA Release */}
              <div className="p-4 rounded-2xl bg-black/35 border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Publish Version &amp; Push OTA to Installed Devices</span>
                  </span>
                  {publishedRelease && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                      Live v{publishedRelease.release.version}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={publishBump}
                    onChange={(e) => setPublishBump(e.target.value as "patch" | "minor")}
                    className="bg-[#050912] border border-white/15 rounded-xl px-2.5 py-2 text-slate-200"
                  >
                    <option value="minor">Feature Update (+0.1.0)</option>
                    <option value="patch">Bugfix Patch (+0.0.1)</option>
                  </select>
                  <input
                    type="text"
                    value={publishChangelog}
                    onChange={(e) => setPublishChangelog(e.target.value)}
                    placeholder="Changelog (e.g. Added Wi-Fi signal analyzer & dark UI)"
                    className="flex-1 bg-[#050912] border border-white/15 rounded-xl px-3 py-2 text-slate-100 placeholder-slate-500"
                  />
                  <button
                    type="button"
                    onClick={handlePublishOtaRelease}
                    disabled={publishingRelease}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {publishingRelease ? "Publishing..." : "Publish OTA"}
                  </button>
                </div>
              </div>

              {/* QR & Direct Install URL */}
              {publishedRelease && (
                <div className="p-4 rounded-2xl bg-[#070d1a] border border-cyan-500/25 flex flex-col sm:flex-row items-center gap-4">
                  <QrSvgCode value={publishedRelease.installUrl} size={136} />
                  <div className="flex-1 space-y-2.5 min-w-0 w-full">
                    <div className="text-slate-300 font-bold">
                      Scan QR or Copy Universal Install Link (Android / iOS / PC)
                    </div>
                    <div className="flex items-center gap-1.5 bg-black/50 border border-white/10 rounded-xl px-2.5 py-1.5">
                      <span className="flex-1 text-cyan-300 truncate text-[11px]">
                        {publishedRelease.installUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(publishedRelease.installUrl);
                          setShareCopied(true);
                          setTimeout(() => setShareCopied(false), 2000);
                        }}
                        className="px-2 py-1 rounded bg-cyan-500/20 text-cyan-200 cursor-pointer shrink-0"
                      >
                        {shareCopied ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={publishedRelease.installUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/30 inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Install Page</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCompileApkBundle(false)}
                        disabled={packagingApk}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/30 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>{packagingApk ? "Packaging..." : `Build Android API ${targetAndroidApi} Bundle`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCompileApkBundle(true)}
                        disabled={packagingApk}
                        className="px-3 py-1.5 rounded-xl bg-purple-500/20 border border-purple-500/40 text-purple-200 hover:bg-purple-500/30 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>ADB Install Now</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {packageApkResult && (
                <div
                  className={`p-3 rounded-xl border ${
                    packageApkResult.success
                      ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
                      : "bg-amber-950/40 border-amber-500/40 text-amber-200"
                  } space-y-1`}
                >
                  <div className="font-bold">
                    {packageApkResult.compileNote || packageApkResult.error || "Packaging complete"}
                  </div>
                  {packageApkResult.bundleZipPath && (
                    <div className="text-[10px] opacity-85">Workspace Zip: {packageApkResult.bundleZipPath}</div>
                  )}
                  {packageApkResult.adbResult?.message && (
                    <div className="text-[10px] text-cyan-300">ADB: {packageApkResult.adbResult.message}</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectBuilderTab;
