import React from "react";
import {
  MessageSquare,
  Settings,
  Clock,
  Code2,
  Wrench,
  PhoneCall,
} from "lucide-react";
import { DualBrainStatusPills } from "./ColabBrainPill";

export type NavTab = "chat" | "builder" | "skills";

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSettings: () => void;
  onOpenBrainConfig?: () => void;
  onOpenVoiceRoom?: () => void;
  onOpenSkillsTools?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  onOpenSettings,
  onOpenBrainConfig,
  onOpenVoiceRoom,
  onOpenSkillsTools,
}) => {
  const handleToggleHistory = () => {
    if (activeTab !== "chat") {
      onSelectTab("chat");
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("steve:toggle-history-drawer"));
      }, 50);
    } else {
      window.dispatchEvent(new CustomEvent("steve:toggle-history-drawer"));
    }
  };

  const handleVoiceRoom = () => {
    if (onOpenVoiceRoom) {
      onOpenVoiceRoom();
    } else {
      window.dispatchEvent(new CustomEvent("steve:open-voice-modal"));
    }
  };

  const handleSkillsTools = () => {
    if (onOpenSkillsTools) {
      onOpenSkillsTools();
    } else {
      onSelectTab("skills");
    }
  };

  return (
    <header className="h-16 bg-[#060913]/90 backdrop-blur-xl border-b border-white/10 sticky top-0 z-30 px-3 sm:px-6 overflow-hidden w-full max-w-full flex items-center">
      <div className="w-full max-w-7xl mx-auto flex items-center justify-between gap-2 min-w-0">
        {/* Left: Clean Executive Branding & Status */}
        <div className="flex items-center space-x-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl overflow-hidden border border-cyan-500/50 bg-[#060913] shadow-glow-cyan shrink-0 relative">
            <img
              src="/steve/steve_portrait.png"
              alt="Steve Logo"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span className="text-base sm:text-lg font-black tracking-wider text-white font-mono">
                STEVE
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-glow-sm" title="Agent Online" />
              <span className="text-[10px] font-mono text-slate-400 bg-cyber-900/90 px-2 py-0.5 rounded-full border border-cyber-border hidden md:inline">
                Autonomous Engineering Agent
              </span>
            </div>
          </div>
        </div>

        {/* Center: Segmented Navigation Pill (4 clean tabs: Chat, App Builder, Skills & Tools, History) */}
        <nav className="flex items-center space-x-1 bg-[#090f20]/90 p-1 rounded-xl border border-white/10 shrink min-w-0 font-mono text-xs">
          <button
            type="button"
            onClick={() => onSelectTab("chat")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === "chat"
                ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-bold shadow-glow-cyan"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Chat</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab("builder")}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === "builder"
                ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-bold shadow-glow-cyan"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Code2 className="w-3.5 h-3.5 shrink-0" />
            <span>App Builder</span>
          </button>

          <button
            type="button"
            onClick={handleSkillsTools}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
              activeTab === "skills"
                ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-bold shadow-glow-cyan"
                : "text-slate-400 hover:text-white"
            }`}
            title="Manage Universal Skills & Autonomous Tools"
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Skills & Tools</span>
            <span className="sm:hidden">Skills</span>
          </button>

          <div className="w-px h-4 bg-white/10 mx-0.5" />

          {/* Collapsible History Toggle */}
          <button
            type="button"
            onClick={handleToggleHistory}
            className="px-2.5 py-1.5 rounded-lg font-medium transition-all flex items-center space-x-1 cursor-pointer text-slate-400 hover:text-white whitespace-nowrap"
            title="Toggle Saved Chats & Project Vault"
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden md:inline">History</span>
          </button>
        </nav>

        {/* Right Side: Dual-Brain Pill, Voice Room, Settings */}
        <div className="flex items-center space-x-2 shrink-0">
          {/* Compact Dual-Brain Status Pill */}
          <DualBrainStatusPills onOpenConfig={onOpenBrainConfig} />

          {/* Voice Room Trigger */}
          <button
            type="button"
            onClick={handleVoiceRoom}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600/30 to-emerald-600/30 border border-cyan-500/40 hover:border-cyan-400 text-cyan-200 font-mono text-xs flex items-center space-x-1.5 transition-all shadow-glow-cyan cursor-pointer shrink-0"
            title="Launch 3D Voice Room"
          >
            <PhoneCall className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline font-bold">Voice Room</span>
          </button>

          {/* Unified Settings Drawer Trigger */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-2 rounded-xl bg-[#090f20] border border-white/10 text-slate-400 hover:text-white hover:border-cyan-500/50 transition-colors cursor-pointer shrink-0"
            title="Settings & Tuning"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
