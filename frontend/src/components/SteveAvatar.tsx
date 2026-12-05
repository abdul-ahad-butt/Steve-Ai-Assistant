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
  showMoodPill: _showMoodPill = false,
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
  // Dynamic dimensions adapting to portrait vs full-body view with explicit locked sizing (never collapses)
  const cardDimensions = {
    md:
      currentViewMode === "full"
        ? "w-[240px] h-[300px] sm:w-[260px] sm:h-[320px] rounded-2xl shrink-0"
        : "w-[240px] h-[240px] sm:w-[260px] sm:h-[260px] rounded-2xl shrink-0",
    lg:
      currentViewMode === "full"
        ? "w-[320px] h-[380px] sm:w-[360px] sm:h-[420px] rounded-2xl shrink-0"
        : "w-[320px] h-[320px] sm:w-[360px] sm:h-[360px] rounded-2xl shrink-0",
    xl:
      currentViewMode === "full"
        ? "w-[340px] h-[440px] sm:w-[400px] sm:h-[500px] rounded-2xl shrink-0"
        : "w-[340px] h-[340px] sm:w-[400px] sm:h-[400px] rounded-2xl shrink-0",
  };

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      {/* Stationary Live Camera Stage */}
      <div className="relative flex items-center justify-center group">
        {/* Ambient Acoustic / Neural Halo */}
        <div
          className={`absolute -inset-3 rounded-3xl blur-2xl pointer-events-none transition-all duration-500 ${
            status === "idle" ? "opacity-40 group-hover:opacity-60" : "opacity-85"
          }`}
          style={{
            background: `radial-gradient(circle, ${getAuraColor()} 0%, transparent 72%)`,
            transform: isSpeaking ? `scale(${1.12 + 0.18 * speakingAmp})` : "scale(1)",
          }}
        />

        {/* Volumetric Outer Orbital Ring */}
        <div
          aria-hidden="true"
          className={`absolute -inset-1 rounded-[20px] pointer-events-none border transition-all duration-500 ${
            status === "speaking"
              ? "border-cyan-400/55 shadow-[0_0_24px_rgba(6,182,212,0.35)]"
              : status === "listening"
              ? "border-emerald-400/55 shadow-[0_0_24px_rgba(16,185,129,0.3)]"
              : status === "thinking"
              ? "border-purple-400/55 animate-pulse"
              : "border-white/10"
          }`}
          style={{
            transform: isSpeaking ? `scale(${1.01 + 0.03 * speakingAmp})` : "scale(1)",
          }}
        />

        {/* Main Stationary Live Video Portrait Card */}
        <div
          className={`relative overflow-hidden border bg-[#060913]/95 backdrop-blur-xl select-none shadow-2xl transition-all duration-500 ${
            cardDimensions[size]
          } ${getBorderColor()}`}
          style={{
            willChange: "transform",
            transform: isSpeaking
              ? `perspective(900px) translateY(${-2 - speakingAmp * 2}px)`
              : "perspective(900px) translateY(0px)",
          }}
        >
          {/* True 60-FPS Live-Video Talking Character Rig */}
          <Steve3DCanvas
            status={status}
            audioLevel={speakingAmp}
            emotion={emotion}
            isSpeaking={isSpeaking}
            viewMode={currentViewMode}
            onToggleViewMode={handleToggleView}
            showViewToggle={false}
            className="w-full h-full"
          />

          {/* Speaking Live Equalizer Micro-Badge */}
          {isSpeaking && (
            <div className="absolute top-2.5 right-2.5 z-20 flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-[#060913]/90 border border-cyan-400/60 backdrop-blur-md shadow-md">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
              <div className="flex items-end space-x-0.5 h-2.5">
                {[0.4, 0.9, 0.6, 1.0, 0.5].map((h, i) => (
                  <span
                    key={i}
                    className="w-0.5 bg-cyan-300 rounded-full transition-all duration-75"
                    style={{
                      height: `${Math.max(3, Math.round(10 * h * (0.4 + 0.6 * speakingAmp)))}px`,
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Listening Acoustic Indicator Badge */}
          {status === "listening" && (
            <div className="absolute top-2.5 right-2.5 z-20 flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-[#060913]/90 border border-emerald-400/60 backdrop-blur-md shadow-md">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[9px] font-mono font-bold text-emerald-300">ATTENTIVE</span>
            </div>
          )}
        </div>
      </div>

      {/* ── View Switcher Pill — Placed Cleanly JUST BELOW Steve's avatar frame on a single line ── */}
      {showViewToggle && (
        <div className="mt-2 flex items-center p-0.5 rounded-full bg-[#060913]/90 border border-white/10 backdrop-blur-md shadow-md z-10 whitespace-nowrap flex-nowrap shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleView("portrait");
            }}
            className={`px-3 py-0.5 rounded-full text-[10px] font-mono tracking-wide font-medium transition-all duration-200 cursor-pointer whitespace-nowrap ${
              currentViewMode === "portrait"
                ? "bg-gradient-to-r from-cyan-500/40 to-emerald-500/40 text-cyan-200 border border-cyan-400/50 shadow-sm"
                : "text-slate-400 hover:text-white border border-transparent"
            }`}
          >
            Portrait
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleView("full");
            }}
            className={`px-3 py-0.5 rounded-full text-[10px] font-mono tracking-wide font-medium transition-all duration-200 cursor-pointer whitespace-nowrap ${
              currentViewMode === "full"
                ? "bg-gradient-to-r from-cyan-500/40 to-emerald-500/40 text-emerald-200 border border-emerald-400/50 shadow-sm"
                : "text-slate-400 hover:text-white border border-transparent"
            }`}
          >
            Full Body
          </button>
        </div>
      )}

      {/* Subtle single status line replacing redundant badges */}
      <div className="mt-1.5 flex items-center justify-center space-x-1.5 text-[11px] font-mono text-slate-400">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-glow-sm" />
        <span>Standing by • All 14 Skills & Tools Active</span>
      </div>
    </div>
  );
};
