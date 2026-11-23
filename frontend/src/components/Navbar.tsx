import React from "react";
import {
  MessageSquare,
  Settings,
  Clock,
  Code2,
} from "lucide-react";
import { DualBrainStatusPills } from "./ColabBrainPill";

export type NavTab = "chat" | "builder";

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSettings: () => void;
  onOpenBrainConfig?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  onOpenSettings,
  onOpenBrainConfig,
}) => {
  const handleToggleHistory = () => {
    window.dispatchEvent(new CustomEvent("steve:toggle-history-drawer"));
  };

  return (
    <header className="glass-panel border-b border-cyber-border sticky top-0 z-30 px-3 sm:px-6 py-2.5 overflow-hidden w-full max-w-full">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 min-w-0">
        {/* Logo & Clean Executive Branding (Top-Left) */}
        <div className="flex items-center space-x-2.5 shrink-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl overflow-hidden border border-cyan-500/50 bg-[#060913] shadow-glow-cyan shrink-0 relative">
            <img
              src="/steve/steve_portrait.png"
              alt="Steve Logo"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span className="text-base sm:text-lg font-black tracking-wider text-white font-mono">STEVE</span>
              <span className="text-[10px] font-mono text-slate-400 bg-cyber-900/90 px-2 py-0.5 rounded-full border border-cyber-border hidden md:inline">
                Autonomous Engineering Agent
              </span>
            </div>
          </div>
        </div>

        {/* Streamlined Primary Navigation (Center) - ONLY Chat & Builder */}
        <nav className="flex items-center space-x-1 bg-cyber-900/90 p-1 rounded-xl border border-cyber-border shrink min-w-0">
          <button
            type="button"
            onClick={() => onSelectTab("chat")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === "chat"
                ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>💬 Steve Chat</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab("builder")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === "builder"
                ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-cyber-950 shadow-glow-cyan font-semibold"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Code2 className="w-3.5 h-3.5 shrink-0" />
            <span>⚡ App & Web Builder</span>
          </button>

          {/* Collapsible History Toggle */}
          <div className="w-px h-4 bg-cyber-border mx-0.5" />
          <button
            type="button"
            onClick={handleToggleHistory}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1 cursor-pointer text-slate-400 hover:text-white whitespace-nowrap"
            title="Toggle Saved Chats & Projects"
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">🕘 History</span>
          </button>
        </nav>

        {/* Right Side: Always-Visible Dual-Brain Live Status & Unified Settings */}
        <div className="flex items-center space-x-2 shrink-0">
          {/* Dual-Brain Live Status Pill Group */}
          <DualBrainStatusPills onOpenConfig={onOpenBrainConfig} />

          {/* Unified Settings Drawer Trigger */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-400 hover:text-white hover:border-cyan-500/50 transition-colors cursor-pointer shrink-0"
            title="Settings & Systems"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
