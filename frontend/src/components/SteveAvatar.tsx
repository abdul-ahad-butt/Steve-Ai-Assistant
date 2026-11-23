import React, { useEffect, useState, useMemo } from "react";
import type { SteveEmotion } from "../lib/api";
import { Steve3DCanvas } from "./Steve3DCanvas";

export type AvatarStatus = "idle" | "listening" | "thinking" | "speaking";
export type AvatarRenderMode = "canvas-reactive" | "live-webrtc-video";
export type { SteveEmotion };

interface SteveAvatarProps {
  status: AvatarStatus;
  emotion?: SteveEmotion;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  showMoodPill?: boolean;
  viewMode?: "portrait" | "full";
  onToggleViewMode?: (mode: "portrait" | "full") => void;
  audioLevel?: number;
  renderMode?: AvatarRenderMode;
  onToggleRenderMode?: (mode: AvatarRenderMode) => void;
  showViewToggle?: boolean;
}

export const SteveAvatar: React.FC<SteveAvatarProps> = ({
  status,
  emotion = "happy",
  size = "md",
  className = "",
  showMoodPill = false,
  viewMode: controlledViewMode,
  onToggleViewMode,
  audioLevel = 0,
  renderMode: _renderMode = "canvas-reactive",
  onToggleRenderMode: _onToggleRenderMode,
  showViewToggle = true,
}) => {
  const [internalViewMode, setInternalViewMode] = useState<"portrait" | "full">("portrait");
  const currentViewMode = controlledViewMode ?? internalViewMode;

  const handleToggleView = (mode: "portrait" | "full") => {
    setInternalViewMode(mode);
    onToggleViewMode?.(mode);
  };

  const [speechPulse, setSpeechPulse] = useState(0);

  // Speaking rhythmic pulse when status === 'speaking'
  useEffect(() => {
    if (status !== "speaking") {
      setSpeechPulse(0);
      return;
    }
    let frameId: number;
    let step = 0;
    const loop = () => {
      step = (step + 1) % 360;
      setSpeechPulse(step);
      frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, [status]);

  // Effective amplitude (from Web Audio analyser if supplied, else procedural pulse)
  const speakingAmp = useMemo(() => {
    if (status !== "speaking") return 0;
    if (audioLevel > 0.05) {
      return Math.min(1, audioLevel * 1.8);
    }
    return 0.35 + 0.35 * Math.sin((speechPulse * Math.PI) / 18);
  }, [status, audioLevel, speechPulse]);

  // Dynamic Aura Glow based on State and Emotion
  const getAuraColor = () => {
    if (status === "speaking") return "rgba(0, 240, 255, 0.65)";
    if (status === "listening") return "rgba(16, 185, 129, 0.6)";
    if (status === "thinking") return "rgba(168, 85, 247, 0.6)";

    switch (emotion) {
      case "excited":
      case "happy":
        return "rgba(16, 185, 129, 0.5)";
      case "empathetic":
      case "calm":
        return "rgba(20, 184, 166, 0.45)";
      case "focused":
      case "vigilant":
        return "rgba(99, 102, 241, 0.55)";
      default:
        return "rgba(0, 240, 255, 0.4)";
    }
  };

  const getBorderColor = () => {
    if (status === "speaking") return "border-cyan-400/80 shadow-[0_0_30px_rgba(0,240,255,0.45)]";
    if (status === "listening") return "border-emerald-400/80 shadow-[0_0_30px_rgba(16,185,129,0.4)]";
    if (status === "thinking") return "border-purple-500/80 shadow-[0_0_30px_rgba(168,85,247,0.45)]";
    return "border-cyan-500/30 shadow-[0_0_20px_rgba(6,182,212,0.18)]";
  };

  const getStatusText = () => {
    switch (status) {
      case "listening":
        return "LISTENING";
      case "thinking":
        return "REASONING";
      case "speaking":
        return "TRANSMITTING";
      case "idle":
      default:
        return "STANDBY";
    }
  };

  const getStatusBadgeColor = () => {
    switch (status) {
      case "listening":
        return "bg-emerald-500/20 text-emerald-300 border-emerald-500/50";
      case "thinking":
        return "bg-purple-500/20 text-purple-300 border-purple-500/50 animate-pulse";
      case "speaking":
        return "bg-cyan-500/20 text-cyan-300 border-cyan-500/50";
      case "idle":
      default:
        return "bg-slate-800/70 text-slate-400 border-slate-700/60";
    }
  };

  const getMoodPillInfo = () => {
    switch (emotion) {
      case "excited":
        return {
          icon: "🚀",
          label: "Mood: Energized & Inspired",
          badgeClass: "bg-emerald-950/70 border-emerald-500/40 text-emerald-300",
        };
      case "happy":
        return {
          icon: "😊",
          label: "Mood: Enthusiastic & Warm",
          badgeClass: "bg-cyan-950/70 border-cyan-500/40 text-cyan-300",
        };
      case "empathetic":
        return {
          icon: "🤝",
          label: "Mood: Supportive & Attentive",
          badgeClass: "bg-teal-950/70 border-teal-500/40 text-teal-300",
        };
      case "calm":
        return {
          icon: "🌿",
          label: "Mood: Reassuring & Grounded",
          badgeClass: "bg-emerald-950/60 border-emerald-600/40 text-emerald-300",
        };
      case "focused":
        return {
          icon: "🎯",
          label: "Mood: Deep Focus & Analytical",
          badgeClass: "bg-indigo-950/70 border-indigo-500/40 text-indigo-300",
        };
      case "vigilant":
        return {
          icon: "🛡️",
          label: "Mood: Vigilant & Thorough",
          badgeClass: "bg-purple-950/70 border-purple-500/40 text-purple-300",
        };
      default:
        return {
          icon: "😊",
          label: "Mood: Ready to Assist",
          badgeClass: "bg-cyan-950/70 border-cyan-500/40 text-cyan-300",
        };
    }
  };

  const mood = getMoodPillInfo();
  const isSmall = size === "sm";
  const isSpeaking = status === "speaking";

  // ── CIRCULAR COMPACT AVATAR FOR SECONDARY SURFACES (size === "sm") ──
  if (isSmall) {
    return (
      <div className={`relative flex items-center justify-center shrink-0 ${className}`}>
        {/* Ambient Glow */}
        <div
          className="absolute inset-0 rounded-full blur-sm pointer-events-none transition-all duration-300"
          style={{
            background: getAuraColor(),
            opacity: isSpeaking ? 0.9 : status === "listening" ? 0.7 : 0.35,
            transform: isSpeaking ? `scale(${1.15 + 0.15 * speakingAmp})` : "scale(1)",
          }}
        />

        {/* Circular Masked Photorealistic Render */}
        <div
          className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden border bg-[#060913] select-none ${getBorderColor()}`}
        >
          <img
            src="/steve/steve_portrait.png"
            alt="Steve Avatar"
            className="w-full h-full object-cover object-top"
          />

          {/* Listening Live Ring */}
          {status === "listening" && (
            <span className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-ping opacity-60 pointer-events-none" />
          )}

          {/* Speaking Audio Pulse Indicator */}
          {isSpeaking && (
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyber-950 animate-ping" />
          )}
        </div>
      </div>
    );
  }

  // ── FULL 3D STUDIO STAGE (md, lg, xl) ─────────────────────────────
  // Dynamic dimensions adapting to portrait vs full-body view
  const cardDimensions = {
    md:
      currentViewMode === "full"
        ? "w-60 h-72 sm:w-64 sm:h-80 rounded-3xl"
        : "w-52 h-64 sm:w-56 sm:h-68 rounded-3xl",
    lg:
      currentViewMode === "full"
        ? "w-72 h-96 sm:w-80 sm:h-[420px] md:w-96 md:h-[480px] rounded-3xl"
        : "w-64 h-80 sm:w-72 sm:h-96 md:w-80 md:h-[420px] rounded-3xl",
    xl:
      currentViewMode === "full"
        ? "w-80 h-[420px] sm:w-96 sm:h-[480px] md:w-[420px] md:h-[540px] rounded-3xl"
        : "w-72 h-96 sm:w-84 sm:h-[440px] md:w-96 md:h-[500px] rounded-3xl",
  };

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      {/* Stationary Live Camera Stage */}
      <div className="relative flex items-center justify-center">
        {/* Ambient Acoustic / Neural Halo */}
        <div
          className={`absolute -inset-2 rounded-3xl blur-2xl pointer-events-none transition-all duration-700 ${
            status === "idle" ? "opacity-35" : "opacity-80"
          }`}
          style={{
            background: `radial-gradient(circle, ${getAuraColor()} 0%, transparent 70%)`,
            transform: isSpeaking ? `scale(${1.12 + 0.18 * speakingAmp})` : "scale(1)",
          }}
        />

        {/* Main Stationary Live Video Portrait Card */}
        <div
          className={`relative overflow-hidden border bg-[#060913] select-none shadow-2xl transition-all duration-500 ${
            cardDimensions[size]
          } ${getBorderColor()}`}
        >
          {/* True 60-FPS Live-Video Talking Character Rig */}
          <Steve3DCanvas
            status={status}
            audioLevel={speakingAmp}
            emotion={emotion}
            isSpeaking={isSpeaking}
            viewMode={currentViewMode}
            onToggleViewMode={handleToggleView}
            showViewToggle={showViewToggle}
            className="w-full h-full"
          />

          {/* Speaking Live Equalizer Micro-Badge */}
          {isSpeaking && (
            <div className="absolute top-3 right-3 z-20 flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-[#060913]/90 border border-cyan-400/60 backdrop-blur-md shadow-md">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
              <div className="flex items-end space-x-0.5 h-3">
                {[0.4, 0.9, 0.6, 1.0, 0.5].map((h, i) => (
                  <span
                    key={i}
                    className="w-0.5 bg-cyan-300 rounded-full transition-all duration-75"
                    style={{
                      height: `${Math.max(3, Math.round(12 * h * (0.4 + 0.6 * speakingAmp)))}px`,
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Listening Acoustic Indicator Badge */}
          {status === "listening" && (
            <div className="absolute top-3 right-3 z-20 flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-[#060913]/90 border border-emerald-400/60 backdrop-blur-md shadow-md">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[9px] font-mono font-bold text-emerald-300">ATTENTIVE</span>
            </div>
          )}
        </div>
      </div>

      {/* Telemetry Badge & Live Mood Pill — Placed Cleanly Below Steve's Face */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 z-10 max-w-sm">
        <div
          className={`px-3 py-0.5 rounded-full text-[10px] font-mono tracking-widest border transition-all ${getStatusBadgeColor()}`}
        >
          ● STEVE: {getStatusText()}
        </div>
        {(showMoodPill || size === "lg" || size === "xl" || size === "md") && (
          <div
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono border flex items-center space-x-1 transition-all ${mood.badgeClass}`}
          >
            <span>{mood.icon}</span>
            <span>{mood.label}</span>
          </div>
        )}
      </div>
    </div>
  );
};
