import { useState, useEffect, lazy, Suspense } from "react";
import { Shield } from "lucide-react";
import { api } from "./lib/api";
import type { User } from "./lib/api";
import { Login } from "./components/Login";
import { ChatView } from "./components/ChatView";
import { Navbar, type NavTab } from "./components/Navbar";
import { Ambient3DStage } from "./components/Ambient3DStage";

const ProjectBuilderTab = lazy(() =>
  import("./components/ProjectBuilderTab").then((m) => ({ default: m.ProjectBuilderTab }))
);
const SettingsModal = lazy(() =>
  import("./components/SettingsModal").then((m) => ({ default: m.SettingsModal }))
);
const SkillsToolsModal = lazy(() =>
  import("./components/SkillsToolsModal").then((m) => ({ default: m.SkillsToolsModal }))
);
const BrowserLiveDrawer = lazy(() =>
  import("./components/BrowserLiveDrawer").then((m) => ({ default: m.BrowserLiveDrawer }))
);
const DevicesDrawer = lazy(() =>
  import("./components/DevicesDrawer").then((m) => ({ default: m.DevicesDrawer }))
);
const AppInstallPage = lazy(() =>
  import("./components/AppInstallPage").then((m) => ({ default: m.AppInstallPage }))
);

export function App() {
  const publicInstallProjectId = (() => {
    try {
      if (typeof window !== "undefined" && window.location.pathname.startsWith("/install/")) {
        const raw = window.location.pathname.slice("/install/".length).split("/")[0];
        return raw ? decodeURIComponent(raw) : "";
      }
    } catch {}
    return "";
  })();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get("project") ? "builder" : "chat";
    } catch {
      return "chat";
    }
  });
  const [hasOpenedBuilder, setHasOpenedBuilder] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return Boolean(params.get("project"));
    } catch {
      return false;
    }
  });
  const [systemPrompt, setSystemPrompt] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<string>("brain");
  const [skillsToolsOpen, setSkillsToolsOpen] = useState(false);
  const [browserDrawerOpen, setBrowserDrawerOpen] = useState(false);
  const [devicesDrawerOpen, setDevicesDrawerOpen] = useState(false);
  const [activeBuilderProject, setActiveBuilderProject] = useState<{ id?: string; name?: string }>({});
  const [autoStudyEnabled, setAutoStudyEnabled] = useState<boolean>(() => {
    return localStorage.getItem("steve_auto_study_daemon") !== "false";
  });

  // Deep linking: Auto-open ?project=<id> & handle dual-slot Google OAuth popup callbacks
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const hashParams = window.location.hash
        ? new URLSearchParams(window.location.hash.replace(/^#/, ""))
        : null;
      const rawState = searchParams.get("state") || hashParams?.get("state") || "";
      const slot = rawState.startsWith("slot:") ? rawState.slice(5) : "";

      if (window.opener) {
        const accessToken = hashParams?.get("access_token") || "";
        const authCode = searchParams.get("code") || "";
        if (accessToken || authCode) {
          window.opener.postMessage(
            {
              type: "steve:google-oauth-callback",
              slot: slot || "drive_5tb_vault",
              accessToken: accessToken || undefined,
              code: authCode || undefined,
            },
            window.location.origin
          );
          if (accessToken && (!slot || slot === "drive_5tb_vault")) {
            window.opener.postMessage(
              { type: "steve:gdrive-oauth-token", accessToken },
              window.location.origin
            );
          }
          window.close();
          return;
        }
      }

      const projectId = searchParams.get("project");
      if (projectId) {
        localStorage.setItem("steve_active_project_id", projectId);
        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("steve:load-project-by-id", { detail: { projectId } })
          );
        }, 200);
      }
    } catch {}
  }, []);

  // Global Escape key listener for Smart TV / Keyboard to dismiss overlays
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSettingsOpen(false);
        setSkillsToolsOpen(false);
        setBrowserDrawerOpen(false);
        setDevicesDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, []);

  // Listen for open brain config, drive vault, browser vision & app builder events
  useEffect(() => {
    const handleOpenBrain = () => {
      setSettingsInitialTab("brain");
      setSettingsOpen(true);
    };
    const handleOpenVault = () => {
      setSettingsInitialTab("vault");
      setSettingsOpen(true);
    };
    const handleOpenBuilder = () => {
      setHasOpenedBuilder(true);
      setActiveTab("builder");
    };
    const handleOpenSkills = () => setSkillsToolsOpen(true);
    const handleOpenBrowser = () => setBrowserDrawerOpen(true);
    const handleOpenDevices = () => setDevicesDrawerOpen(true);
    const handleBuilderProjectChanged = (e: Event) => {
      const custom = e as CustomEvent<{ projectId?: string; projectName?: string }>;
      if (custom.detail) {
        setActiveBuilderProject({ id: custom.detail.projectId, name: custom.detail.projectName });
      }
    };

    window.addEventListener("steve:open-brain-config", handleOpenBrain);
    window.addEventListener("steve:open-drive-vault", handleOpenVault);
    window.addEventListener("steve:open-app-builder", handleOpenBuilder);
    window.addEventListener("steve:open-skills-tools", handleOpenSkills);
    window.addEventListener("steve:open-browser-drawer", handleOpenBrowser);
    window.addEventListener("steve:open-devices-drawer", handleOpenDevices);
    window.addEventListener("steve:builder-project-changed", handleBuilderProjectChanged);

    return () => {
      window.removeEventListener("steve:open-brain-config", handleOpenBrain);
      window.removeEventListener("steve:open-drive-vault", handleOpenVault);
      window.removeEventListener("steve:open-app-builder", handleOpenBuilder);
      window.removeEventListener("steve:open-skills-tools", handleOpenSkills);
      window.removeEventListener("steve:open-browser-drawer", handleOpenBrowser);
      window.removeEventListener("steve:open-devices-drawer", handleOpenDevices);
      window.removeEventListener("steve:builder-project-changed", handleBuilderProjectChanged);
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

  const openSettingsToTab = (tab: string) => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  };

  if (publicInstallProjectId) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-cyber-950 flex items-center justify-center text-xs font-mono text-cyan-400">
            Loading App Installer...
          </div>
        }
      >
        <AppInstallPage projectId={publicInstallProjectId} />
      </Suspense>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-cyber-950 flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-cyber-900 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-glow-cyan animate-pulse">
          <Shield className="w-6 h-6" />
        </div>
        <div className="flex items-center space-x-2 text-xs font-mono text-slate-400">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
          <span>INITIALIZING STEVE...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="relative w-full h-[100dvh] min-h-[100dvh] flex flex-col bg-cyber-950 text-slate-100 overflow-hidden">
      <Ambient3DStage intensity="subtle" />
      {/* Top Navbar — Clean Executive Layout */}
      <Navbar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === "builder") setHasOpenedBuilder(true);
          setActiveTab(tab);
        }}
        onOpenSettings={() => openSettingsToTab("brain")}
        onOpenBrainConfig={() => openSettingsToTab("brain")}
        onOpenSkillsTools={() => setSkillsToolsOpen(true)}
      />

      {/* Main Workspace Body — Both views stay mounted after activation (with pb-14 below lg for bottom nav) */}
      <main className="flex-1 w-full flex flex-col overflow-hidden pb-14 lg:pb-0">
        <div className={activeTab === "chat" ? "flex-1 w-full flex flex-col overflow-hidden" : "hidden"}>
          <ChatView
            systemPromptOverride={systemPrompt}
            onUpdateSystemPrompt={setSystemPrompt}
          />
        </div>
        <div className={activeTab === "builder" ? "flex-1 w-full flex flex-col overflow-hidden" : "hidden"}>
          {hasOpenedBuilder && (
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center text-xs font-mono text-cyan-400">
                  Loading Autonomous App Builder...
                </div>
              }
            >
              <ProjectBuilderTab />
            </Suspense>
          )}
        </div>
      </main>

      <Suspense fallback={null}>
        {skillsToolsOpen && (
          <SkillsToolsModal
            isOpen={skillsToolsOpen}
            onClose={() => setSkillsToolsOpen(false)}
            onOpenAppBuilder={() => {
              setSkillsToolsOpen(false);
              setHasOpenedBuilder(true);
              setActiveTab("builder");
            }}
          />
        )}

        {settingsOpen && (
          <SettingsModal
            isOpen={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            currentUser={currentUser}
            onLogout={handleLogout}
            systemPrompt={systemPrompt}
            onSaveSystemPrompt={setSystemPrompt}
            autoStudyEnabled={autoStudyEnabled}
            onToggleAutoStudy={toggleAutoStudyDaemon}
            initialTab={settingsInitialTab}
          />
        )}

        {browserDrawerOpen && (
          <BrowserLiveDrawer
            isOpen={browserDrawerOpen}
            onClose={() => setBrowserDrawerOpen(false)}
          />
        )}

        {devicesDrawerOpen && (
          <DevicesDrawer
            isOpen={devicesDrawerOpen}
            onClose={() => setDevicesDrawerOpen(false)}
            activeProjectId={activeBuilderProject.id}
            activeProjectName={activeBuilderProject.name}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
