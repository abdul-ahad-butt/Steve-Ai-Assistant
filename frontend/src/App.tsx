import { useState, useEffect } from "react";
import {
  Shield,
  MessageSquare,
  Send,
  Sliders,
  LogOut,
  Brain,
  BookOpen,
} from "lucide-react";
import { api } from "./lib/api";
import type { User } from "./lib/api";
import { Login } from "./components/Login";
import { ChatView } from "./components/ChatView";
import { TelegramSettings } from "./components/TelegramSettings";
import { SettingsModal } from "./components/SettingsModal";
import { MemoryTab } from "./components/MemoryTab";
import { LessonsTab } from "./components/LessonsTab";

export function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"chat" | "memory" | "lessons" | "telegram">("chat");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [autoStudyEnabled, setAutoStudyEnabled] = useState<boolean>(() => {
    return localStorage.getItem("steve_auto_study_daemon") === "true";
  });

  // Listen for auto study daemon state changes
  useEffect(() => {
    const handleToggled = (e: Event) => {
      const custom = e as CustomEvent<{ enabled: boolean }>;
      if (custom.detail && typeof custom.detail.enabled === "boolean") {
        setAutoStudyEnabled(custom.detail.enabled);
      }
    };
    window.addEventListener("steve:auto-study-toggled", handleToggled);
    return () => window.removeEventListener("steve:auto-study-toggled", handleToggled);
  }, []);

  const toggleAutoStudyDaemon = () => {
    const nextState = !autoStudyEnabled;
    setAutoStudyEnabled(nextState);
    localStorage.setItem("steve_auto_study_daemon", String(nextState));
    window.dispatchEvent(
      new CustomEvent("steve:auto-study-toggled", {
        detail: { enabled: nextState },
      })
    );
  };

  // Check auth session on load
  useEffect(() => {
    const initAuth = async () => {
      if (!api.isAuthenticated()) {
        setLoading(false);
        return;
      }

      try {
        const { user } = await api.getMe();
        setCurrentUser(user);
      } catch {
        api.clearToken();
        setCurrentUser(null);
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
          <span>CONNECTING TO STEVE CLOUDFLARE EDGE...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="w-full min-h-screen flex flex-col bg-cyber-950 text-slate-100">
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
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyber-850 border border-emerald-500/30 text-emerald-300">
                  Cloudflare Edge AI
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Emotionally Intelligent 12-Domain Autonomous Polymath & Assistant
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
            {/* Live Continuous Auto-Study Daemon Toggle */}
            <button
              type="button"
              onClick={toggleAutoStudyDaemon}
              className={`hidden md:flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono border transition-all cursor-pointer ${
                autoStudyEnabled
                  ? "bg-purple-950/70 border-purple-500/50 text-purple-200 shadow-glow-purple"
                  : "bg-cyber-900 border-cyber-border text-slate-400 hover:text-slate-200"
              }`}
              title="Toggle Autonomous Background Socratic Study Daemon"
            >
              <span className={`w-2 h-2 rounded-full ${autoStudyEnabled ? "bg-purple-400 animate-ping" : "bg-slate-600"}`} />
              <span className="font-semibold">
                Auto-Study: <span className={autoStudyEnabled ? "text-purple-300 font-bold" : "text-slate-400"}>{autoStudyEnabled ? "ON" : "OFF"}</span>
              </span>
            </button>

            {/* Clean Edge AI Active Indicator */}
            <div className="flex items-center space-x-2 px-3 py-1 rounded-full text-[11px] font-mono bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 shadow-glow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-glow-cyan" />
              <span className="font-semibold">● Steve Active (Cloudflare Edge)</span>
            </div>

            {/* Settings Trigger */}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Platform Settings & Persona"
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
      <main className="flex-1 w-full flex flex-col overflow-hidden">
        {activeTab === "chat" ? (
          <ChatView
            systemPromptOverride={systemPrompt}
            onUpdateSystemPrompt={setSystemPrompt}
          />
        ) : activeTab === "memory" ? (
          <MemoryTab />
        ) : activeTab === "lessons" ? (
          <LessonsTab />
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
    </div>
  );
}

export default App;
