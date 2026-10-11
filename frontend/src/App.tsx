import { useState, useEffect } from "react";
import {
  Shield,
  MessageSquare,
  Send,
  Sliders,
  LogOut,
  Cpu,
  Brain,
  BookOpen,
  GitBranch,
  ShieldCheck,
  Award,
  RefreshCw,
  Terminal,
  Check,
  Copy,
  X,
  Wifi,
} from "lucide-react";
import { api } from "./lib/api";
import type { User, EngineHealthResponse } from "./lib/api";
import { Login } from "./components/Login";
import { ChatView } from "./components/ChatView";
import { TelegramSettings } from "./components/TelegramSettings";
import { SettingsModal } from "./components/SettingsModal";
import { MemoryTab } from "./components/MemoryTab";
import { LessonsTab } from "./components/LessonsTab";
import { PromptVersionsTab } from "./components/PromptVersionsTab";
import { ApprovalsTab } from "./components/ApprovalsTab";
import { EvalsTab } from "./components/EvalsTab";

export function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"chat" | "memory" | "lessons" | "prompts" | "evals" | "approvals" | "telegram">("chat");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [workerOnline, setWorkerOnline] = useState<boolean | null>(null);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);
  const [engineHealth, setEngineHealth] = useState<EngineHealthResponse | null>(null);
  const [tunnelModalOpen, setTunnelModalOpen] = useState(false);
  const [checkingEngine, setCheckingEngine] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const checkEngineHealth = async () => {
    setCheckingEngine(true);
    try {
      const res = await api.getEngineHealth();
      setEngineHealth(res);
    } catch {
      setEngineHealth({
        status: "offline",
        connected: false,
        engineUrl: "http://127.0.0.1:8000",
        error: "Local engine unreachable",
      });
    } finally {
      setCheckingEngine(false);
    }
  };

  useEffect(() => {
    checkEngineHealth();
    const interval = setInterval(checkEngineHealth, 20000);
    return () => clearInterval(interval);
  }, []);

  const handleCopyCommand = (cmd: string, id: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(id);
    setTimeout(() => setCopiedCmd(null), 2000);
  };

  useEffect(() => {
    if (!currentUser) return;
    const checkApprovals = async () => {
      try {
        const res = await api.getWorkspaceApprovals("pending");
        if (res.success) {
          setPendingApprovalsCount(res.approvals.length);
        }
      } catch {
        // Non-fatal
      }
    };
    checkApprovals();
    const interval = setInterval(checkApprovals, 15000);
    return () => clearInterval(interval);
  }, [currentUser]);

  // Check auth session
  useEffect(() => {
    const initAuth = async () => {
      if (!api.isAuthenticated()) {
        setLoading(false);
        return;
      }

      try {
        const { user } = await api.getMe();
        setCurrentUser(user);
        setWorkerOnline(true);
      } catch {
        api.clearToken();
        setCurrentUser(null);
        setWorkerOnline(false);
      } finally {
        setLoading(false);
      }
    };

    initAuth();

    // Listen for 401 unauthorized events
    const handleUnauthorized = () => {
      setCurrentUser(null);
    };
    window.addEventListener("steve:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("steve:unauthorized", handleUnauthorized);
  }, []);

  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    setWorkerOnline(true);
  };

  const handleLogout = () => {
    api.clearToken();
    setCurrentUser(null);
    setSettingsOpen(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-cyber-950 flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-cyber-900 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-glow-cyan animate-pulse">
          <Shield className="w-6 h-6" />
        </div>
        <div className="flex items-center space-x-2 text-xs font-mono text-slate-400">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
          <span>INITIALIZING STEVE EDGE RUNTIME...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-cyber-950 text-slate-100">
      {/* Top Navbar */}
      <header className="glass-panel border-b border-cyber-border sticky top-0 z-30 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Logo & Platform Info */}
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shadow-glow-cyan flex-shrink-0">
              <Shield className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-base font-bold tracking-tight text-white font-mono">STEVE</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyber-850 border border-cyan-500/30 text-cyan-300">
                  Gemma-4-12b-it
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Full-Stack Agent Platform • Cloudflare Edge & Telegram
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav className="flex items-center space-x-1.5 bg-cyber-900/90 p-1 rounded-xl border border-cyber-border">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === "chat"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Steve Chat</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("memory")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === "memory"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              <span>Memory</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("lessons")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === "lessons"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Lessons</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("prompts")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === "prompts"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Prompts</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("evals")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === "evals"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>Evals</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("approvals")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer relative ${
                activeTab === "approvals"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Approvals</span>
              {pendingApprovalsCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-amber-400 text-black text-[9px] font-mono font-black flex items-center justify-center animate-pulse">
                  {pendingApprovalsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("telegram")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === "telegram"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Telegram Bot</span>
            </button>
          </nav>

          {/* Status Badges & Controls */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Live Edge Worker Pill */}
            <div className="hidden md:flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-cyber-900 border border-cyber-border text-slate-300">
              <span className={`w-2 h-2 rounded-full ${workerOnline ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
              <span>{workerOnline ? "Edge Worker Active" : "Edge Syncing"}</span>
            </div>

            {/* Local Engine Pill with Live Status & Clickable Tunnel Diagnostics */}
            <button
              type="button"
              onClick={() => setTunnelModalOpen(true)}
              className={`hidden sm:flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono border transition-all cursor-pointer ${
                engineHealth?.status === "online"
                  ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300 hover:border-emerald-400"
                  : "bg-rose-950/30 border-rose-500/40 text-rose-300 hover:border-rose-400"
              }`}
              title={
                engineHealth?.status === "online"
                  ? `Local Engine Connected (${engineHealth.latencyMs}ms) • ${engineHealth.engineUrl}`
                  : "Local Engine Offline. Click to view Cloudflare Tunnel setup instructions."
              }
            >
              <Cpu className="w-3 h-3 text-cyan-400 mr-0.5" />
              <span
                className={`w-2 h-2 rounded-full ${
                  engineHealth?.status === "online"
                    ? "bg-emerald-400 animate-pulse"
                    : "bg-rose-500 animate-pulse"
                }`}
              />
              <span>
                {engineHealth?.status === "online"
                  ? "● Local Engine Connected"
                  : "○ Local Engine Offline (Click for Tunnel Instructions)"}
              </span>
            </button>

            {/* Settings Trigger */}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Platform Settings & Security"
            >
              <Sliders className="w-4 h-4" />
            </button>

            {/* Logout Trigger */}
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
              title="Terminate Session"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Body */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {activeTab === "chat" ? (
          <ChatView
            systemPromptOverride={systemPrompt}
            onUpdateSystemPrompt={setSystemPrompt}
            engineHealth={engineHealth}
            onOpenTunnelGuide={() => setTunnelModalOpen(true)}
          />
        ) : activeTab === "memory" ? (
          <MemoryTab />
        ) : activeTab === "lessons" ? (
          <LessonsTab />
        ) : activeTab === "prompts" ? (
          <PromptVersionsTab />
        ) : activeTab === "evals" ? (
          <EvalsTab />
        ) : activeTab === "approvals" ? (
          <ApprovalsTab />
        ) : (
          <div className="flex-1 overflow-y-auto">
            <TelegramSettings />
          </div>
        )}
      </main>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        currentUser={currentUser}
        onLogout={handleLogout}
        systemPrompt={systemPrompt}
        onSaveSystemPrompt={setSystemPrompt}
      />

      {/* Cloudflare Tunnel Setup & Engine Diagnostics Modal */}
      {tunnelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
          <div className="glass-panel w-full max-w-2xl rounded-2xl border border-cyber-border shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="bg-cyber-900/90 px-6 py-4 border-b border-cyber-border flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Terminal className="w-5 h-5 text-cyan-400" />
                <h2 className="text-base font-bold text-white">Bridge Cloudflare to Local Gemma Engine</h2>
              </div>
              <button
                type="button"
                onClick={() => setTunnelModalOpen(false)}
                className="p-1 rounded-lg hover:bg-cyber-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto font-mono text-xs">
              {/* Status Banner */}
              <div
                className={`p-4 rounded-xl border flex items-center justify-between ${
                  engineHealth?.status === "online"
                    ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                    : "bg-rose-950/40 border-rose-500/40 text-rose-300"
                }`}
              >
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-3 h-3 rounded-full ${
                      engineHealth?.status === "online" ? "bg-emerald-400 animate-pulse" : "bg-rose-500"
                    }`}
                  />
                  <div>
                    <div className="font-bold">
                      {engineHealth?.status === "online"
                        ? "Local Engine Connected"
                        : "Cloud-to-Local Network Barrier Active"}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Target Gateway: <span className="text-cyan-300">{engineHealth?.engineUrl || "http://127.0.0.1:8000"}</span>
                      {engineHealth?.latencyMs ? ` (${engineHealth.latencyMs}ms)` : ""}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={checkEngineHealth}
                  disabled={checkingEngine}
                  className="px-3 py-1.5 rounded-lg bg-cyber-900 border border-cyber-border text-slate-300 hover:text-white flex items-center space-x-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingEngine ? "animate-spin text-cyan-400" : ""}`} />
                  <span>Test Connection</span>
                </button>
              </div>

              {/* Network Barrier Explanation */}
              <div className="p-4 rounded-xl bg-cyber-900/80 border border-cyber-border space-y-2">
                <div className="text-cyan-300 font-bold flex items-center space-x-2">
                  <Wifi className="w-4 h-4" />
                  <span>Why Steve is Not Responding Without a Tunnel</span>
                </div>
                <p className="text-slate-300 leading-relaxed font-sans text-xs">
                  Your site is live on Cloudflare Pages (<code>steve-ai-assistant.pages.dev</code>), but your Gemma-4-12b-it model is running locally on your computer (<code>127.0.0.1:8000</code>). Cloudflare's edge servers cannot reach <code>127.0.0.1</code> on your home PC directly. A free Cloudflare Tunnel establishes an encrypted, outward tunnel from your machine to Cloudflare.
                </p>
              </div>

              {/* 3 Step Instructions */}
              <div className="space-y-3">
                <div className="text-slate-300 font-bold uppercase tracking-wider text-[11px]">
                  3 Commands to Establish the Bridge:
                </div>

                {/* Step 1 */}
                <div className="p-3.5 rounded-xl bg-cyber-950 border border-cyber-border space-y-1.5">
                  <div className="text-[11px] text-slate-400 font-bold">1. Start your local Gemma engine:</div>
                  <div className="flex items-center justify-between bg-cyber-900 p-2.5 rounded-lg border border-cyber-border/80 text-cyan-300">
                    <code>python engine/app.py</code>
                    <button
                      type="button"
                      onClick={() => handleCopyCommand("python engine/app.py", "cmd1")}
                      className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedCmd === "cmd1" ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="p-3.5 rounded-xl bg-cyber-950 border border-cyber-border space-y-1.5">
                  <div className="text-[11px] text-slate-400 font-bold">2. Start Cloudflare Tunnel in a separate terminal:</div>
                  <div className="flex items-center justify-between bg-cyber-900 p-2.5 rounded-lg border border-cyber-border/80 text-cyan-300">
                    <code>npx cloudflared tunnel --url http://127.0.0.1:8000</code>
                    <button
                      type="button"
                      onClick={() => handleCopyCommand("npx cloudflared tunnel --url http://127.0.0.1:8000", "cmd2")}
                      className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedCmd === "cmd2" ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-500 font-sans">
                    Copy the <code>https://xxxx.trycloudflare.com</code> URL it outputs.
                  </div>
                </div>

                {/* Step 3 */}
                <div className="p-3.5 rounded-xl bg-cyber-950 border border-cyber-border space-y-1.5">
                  <div className="text-[11px] text-slate-400 font-bold">3. Set Worker ENGINE_URL secret:</div>
                  <div className="flex items-center justify-between bg-cyber-900 p-2.5 rounded-lg border border-cyber-border/80 text-cyan-300">
                    <code>cd backend && npx wrangler secret put ENGINE_URL</code>
                    <button
                      type="button"
                      onClick={() => handleCopyCommand("cd backend && npx wrangler secret put ENGINE_URL", "cmd3")}
                      className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedCmd === "cmd3" ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-500 font-sans">
                    Paste the <code>https://xxxx.trycloudflare.com</code> link when prompted. Steve will connect instantly!
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="bg-cyber-900 px-6 py-3.5 border-t border-cyber-border flex items-center justify-between">
              <span className="text-[11px] text-slate-400 font-mono">
                Port: 8000 • Gemma-4-12b-it • Zero-Trust Bridge
              </span>
              <button
                type="button"
                onClick={() => setTunnelModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-500 text-cyber-950 font-bold text-xs font-mono shadow-glow-cyan cursor-pointer"
              >
                Close & Return
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
