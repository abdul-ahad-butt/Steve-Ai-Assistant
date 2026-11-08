import React from "react";
import {
  Shield,
  MessageSquare,
  Send,
  Sliders,
  LogOut,
  Brain,
  BookOpen,
  Code2,
} from "lucide-react";
import { ColabBrainPill } from "./ColabBrainPill";

export type NavTab = "chat" | "memory" | "lessons" | "builder" | "telegram";

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  autoStudyEnabled: boolean;
  onToggleAutoStudy: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  autoStudyEnabled,
  onToggleAutoStudy,
  onOpenSettings,
  onLogout,
}) => {
  return (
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
            onClick={() => onSelectTab("chat")}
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
            onClick={() => onSelectTab("memory")}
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
            onClick={() => onSelectTab("lessons")}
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
            onClick={() => onSelectTab("builder")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer ${
              activeTab === "builder"
                ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Code2 className="w-3.5 h-3.5 text-cyan-400" />
            <span>App & Web Builder</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab("telegram")}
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
            onClick={onToggleAutoStudy}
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

          {/* Live Gemma-4-12b-it 17GB Core + M2M Auto-Q&A Active Badge */}
          <div className="hidden lg:flex items-center space-x-2 px-3 py-1 rounded-full text-[11px] font-mono bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 shadow-glow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-glow-cyan" />
            <span className="font-semibold">🟢 Gemma-4-12b-it 17GB Core</span>
          </div>

          {/* Colab Brain Tunnel Dynamic Pill */}
          <ColabBrainPill />

          {/* Settings Trigger */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white transition-colors cursor-pointer"
            title="Platform Settings & Persona"
          >
            <Sliders className="w-4 h-4" />
          </button>

          {/* Logout Trigger */}
          <button
            type="button"
            onClick={onLogout}
            className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
            title="Terminate Session"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
