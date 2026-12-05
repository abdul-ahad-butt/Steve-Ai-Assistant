import React, { useState, useEffect } from "react";
import {
  Rocket,
  Flame,
  Cloud,
  Check,
  Loader2,
  Download,
  ChevronDown,
  ChevronUp,
  GitBranch,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { api } from "../lib/api";

interface DeploymentActionCardProps {
  projectId?: string;
  projectName: string;
  files?: Record<string, string>;
  initialTab?: "github" | "cloudflare" | "firebase";
  onFilesUpdated?: (updatedFiles: Record<string, string>) => void;
  onDownloadZip?: () => void;
  onDeployed?: (deployUrl: string) => void;
}

export const DeploymentActionCard: React.FC<DeploymentActionCardProps> = ({
  projectId = "active-app",
  projectName,
  files = {},
  initialTab = "github",
  onFilesUpdated,
  onDownloadZip,
  onDeployed,
}) => {
  const [activeTab, setActiveTab] = useState<"github" | "cloudflare" | "firebase">(initialTab);
  const [prevInitialTab, setPrevInitialTab] = useState(initialTab);
  const [expanded, setExpanded] = useState(true);

  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  // Saved secret state checks
  const [hasSavedGithub, setHasSavedGithub] = useState(false);
  const [hasSavedCf, setHasSavedCf] = useState(false);

  // GitHub Auto-Push State
  const [prevProjectName, setPrevProjectName] = useState(projectName);
  const [repoName, setRepoName] = useState(projectName || "steve-generated-app");
  const [branch, setBranch] = useState("main");
  const [commitMessage, setCommitMessage] = useState(`feat: autonomous deploy (${projectName || "app"})`);
  if (projectName !== prevProjectName) {
    setPrevProjectName(projectName);
    setRepoName(projectName || "steve-generated-app");
    setCommitMessage(`feat: autonomous deploy (${projectName || "app"})`);
  }
  const [githubToken, setGithubToken] = useState("");
  const [isPrivateRepo, setIsPrivateRepo] = useState(false);
  const [pushingGithub, setPushingGithub] = useState(false);
  const [githubNeedsPat, setGithubNeedsPat] = useState(false);
  const [githubResult, setGithubResult] = useState<any>(null);

  // Cloudflare State
  const [cfApiToken, setCfApiToken] = useState("");
  const [cfAccountId, setCfAccountId] = useState("");
  const [cfDeployHook, setCfDeployHook] = useState("");
  const [cfTarget, setCfTarget] = useState<"both" | "pages" | "worker">("both");
  const [deployingCf, setDeployingCf] = useState(false);
  const [cfNeedsAuth, setCfNeedsAuth] = useState(false);
  const [cfDeployResult, setCfDeployResult] = useState<any>(null);

  // Firebase State
  const [fbApiKey, setFbApiKey] = useState("");
  const [fbProjectId, setFbProjectId] = useState("");
  const [fbAuthDomain, setFbAuthDomain] = useState("");
  const [injectingFb, setInjectingFb] = useState(false);
  const [fbInjectSuccess, setFbInjectSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.getIntegrationSecrets().then((sec) => {
      if (!active) return;
      setHasSavedGithub(sec.hasGithubToken);
      setHasSavedCf(sec.hasCfToken);
      if (sec.cfAccountId) setCfAccountId((prev) => prev || sec.cfAccountId);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handlePushToGitHub = async () => {
    if (!repoName.trim()) {
      alert("Please specify a repository name or URL (e.g. my-app or owner/repo).");
      return;
    }
    setPushingGithub(true);
    setGithubResult(null);
    setGithubNeedsPat(false);

    try {
      const res = await api.deployToGithub({
        projectId,
        projectName,
        files,
        repoUrlOrName: repoName.trim(),
        branch: branch.trim() || "main",
        commitMessage: commitMessage.trim(),
        githubToken: githubToken.trim() || undefined,
        isPrivate: isPrivateRepo,
      });

      setGithubResult(res);
      if (res.needsAuth) {
        setGithubNeedsPat(true);
      } else if (res.success) {
        setHasSavedGithub(true);
        setGithubToken("");
        if (res.repoUrl && onDeployed) onDeployed(res.repoUrl);
      }
    } catch (err: any) {
      setGithubResult({ success: false, error: err?.message || "GitHub push failed" });
    } finally {
      setPushingGithub(false);
    }
  };

  const handleDeployCloudflare = async () => {
    setDeployingCf(true);
    setCfDeployResult(null);
    setCfNeedsAuth(false);
    try {
      const res = await api.deployCloudflare({
        projectId,
        apiToken: cfApiToken.trim() || undefined,
        accountId: cfAccountId.trim() || undefined,
        projectName,
        files,
        target: cfTarget,
        deployHookUrl: cfDeployHook.trim() || undefined,
      });
      setCfDeployResult(res);
      if (res.needsAuth) {
        setCfNeedsAuth(true);
      } else if (res.success && res.deployUrl) {
        setHasSavedCf(true);
        if (onDeployed) onDeployed(res.deployUrl);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setCfDeployResult({ success: false, error: msg });
    } finally {
      setDeployingCf(false);
    }
  };

  const handleInjectFirebase = async () => {
    if (!fbApiKey.trim() || !fbProjectId.trim()) {
      alert("Please provide at least Firebase API Key and Project ID.");
      return;
    }
    setInjectingFb(true);
    setFbInjectSuccess(null);
    try {
      const res = await api.injectFirebase(projectId, {
        apiKey: fbApiKey.trim(),
        projectId: fbProjectId.trim(),
        authDomain: fbAuthDomain.trim() || `${fbProjectId.trim()}.firebaseapp.com`,
      });
      if (res.files) {
        onFilesUpdated?.(res.files);
      }
      setFbInjectSuccess("Firebase credentials injected into app.js and firebase.json created!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Failed to inject Firebase config: ${msg}`);
    } finally {
      setInjectingFb(false);
    }
  };

  return (
    <div className="glass-panel rounded-2xl border border-cyan-500/40 bg-[#070d1c] p-4 shadow-glow-cyan overflow-hidden my-2">
      {/* Header */}
      <div className="flex items-center justify-between cursor-pointer" onClick={() => setExpanded(!expanded)}>
        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 border border-cyan-500/40 text-cyan-300 shrink-0">
            <Rocket className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-white font-mono flex items-center space-x-2 truncate">
              <span>Autonomous Deploy & GitHub Auto-Push</span>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-500/30 text-cyan-300">
                1-Click API
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 font-sans truncate">
              Push {Object.keys(files).length} files straight to GitHub API or deploy live to Cloudflare Pages & Workers.
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-2 shrink-0">
          {onDownloadZip && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDownloadZip();
              }}
              className="px-2.5 py-1 rounded-lg bg-[#14213d] hover:bg-[#1a2d52] border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">.zip</span>
            </button>
          )}
          <button type="button" className="text-slate-400 p-1">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3.5 pt-3 border-t border-[#162238] space-y-3">
          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#1b2b48] pb-2">
            <button
              type="button"
              onClick={() => setActiveTab("github")}
              className={`px-3 py-1 rounded-lg text-xs font-mono font-medium flex items-center space-x-1.5 cursor-pointer transition-all ${
                activeTab === "github"
                  ? "bg-gradient-to-r from-purple-500/20 to-cyan-500/20 border border-cyan-400/50 text-cyan-300 shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>GitHub Auto-Push</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("cloudflare")}
              className={`px-3 py-1 rounded-lg text-xs font-mono font-medium flex items-center space-x-1.5 cursor-pointer transition-all ${
                activeTab === "cloudflare"
                  ? "bg-gradient-to-r from-orange-500/20 to-amber-500/20 border border-orange-500/40 text-orange-300 shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Cloudflare Pages & Workers</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("firebase")}
              className={`px-3 py-1 rounded-lg text-xs font-mono font-medium flex items-center space-x-1.5 cursor-pointer transition-all ${
                activeTab === "firebase"
                  ? "bg-gradient-to-r from-amber-500/20 to-rose-500/20 border border-amber-500/40 text-amber-300 shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Firebase</span>
            </button>
          </div>

          {/* ── TAB 1: AUTONOMOUS GITHUB REST API AUTO-PUSH ────────────── */}
          {activeTab === "github" && (
            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Commits all frontend + backend files directly via GitHub Git Data API (no terminal needed).</span>
                <span className={hasSavedGithub ? "text-emerald-400" : "text-amber-300"}>
                  {hasSavedGithub ? "✓ PAT Linked" : "Token Needed"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  placeholder="Repo name or owner/repo"
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                />
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="Branch (main)"
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                />
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder="Commit message"
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                />
              </div>

              {(!hasSavedGithub || githubNeedsPat) && (
                <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-2">
                  <div className="text-[11px] text-amber-200">
                    {githubNeedsPat
                      ? "Authentication required for this repository. Paste a GitHub PAT (repo scope):"
                      : "Enter your GitHub Personal Access Token (saved securely to D1 for future auto-pushes):"}
                  </div>
                  <input
                    type="password"
                    value={githubToken}
                    onChange={(e) => setGithubToken(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                    className="w-full bg-[#050811] border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex items-center space-x-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPrivateRepo}
                    onChange={(e) => setIsPrivateRepo(e.target.checked)}
                    className="rounded border-cyan-500/40 bg-[#050811]"
                  />
                  <span>Create as Private Repository (if new)</span>
                </label>

                <button
                  type="button"
                  onClick={handlePushToGitHub}
                  disabled={pushingGithub}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 hover:brightness-110 text-white font-bold text-xs flex items-center space-x-1.5 transition-all shadow-glow-cyan cursor-pointer disabled:opacity-50"
                >
                  {pushingGithub ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitBranch className="w-3.5 h-3.5" />}
                  <span>{pushingGithub ? "Pushing Commit..." : "⚡ Auto-Push All Files to GitHub"}</span>
                </button>
              </div>

              {githubResult && (
                <div className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                  githubResult.success
                    ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
                    : "bg-rose-950/40 border-rose-500/40 text-rose-300"
                }`}>
                  {githubResult.success ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center space-x-1.5 font-bold">
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>Pushed {githubResult.pushedFiles} files to {githubResult.owner}/{githubResult.repo} ({githubResult.branch})!</span>
                      </span>
                      {githubResult.repoUrl && (
                        <a
                          href={githubResult.repoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center space-x-1 text-cyan-300 hover:underline font-bold"
                        >
                          <span>Open Repo</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ) : (
                    <span>❌ {githubResult.error}</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── TAB 2: CLOUDFLARE PAGES & WORKERS DIRECT DEPLOY ────────── */}
          {activeTab === "cloudflare" && (
            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>Direct upload frontend assets to Cloudflare Pages and/or backend script to Cloudflare Workers.</span>
                <select
                  value={cfTarget}
                  onChange={(e) => setCfTarget(e.target.value as any)}
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2 py-1 text-cyan-300 outline-none text-[11px]"
                >
                  <option value="both">Deploy Pages + Workers (Fullstack)</option>
                  <option value="pages">Frontend Only (Cloudflare Pages)</option>
                  <option value="worker">Backend Only (Cloudflare Worker)</option>
                </select>
              </div>

              {(!hasSavedCf || cfNeedsAuth) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    value={cfApiToken}
                    onChange={(e) => setCfApiToken(e.target.value)}
                    placeholder="CLOUDFLARE_API_TOKEN (saved to D1)"
                    className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                  />
                  <input
                    type="text"
                    value={cfAccountId}
                    onChange={(e) => setCfAccountId(e.target.value)}
                    placeholder="CLOUDFLARE_ACCOUNT_ID"
                    className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                  />
                </div>
              )}

              <input
                type="text"
                value={cfDeployHook}
                onChange={(e) => setCfDeployHook(e.target.value)}
                placeholder="Optional: Cloudflare Pages Deploy Hook URL (https://api.cloudflare.com/client/v4/pages/webhooks/...)"
                className="w-full bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
              />

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-slate-500">
                  {hasSavedCf ? "✓ Cloudflare credentials cached in D1" : "Add API Token or Deploy Hook"}
                </span>
                <button
                  type="button"
                  onClick={handleDeployCloudflare}
                  disabled={deployingCf}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-110 text-white font-bold text-xs flex items-center space-x-1.5 transition-all shadow-glow-sm cursor-pointer disabled:opacity-50"
                >
                  {deployingCf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>{deployingCf ? "Deploying & Refreshing..." : "🚀 Deploy / Redeploy Live"}</span>
                </button>
              </div>

              {cfDeployResult && (
                <div className="p-3 rounded-xl bg-[#091122] border border-cyan-500/30 space-y-1.5 text-[11px]">
                  {cfDeployResult.success ? (
                    <div className="space-y-1">
                      <div className="text-emerald-300 font-bold flex items-center justify-between">
                        <span className="flex items-center space-x-1">
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Live on Cloudflare!</span>
                        </span>
                      {cfDeployResult.deployUrl && (
                        <div className="flex items-center space-x-2">
                          <a
                            href={cfDeployResult.deployUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center space-x-1 text-cyan-300 hover:underline"
                          >
                            <span>{cfDeployResult.deployUrl}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDeployCloudflare()}
                            className="px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-900/60 text-[10px] inline-flex items-center space-x-1 cursor-pointer"
                            title="Redeploy / Refresh live Cloudflare deployment"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            <span>Refresh</span>
                          </button>
                        </div>
                      )}
                      </div>
                      {cfDeployResult.workerUrl && (
                        <div className="text-purple-300">
                          Worker API:{" "}
                          <a href={cfDeployResult.workerUrl} target="_blank" rel="noreferrer" className="underline">
                            {cfDeployResult.workerUrl}
                          </a>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <span className="text-rose-400 block">⚠️ {cfDeployResult.error}</span>
                      {cfDeployResult.instructions && (
                        <div className="text-slate-400 space-y-0.5">
                          <span className="block text-slate-500 font-sans">Or run via Wrangler CLI:</span>
                          {cfDeployResult.instructions.map((cmd: string, idx: number) => (
                            <code key={idx} className="block text-cyan-300 bg-[#050812] p-1 rounded">
                              {cmd}
                            </code>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── TAB 3: FIREBASE ─────────────────────────────────────────── */}
          {activeTab === "firebase" && (
            <div className="space-y-2.5 text-xs font-mono">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Paste your Firebase project keys to inject real-time authentication and Firestore database into <code>app.js</code>:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={fbApiKey}
                  onChange={(e) => setFbApiKey(e.target.value)}
                  placeholder="apiKey (AIzaSy...)"
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                />
                <input
                  type="text"
                  value={fbProjectId}
                  onChange={(e) => setFbProjectId(e.target.value)}
                  placeholder="projectId (my-app-123)"
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                />
                <input
                  type="text"
                  value={fbAuthDomain}
                  onChange={(e) => setFbAuthDomain(e.target.value)}
                  placeholder="authDomain (optional)"
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                />
              </div>

              <button
                type="button"
                onClick={handleInjectFirebase}
                disabled={injectingFb}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 hover:brightness-110 text-white font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50"
              >
                {injectingFb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flame className="w-3.5 h-3.5" />}
                <span>{injectingFb ? "Injecting..." : "Inject Firebase Config"}</span>
              </button>

              {fbInjectSuccess && (
                <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[11px]">
                  ✓ {fbInjectSuccess}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
