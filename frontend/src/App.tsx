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
import { TunnelModal } from "./components/TunnelModal";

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

  const checkEngineHealth = async () => {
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
    }
  };

  useEffect(() => {
    checkEngineHealth();
    // Live ping: every 5s when offline for rapid detection, 15s when online
    const pollInterval = engineHealth?.status === "online" ? 15000 : 5000;
    const interval = setInterval(checkEngineHealth, pollInterval);
    return () => clearInterval(interval);
  }, [engineHealth?.status]);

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
            onEngineHealthChange={setEngineHealth}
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
      <TunnelModal
        isOpen={tunnelModalOpen}
        onClose={() => setTunnelModalOpen(false)}
        engineHealth={engineHealth}
        onHealthUpdate={(health) => setEngineHealth(health)}
      />
    </div>
  );
}

export default App;
