import React, { useState } from "react";
import {
  Rocket,
  Flame,
  Cloud,
  Check,
  Loader2,
  Download,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { api } from "../lib/api";

interface DeploymentActionCardProps {
  projectId?: string;
  projectName: string;
  files?: Record<string, string>;
  onFilesUpdated?: (updatedFiles: Record<string, string>) => void;
  onDownloadZip?: () => void;
}

export const DeploymentActionCard: React.FC<DeploymentActionCardProps> = ({
  projectId = "active-app",
  projectName,
  files = {},
  onFilesUpdated,
  onDownloadZip,
}) => {
  const [activeTab, setActiveTab] = useState<"cloudflare" | "firebase">("cloudflare");
  const [expanded, setExpanded] = useState(true);

  // Cloudflare State
  const [cfApiToken, setCfApiToken] = useState("");
  const [cfAccountId, setCfAccountId] = useState("");
  const [deployingCf, setDeployingCf] = useState(false);
  const [cfDeployResult, setCfDeployResult] = useState<any>(null);

  // Firebase State
  const [fbApiKey, setFbApiKey] = useState("");
  const [fbProjectId, setFbProjectId] = useState("");
  const [fbAuthDomain, setFbAuthDomain] = useState("");
  const [injectingFb, setInjectingFb] = useState(false);
  const [fbInjectSuccess, setFbInjectSuccess] = useState<string | null>(null);

  const handleDeployCloudflare = async () => {
    setDeployingCf(true);
    setCfDeployResult(null);
    try {
      const res = await api.deployCloudflare({
        projectId,
        apiToken: cfApiToken.trim(),
        accountId: cfAccountId.trim(),
        projectName,
      });
      setCfDeployResult(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setCfDeployResult({ error: msg });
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
    <div className="glass-panel rounded-2xl border border-cyan-500/40 bg-[#070d1c] p-4 shadow-glow-cyan overflow-hidden my-3">
      {/* Header */}
      <div className="flex items-center justify-between cursor-pointer" onClick={() => setExpanded(!expanded)}>
        <div className="flex items-center space-x-2.5">
          <div className="p-1.5 rounded-lg bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 border border-cyan-500/40 text-cyan-300">
            <Rocket className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white font-mono flex items-center space-x-2">
              <span>Cloud Deployment & Backend Integration</span>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-500/30 text-cyan-300">
                1-Click Ready
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 font-sans">
              Deploy {Object.keys(files).length} project files to Cloudflare Pages/Workers or inject Firebase Auth & Database.
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-2">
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
              <span className="hidden sm:inline">Bundle (.zip)</span>
            </button>
          )}
          <button type="button" className="text-slate-400 p-1">
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-4 pt-3 border-t border-[#162238] space-y-3">
          {/* Tabs */}
          <div className="flex items-center space-x-2 border-b border-[#1b2b48] pb-2">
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
              <span>Firebase Auth & DB</span>
            </button>
          </div>

          {/* Cloudflare Pages / Workers Tab */}
          {activeTab === "cloudflare" && (
            <div className="space-y-2.5 text-xs font-mono">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Steve configures <code>wrangler.toml</code> for backend workers and exports ready-to-run Cloudflare Pages assets.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="password"
                  value={cfApiToken}
                  onChange={(e) => setCfApiToken(e.target.value)}
                  placeholder="CLOUDFLARE_API_TOKEN (Optional)"
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                />
                <input
                  type="text"
                  value={cfAccountId}
                  onChange={(e) => setCfAccountId(e.target.value)}
                  placeholder="CLOUDFLARE_ACCOUNT_ID (Optional)"
                  className="bg-[#050811] border border-[#1b283f] rounded-lg px-2.5 py-1.5 text-slate-200 placeholder-slate-600 outline-none text-xs"
                />
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <button
                  type="button"
                  onClick={handleDeployCloudflare}
                  disabled={deployingCf}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:brightness-110 text-white font-bold text-xs flex items-center space-x-1.5 transition-all shadow-glow-sm cursor-pointer disabled:opacity-50"
                >
                  {deployingCf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rocket className="w-3.5 h-3.5" />}
                  <span>{deployingCf ? "Initiating Deployment..." : "🚀 Auto-Deploy Pages & Workers"}</span>
                </button>
              </div>

              {cfDeployResult && (
                <div className="p-3 rounded-xl bg-[#091122] border border-cyan-500/30 space-y-1.5 text-[11px]">
                  {cfDeployResult.error ? (
                    <span className="text-rose-400">Error: {cfDeployResult.error}</span>
                  ) : (
                    <>
                      <div className="text-emerald-300 font-bold flex items-center space-x-1">
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Ready for deployment: {cfDeployResult.deployUrl}</span>
                      </div>
                      <div className="text-slate-400 space-y-0.5">
                        <span className="block text-slate-500 font-sans">Deploy via Terminal with one click:</span>
                        {cfDeployResult.instructions?.map((cmd: string, idx: number) => (
                          <code key={idx} className="block text-cyan-300 bg-[#050812] p-1 rounded">
                            {cmd}
                          </code>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Firebase Tab */}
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

              <div className="flex items-center space-x-2 pt-1">
                <button
                  type="button"
                  onClick={handleInjectFirebase}
                  disabled={injectingFb}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 hover:brightness-110 text-white font-bold text-xs flex items-center space-x-1.5 transition-all shadow-glow-sm cursor-pointer disabled:opacity-50"
                >
                  {injectingFb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flame className="w-3.5 h-3.5" />}
                  <span>{injectingFb ? "Injecting..." : "🔥 Inject Firebase Config"}</span>
                </button>
              </div>

              {fbInjectSuccess && (
                <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[11px] flex items-center space-x-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{fbInjectSuccess}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
