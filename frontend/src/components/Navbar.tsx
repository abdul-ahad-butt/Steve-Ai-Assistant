import React, { useEffect, useCallback } from "react";
import {
  MessageSquare,
  Settings,
  Clock,
  Code2,
  Wrench,
  PhoneCall,
  Terminal,
  Globe,
  Cpu,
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
  const handleToggleHistory = useCallback(() => {
    if (activeTab !== "chat") {
      onSelectTab("chat");
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("steve:toggle-history-drawer"));
      }, 50);
    } else {
      window.dispatchEvent(new CustomEvent("steve:toggle-history-drawer"));
    }
  }, [activeTab, onSelectTab]);

  const handleVoiceRoom = useCallback(() => {
    if (onOpenVoiceRoom) {
      onOpenVoiceRoom();
    } else {
      window.dispatchEvent(new CustomEvent("steve:open-voice-modal"));
    }
  }, [onOpenVoiceRoom]);

  const handleSkillsTools = useCallback(() => {
    if (onOpenSkillsTools) {
      onOpenSkillsTools();
    } else {
      onSelectTab("skills");
    }
  }, [onOpenSkillsTools, onSelectTab]);

  const handleOpenBrowserDrawer = useCallback(() => {
    window.dispatchEvent(new CustomEvent("steve:open-browser-drawer"));
  }, []);

  const handleOpenDevicesDrawer = useCallback(() => {
    window.dispatchEvent(new CustomEvent("steve:open-devices-drawer"));
  }, []);

  // Smart TV / Remote Control / Keyboard D-Pad Arrow Navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // If focus is in input/textarea, do not intercept
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (e.key === "1" || (e.altKey && e.key === "c")) {
        onSelectTab("chat");
      } else if (e.key === "2" || (e.altKey && e.key === "b")) {
        onSelectTab("builder");
      } else if (e.key === "3" || (e.altKey && e.key === "s")) {
        handleSkillsTools();
      } else if (e.key === "4" || (e.altKey && e.key === "h")) {
        handleToggleHistory();
      } else if (e.altKey && e.key === "l") {
        handleOpenBrowserDrawer();
      } else if (e.altKey && e.key === "d") {
        handleOpenDevicesDrawer();
      } else if (e.key === "v" && !e.ctrlKey && !e.metaKey) {
        handleVoiceRoom();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onSelectTab, handleSkillsTools, handleToggleHistory, handleVoiceRoom, handleOpenBrowserDrawer, handleOpenDevicesDrawer]);

  return (
    <>
      {/* ── TOP HEADER BAR (Mobile, Tablet, Desktop & TV) ─────────────── */}
      <header className="h-14 sm:h-16 bg-[#060913]/90 backdrop-blur-xl border-b border-white/10 sticky top-0 z-30 px-3 sm:px-5 overflow-hidden w-full max-w-full flex items-center pt-safe">
        <div className="w-full max-w-7xl mx-auto flex items-center justify-between gap-2 min-w-0">
          {/* Left: Branding & Status */}
          <div className="flex items-center space-x-2 shrink-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl overflow-hidden border border-cyan-500/50 bg-[#060913] shadow-glow-cyan shrink-0 relative">
              <img
                src="/steve/steve_portrait.png"
                alt="Steve Logo"
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <span className="text-sm sm:text-base font-black tracking-wider text-white font-mono">
                  STEVE
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-glow-sm shrink-0" title="Agent Online" />
                <span className="text-[10px] font-mono text-slate-400 bg-cyber-900/90 px-2 py-0.5 rounded-full border border-cyber-border hidden xl:inline whitespace-nowrap">
                  Autonomous Engineering Agent
                </span>
              </div>
            </div>
          </div>

          {/* Center: Desktop Segmented Navigation Bar (>=1024px so split-screen/tablet never overlaps right pills) */}
          <nav className="hidden lg:flex items-center space-x-1 bg-[#090f20]/90 p-1 rounded-xl border border-white/10 shrink min-w-0 font-mono text-xs overflow-hidden">
            <button
              type="button"
              onClick={() => onSelectTab("chat")}
              className={`px-2.5 xl:px-3 py-1.5 rounded-lg font-medium transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap focus-visible:ring-2 focus-visible:ring-cyan-400 ${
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
              className={`px-2.5 xl:px-3 py-1.5 rounded-lg font-medium transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap focus-visible:ring-2 focus-visible:ring-cyan-400 ${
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
              className={`px-2 xl:px-3 py-1.5 rounded-lg font-medium transition-all flex items-center space-x-1.5 cursor-pointer whitespace-nowrap focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                activeTab === "skills"
                  ? "bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-bold shadow-glow-cyan"
                  : "text-slate-400 hover:text-white"
              }`}
              title="Manage Universal Skills & Autonomous Tools"
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">Skills & Tools</span>
              <span className="xl:hidden">Skills</span>
            </button>

            <div className="w-px h-4 bg-white/10 mx-0.5 shrink-0" />

            {/* Collapsible History Toggle */}
            <button
              type="button"
              onClick={handleToggleHistory}
              className="px-2 xl:px-2.5 py-1.5 rounded-lg font-medium transition-all flex items-center space-x-1 cursor-pointer text-slate-400 hover:text-white whitespace-nowrap focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Toggle Saved Chats & Project Vault"
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>History</span>
            </button>
          </nav>

          {/* Right Side: Dual-Brain Status Pill, Voice Room & Settings */}
          <div className="flex items-center space-x-1.5 shrink-0 min-w-0">
            {/* Live Dual-Brain Status Indicator */}
            <DualBrainStatusPills onOpenConfig={onOpenBrainConfig} />

            {/* Voice Room Trigger */}
            <button
              type="button"
              onClick={handleVoiceRoom}
              className="px-2 sm:px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600/30 to-emerald-600/30 border border-cyan-500/40 hover:border-cyan-400 text-cyan-200 font-mono text-xs flex items-center space-x-1.5 transition-all shadow-glow-cyan cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Launch 3D Voice Room (Press 'v')"
            >
              <PhoneCall className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline font-bold">Voice Room</span>
            </button>

            {/* Live Chrome Browser Drawer Trigger */}
            <button
              type="button"
              onClick={handleOpenBrowserDrawer}
              className="hidden sm:flex p-1.5 sm:p-2 rounded-xl bg-[#090f20] border border-white/10 text-cyan-300 hover:text-white hover:border-cyan-500/50 transition-colors cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Open Live Chrome Vision & QA Browser (Alt+L)"
            >
              <Globe className="w-4 h-4" />
            </button>

            {/* Plugged Devices, ADB & Software Doctor Trigger */}
            <button
              type="button"
              onClick={handleOpenDevicesDrawer}
              className="hidden sm:flex p-1.5 sm:p-2 rounded-xl bg-[#090f20] border border-white/10 text-emerald-300 hover:text-white hover:border-emerald-500/50 transition-colors cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-emerald-400"
              title="Open Devices, ADB Installer & Software Doctor Hub (Alt+D)"
            >
              <Cpu className="w-4 h-4" />
            </button>

            {/* Terminal Drawer Trigger */}
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("steve:toggle-terminal-drawer"))}
              className="hidden sm:flex p-1.5 sm:p-2 rounded-xl bg-[#090f20] border border-white/10 text-slate-400 hover:text-white hover:border-cyan-500/50 transition-colors cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Open Autonomous Agent Terminal"
            >
              <Terminal className="w-4 h-4" />
            </button>

            {/* Unified Settings Drawer Trigger */}
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-1.5 sm:p-2 rounded-xl bg-[#090f20] border border-white/10 text-slate-400 hover:text-white hover:border-cyan-500/50 transition-colors cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Open System Settings & Integration Hub"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ── MOBILE & TABLET BOTTOM NAVIGATION BAR (<1024px so split-screen/tablet never crowds header) ── */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#060913]/95 backdrop-blur-2xl border-t border-white/10 px-2 py-1.5 pb-safe flex items-center justify-around font-mono text-[10px]">
        <button
          type="button"
          onClick={() => onSelectTab("chat")}
          className={`flex-1 flex flex-col items-center py-1 rounded-xl transition-all ${
            activeTab === "chat"
              ? "text-cyan-300 font-bold"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <MessageSquare className={`w-4 h-4 mb-0.5 ${activeTab === "chat" ? "text-cyan-400" : ""}`} />
          <span>Chat</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("builder")}
          className={`flex-1 flex flex-col items-center py-1 rounded-xl transition-all ${
            activeTab === "builder"
              ? "text-cyan-300 font-bold"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Code2 className={`w-4 h-4 mb-0.5 ${activeTab === "builder" ? "text-cyan-400" : ""}`} />
          <span>Builder</span>
        </button>

        <button
          type="button"
          onClick={handleSkillsTools}
          className={`flex-1 flex flex-col items-center py-1 rounded-xl transition-all ${
            activeTab === "skills"
              ? "text-cyan-300 font-bold"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Wrench className={`w-4 h-4 mb-0.5 ${activeTab === "skills" ? "text-cyan-400" : ""}`} />
          <span>Skills</span>
        </button>

        <button
          type="button"
          onClick={handleOpenBrowserDrawer}
          className="flex-1 flex flex-col items-center py-1 rounded-xl text-cyan-300 hover:text-white transition-all focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Globe className="w-4 h-4 mb-0.5" />
          <span>Browser</span>
        </button>

        <button
          type="button"
          onClick={handleOpenDevicesDrawer}
          className="flex-1 flex flex-col items-center py-1 rounded-xl text-emerald-300 hover:text-white transition-all focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <Cpu className="w-4 h-4 mb-0.5" />
          <span>Devices</span>
        </button>

        <button
          type="button"
          onClick={handleToggleHistory}
          className="flex-1 flex flex-col items-center py-1 rounded-xl text-slate-400 hover:text-slate-200 transition-all focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Clock className="w-4 h-4 mb-0.5" />
          <span>History</span>
        </button>
      </nav>
    </>
  );
};
