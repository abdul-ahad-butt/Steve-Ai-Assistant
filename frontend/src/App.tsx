import { useState, useEffect } from "react";
import { Shield } from "lucide-react";
import { api } from "./lib/api";
import type { User } from "./lib/api";
import { Login } from "./components/Login";
import { ChatView } from "./components/ChatView";
import { TelegramSettings } from "./components/TelegramSettings";
import { SettingsModal } from "./components/SettingsModal";
import { BrainConfigModal } from "./components/BrainConfigModal";
import { DriveVaultModal } from "./components/DriveVaultModal";
import { MemoryTab } from "./components/MemoryTab";
import { LessonsTab } from "./components/LessonsTab";
import { ProjectBuilderTab } from "./components/ProjectBuilderTab";
import { Navbar, type NavTab } from "./components/Navbar";

export function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>("chat");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [brainConfigOpen, setBrainConfigOpen] = useState(false);
  const [driveVaultOpen, setDriveVaultOpen] = useState(false);
  const [autoStudyEnabled, setAutoStudyEnabled] = useState<boolean>(() => {
    return localStorage.getItem("steve_auto_study_daemon") !== "false";
  });

  // Listen for open brain config & drive vault modal events
  useEffect(() => {
    const handleOpenBrain = () => setBrainConfigOpen(true);
    const handleOpenVault = () => setDriveVaultOpen(true);
    window.addEventListener("steve:open-brain-config", handleOpenBrain);
    window.addEventListener("steve:open-drive-vault", handleOpenVault);
    return () => {
      window.removeEventListener("steve:open-brain-config", handleOpenBrain);
      window.removeEventListener("steve:open-drive-vault", handleOpenVault);
    };
  }, []);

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
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        autoStudyEnabled={autoStudyEnabled}
        onToggleAutoStudy={toggleAutoStudyDaemon}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenBrainConfig={() => setBrainConfigOpen(true)}
        onOpenDriveVault={() => setDriveVaultOpen(true)}
        onLogout={handleLogout}
      />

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
        ) : activeTab === "builder" ? (
          <ProjectBuilderTab />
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

      {/* Brain Endpoint Manager Modal */}
      <BrainConfigModal
        isOpen={brainConfigOpen}
        onClose={() => setBrainConfigOpen(false)}
      />

      {/* 5TB Google Drive Storage Vault Modal */}
      <DriveVaultModal
        isOpen={driveVaultOpen}
        onClose={() => setDriveVaultOpen(false)}
      />
    </div>
  );
}

export default App;
