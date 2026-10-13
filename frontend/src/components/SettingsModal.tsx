import { useState, useEffect } from "react";
import { X, Shield, Cpu, Key, LogOut, CheckCircle, Server, Activity, Globe, GraduationCap, Volume2, Play } from "lucide-react";
import { api } from "../lib/api";
import type { HealthResponse, User } from "../lib/api";
import { speakAsSteve, type VoiceProfile } from "../hooks/useVoice";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onLogout: () => void;
  systemPrompt: string;
  onSaveSystemPrompt: (prompt: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onLogout,
  systemPrompt,
  onSaveSystemPrompt,
}) => {
  const [localPrompt, setLocalPrompt] = useState(systemPrompt);
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [saved, setSaved] = useState(false);
  const [webAccess, setWebAccess] = useState<boolean>(() => {
    const stored = localStorage.getItem("steve_web_access");
    return stored !== null ? stored === "true" : true; // Default ON
  });
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile>(() => {
    return (localStorage.getItem("steve_voice_profile") as VoiceProfile) || "natural_male";
  });

  // AI Mentor & Knowledge Distillation Network
  const [mentorDistillEnabled, setMentorDistillEnabled] = useState<boolean>(() => {
    const stored = localStorage.getItem("steve_mentor_distill_enabled");
    return stored !== null ? stored === "true" : true; // Default ON
  });
  const [distillOnlyLocal, setDistillOnlyLocal] = useState<boolean>(() => {
    return localStorage.getItem("steve_distill_only_local") === "true"; // Default OFF so cloud reasoning is active
  });
  const [geminiKey, setGeminiKey] = useState<string>(() => {
    return (
      localStorage.getItem("steve_gemini_key") ||
      localStorage.getItem("steve_gemini_api_key") ||
      ""
    );
  });
  const [claudeKey, setClaudeKey] = useState<string>(() => {
    return (
      localStorage.getItem("steve_claude_key") ||
      localStorage.getItem("steve_claude_api_key") ||
      localStorage.getItem("steve_anthropic_api_key") ||
      ""
    );
  });
  const [openAiKey, setOpenAiKey] = useState<string>(() => {
    return (
      localStorage.getItem("steve_openai_key") ||
      localStorage.getItem("steve_openai_api_key") ||
      ""
    );
  });
  const [deepseekKey, setDeepseekKey] = useState<string>(() => {
    return (
      localStorage.getItem("steve_deepseek_key") ||
      localStorage.getItem("steve_deepseek_api_key") ||
      ""
    );
  });
  const [apiUrl, setApiUrlState] = useState<string>(() => api.getApiUrl());

  useEffect(() => {
    setLocalPrompt(systemPrompt);
  }, [systemPrompt]);

  useEffect(() => {
    if (isOpen) {
      api.getHealth()
        .then((res) => setHealthData(res))
        .catch(() => null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    onSaveSystemPrompt(localPrompt);
    api.setApiUrl(apiUrl.trim());

    // Save Mentor Keys
    api.setMentorKeys({
      geminiApiKey: geminiKey,
      claudeApiKey: claudeKey,
      openAiApiKey: openAiKey,
      deepseekApiKey: deepseekKey,
    });
    localStorage.setItem("steve_gemini_key", geminiKey.trim());
    localStorage.setItem("steve_gemini_api_key", geminiKey.trim());
    localStorage.setItem("steve_claude_key", claudeKey.trim());
    localStorage.setItem("steve_claude_api_key", claudeKey.trim());
    localStorage.setItem("steve_anthropic_api_key", claudeKey.trim());
    localStorage.setItem("steve_openai_key", openAiKey.trim());
    localStorage.setItem("steve_openai_api_key", openAiKey.trim());
    localStorage.setItem("steve_deepseek_key", deepseekKey.trim());
    localStorage.setItem("steve_deepseek_api_key", deepseekKey.trim());
    localStorage.setItem("steve_mentor_distill_enabled", String(mentorDistillEnabled));
    localStorage.setItem("steve_distill_only_local", String(distillOnlyLocal));
    localStorage.setItem("steve_voice_profile", voiceProfile);

    window.dispatchEvent(
      new CustomEvent("steve:voice-profile-changed", {
        detail: voiceProfile,
      })
    );

    window.dispatchEvent(
      new CustomEvent("steve:mentor-keys-changed", {
        detail: {
          geminiApiKey: geminiKey.trim(),
          claudeApiKey: claudeKey.trim(),
          openAiApiKey: openAiKey.trim(),
          deepseekApiKey: deepseekKey.trim(),
          distillOnlyLocal,
        },
      })
    );
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="glass-panel w-full max-w-2xl rounded-2xl border border-cyber-border shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-cyber-900/90 px-6 py-4 border-b border-cyber-border flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Shield className="w-5 h-5 text-cyan-400" />
            <h2 className="text-base font-bold text-white">Steve Security & Platform Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-cyber-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Active Session Info */}
          <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-950 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Key className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-mono text-slate-400">Authenticated Session</div>
                <div className="text-sm font-semibold text-white">
                  {currentUser?.username || "steve_admin"} ({currentUser?.role || "admin"})
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Terminate Session</span>
            </button>
          </div>

          {/* Web Access Toggle */}
          <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                  webAccess ? "bg-cyan-950/80 border-cyan-500/40 text-cyan-400" : "bg-slate-900 border-slate-700 text-slate-500"
                }`}
              >
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white flex items-center space-x-2">
                  <span>Web Access</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                      webAccess
                        ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                        : "bg-slate-800 text-slate-400 border-slate-700"
                    }`}
                  >
                    {webAccess ? "ACTIVE (SEARCH + READ)" : "DISABLED (OFFLINE)"}
                  </span>
                </div>
                <div className="text-xs text-slate-400">
                  Enables Steve to search Google and fetch readable web documents with SSRF security guards.
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !webAccess;
                setWebAccess(next);
                localStorage.setItem("steve_web_access", String(next));
                window.dispatchEvent(new CustomEvent("steve:web-access-changed", { detail: next }));
              }}
              className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                webAccess ? "bg-cyan-500" : "bg-slate-700"
              }`}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                  webAccess ? "translate-x-6" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {/* Steve Male Voice Profile Selector */}
          <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-950/80 border border-cyan-500/40 text-cyan-400 flex items-center justify-center">
                  <Volume2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white flex items-center space-x-2">
                    <span>Steve Voice Profile</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono border bg-cyan-500/10 text-cyan-300 border-cyan-500/30">
                      MALE ENGINE LOCKED
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Acoustics calibrated for calm, crisp, authoritative male speech synthesis.
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  speakAsSteve(
                    "Greetings. This is Steve, operating on your calibrated male voice engine.",
                    undefined,
                    undefined,
                    voiceProfile
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer"
                title="Test Steve's Voice Output"
              >
                <Play className="w-3.5 h-3.5 fill-cyan-400" />
                <span>Test Voice</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 font-mono text-xs">
              {[
                { id: "natural_male", label: "Natural Male Neural", desc: "Edge Guy/Ryan / Google Natural (Crisp & Calm)" },
                { id: "deep_male", label: "Deep Male Engine", desc: "Lower pitch resonance (0.82) / Authoritative" },
                { id: "british_male", label: "British Male", desc: "Daniel / Oliver / BBC English Cadence" },
                { id: "system_male", label: "System Male Engine", desc: "Alex / Fred / Local OS Male Driver" },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setVoiceProfile(item.id as VoiceProfile)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    voiceProfile === item.id
                      ? "bg-cyan-950/60 border-cyan-500/60 text-white shadow-glow-cyan"
                      : "bg-cyber-950/60 border-cyber-border text-slate-400 hover:text-slate-200 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-200">{item.label}</span>
                    {voiceProfile === item.id && (
                      <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 font-sans">{item.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* AI Mentor & Knowledge Distillation Network */}
          <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                    mentorDistillEnabled
                      ? "bg-purple-950/80 border-purple-500/40 text-purple-400"
                      : "bg-slate-900 border-slate-700 text-slate-500"
                  }`}
                >
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white flex items-center space-x-2">
                    <span>AI Teacher & Knowledge Ingestion Network</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                        mentorDistillEnabled
                          ? "bg-purple-500/10 text-purple-300 border-purple-500/30"
                          : "bg-slate-800 text-slate-400 border-slate-700"
                      }`}
                    >
                      {mentorDistillEnabled ? "TEACHER APIS ACTIVE" : "OFFLINE"}
                    </span>
                  </div>
                  <div className="text-xs text-purple-300/90 mt-0.5">
                    These models are used solely as mentors to research, synthesize, and train Steve. Steve answers all your chats using his own local engine.
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMentorDistillEnabled(!mentorDistillEnabled)}
                className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                  mentorDistillEnabled ? "bg-purple-500" : "bg-slate-700"
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                    mentorDistillEnabled ? "translate-x-6" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {mentorDistillEnabled && (
              <div className="space-y-4 pt-2 border-t border-cyber-border/60 font-mono text-xs">
                {/* Local Distillation Shield Toggle */}
                <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-500/30 flex items-center justify-between">
                  <div className="flex items-center space-x-2.5">
                    <Shield className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    <div>
                      <div className="text-[11px] font-bold text-emerald-300">
                        Prioritize Local Engine (Auto-fallback to Gemini Edge)
                      </div>
                      <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                        When local engine is running, answers directly via Gemma-4-12b-it. Seamlessly uses Google Gemini when local engine is offline.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={distillOnlyLocal}
                    onChange={(e) => setDistillOnlyLocal(e.target.checked)}
                    className="w-4 h-4 rounded border-emerald-500/40 text-emerald-500 focus:ring-0 cursor-pointer"
                  />
                </div>

                {/* Teacher Models Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 mb-1 flex items-center justify-between">
                      <span>Google Gemini API Key:</span>
                      <span className="text-[10px] text-slate-500 font-sans">gemini-2.0-flash</span>
                    </label>
                    <input
                      type="password"
                      value={geminiKey}
                      onChange={(e) => setGeminiKey(e.target.value)}
                      placeholder="AIzaSy..."
                      className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-400/60"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 mb-1 flex items-center justify-between">
                      <span>Anthropic Claude API Key:</span>
                      <span className="text-[10px] text-slate-500 font-sans">claude-3-5-sonnet</span>
                    </label>
                    <input
                      type="password"
                      value={claudeKey}
                      onChange={(e) => setClaudeKey(e.target.value)}
                      placeholder="sk-ant-api03-..."
                      className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-400/60"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 mb-1 flex items-center justify-between">
                      <span>OpenAI API Key:</span>
                      <span className="text-[10px] text-slate-500 font-sans">gpt-4o / 4o-mini</span>
                    </label>
                    <input
                      type="password"
                      value={openAiKey}
                      onChange={(e) => setOpenAiKey(e.target.value)}
                      placeholder="sk-proj-..."
                      className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-400/60"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 mb-1 flex items-center justify-between">
                      <span>DeepSeek API Key:</span>
                      <span className="text-[10px] text-slate-500 font-sans">deepseek-chat / reasoner</span>
                    </label>
                    <input
                      type="password"
                      value={deepseekKey}
                      onChange={(e) => setDeepseekKey(e.target.value)}
                      placeholder="sk-..."
                      className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-400/60"
                    />
                  </div>
                </div>

                <div className="text-[11px] text-cyan-300 font-mono bg-cyan-950/40 p-2.5 rounded-lg border border-cyan-500/30 leading-relaxed flex items-start space-x-2">
                  <Shield className="w-3.5 h-3.5 text-cyan-400 mt-0.5 flex-shrink-0" />
                  <span>
                    <strong>Teacher Distillation Policy:</strong> These models are used solely as mentors to research, synthesize, and train Steve. Steve answers all your chats using his own local engine.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Cloudflare Worker / API Endpoint Configuration */}
          <div className="p-4 rounded-xl bg-cyber-900 border border-cyber-border space-y-3">
            <div className="flex items-center space-x-2.5">
              <Server className="w-4 h-4 text-cyan-400" />
              <div className="text-xs font-mono text-slate-300 uppercase tracking-wider font-bold">
                Cloudflare Worker / Edge API Route
              </div>
            </div>
            <div>
              <input
                type="text"
                value={apiUrl}
                onChange={(e) => setApiUrlState(e.target.value)}
                placeholder="Leave blank for relative /api or enter https://your-worker.workers.dev"
                className="glass-input w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Leave empty to use automatic Cloudflare Pages proxy (/api), or specify your deployed Cloudflare Worker URL.
              </p>
            </div>
          </div>

          {/* Engine Telemetry */}
          <div className="space-y-3">
            <h3 className="text-xs font-mono text-slate-300 uppercase tracking-wider flex items-center space-x-2">
              <Server className="w-4 h-4 text-cyan-400" />
              <span>Edge & Engine Telemetry</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
              <div className="p-3 rounded-xl bg-cyber-900/80 border border-cyber-border">
                <span className="text-slate-500 block mb-1">Worker Service:</span>
                <span className="text-emerald-400 flex items-center space-x-1.5">
                  <Activity className="w-3.5 h-3.5" />
                  <span>{healthData?.service || "Steve Edge Backend"}</span>
                </span>
              </div>
              <div className="p-3 rounded-xl bg-cyber-900/80 border border-cyber-border">
                <span className="text-slate-500 block mb-1">Local Inference Gateway:</span>
                <span className="text-cyan-300 break-all">
                  {healthData?.engineGateway || "http://127.0.0.1:8000"}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-cyber-900/80 border border-cyber-border">
                <span className="text-slate-500 block mb-1">Inference Engine:</span>
                <span className="text-purple-400 flex items-center space-x-1.5">
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{healthData?.model || "Gemma-4-12b-it"}</span>
                </span>
              </div>
              <div className="p-3 rounded-xl bg-cyber-900/80 border border-cyber-border">
                <span className="text-slate-500 block mb-1">Security Standard:</span>
                <span className="text-slate-300">Web Crypto PBKDF2 + HMAC</span>
              </div>
            </div>
          </div>

          {/* System Prompt Override */}
          <div className="space-y-2">
            <label className="block text-xs font-mono text-slate-300 uppercase tracking-wider">
              Steve Core Directive Override
            </label>
            <textarea
              value={localPrompt}
              onChange={(e) => setLocalPrompt(e.target.value)}
              placeholder="Leave blank to use default directive..."
              rows={4}
              className="glass-input w-full p-3 rounded-xl text-xs font-mono text-slate-200 placeholder-slate-600 resize-none"
            />
            <p className="text-[11px] text-slate-500">
              Overrides Steve's operational instructions across both the Web Chat and Telegram Bot interfaces.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-cyber-900 px-6 py-3.5 border-t border-cyber-border flex items-center justify-between">
          <div className="text-xs text-slate-500 font-mono">
            {saved ? (
              <span className="text-emerald-400 flex items-center space-x-1">
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Directive Saved & Active</span>
              </span>
            ) : (
              <span>Session encrypted via signed JWT</span>
            )}
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-cyber-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-cyber-950 font-medium text-xs shadow-glow-cyan transition-all cursor-pointer"
            >
              Apply Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
