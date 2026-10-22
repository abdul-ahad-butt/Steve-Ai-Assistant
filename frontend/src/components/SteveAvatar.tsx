import React, { useEffect, useState, useMemo } from "react";
import type { SteveEmotion } from "../lib/api";
import { Steve3DCanvas } from "./Steve3DCanvas";

export type AvatarStatus = "idle" | "listening" | "thinking" | "speaking";
export type { SteveEmotion };

interface SteveAvatarProps {
  status: AvatarStatus;
  emotion?: SteveEmotion;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  showMoodPill?: boolean;
  viewMode?: "portrait" | "full";
  audioLevel?: number;
}

export const SteveAvatar: React.FC<SteveAvatarProps> = ({
  status,
  emotion = "happy",
  size = "md",
  className = "",
  showMoodPill = false,
  viewMode: _viewMode = "portrait",
  audioLevel = 0,
}) => {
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
    if (status === "speaking") return "border-cyan-400/80 shadow-[0_0_25px_rgba(0,240,255,0.45)]";
    if (status === "listening") return "border-emerald-400/80 shadow-[0_0_25px_rgba(16,185,129,0.4)]";
    if (status === "thinking") return "border-purple-500/80 shadow-[0_0_25px_rgba(168,85,247,0.45)]";
    return "border-[#1e2e4a]/70 shadow-[0_0_15px_rgba(0,240,255,0.15)]";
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

  // Dimensions based on size
  const cardDimensions = {
    sm: "w-10 h-10 rounded-full",
    md: "w-24 h-28 sm:w-28 sm:h-32 rounded-2xl",
    lg: "w-56 h-72 sm:w-64 sm:h-80 md:w-72 md:h-96 rounded-3xl",
    xl: "w-72 h-96 sm:w-80 sm:h-[420px] rounded-3xl",
  };

  // Background size to isolate one panel from the 3-panel turnaround image (300% width)
  // In portrait view, zoom in on Steve's upper body / head
  const isSmall = size === "sm";

  const isThinking = status === "thinking";
  const isSpeaking = status === "speaking";

  // 3D Transform values
  const transformStyle: React.CSSProperties = {
    perspective: "1000px",
    transformStyle: "preserve-3d",
  };

  // 3D Card rotation
  const cardTransform = isThinking
    ? "rotateY(-18deg) rotateX(3deg) scale(1.02)"
    : isSpeaking
    ? `translateY(${Math.round(-2 * speakingAmp)}px) scale(${1 + 0.015 * speakingAmp}) rotateY(0deg)`
    : "rotateY(0deg) rotateX(0deg) scale(1)";

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      {/* 3D Perspective Stage Wrapper */}
      <div
        className="relative flex items-center justify-center transition-all duration-700"
        style={transformStyle}
      >
        {/* Ambient Acoustic / Neural Halo */}
        <div
          className={`absolute inset-0 rounded-full blur-xl pointer-events-none transition-all duration-700 ${
            status === "idle" ? "opacity-30" : "opacity-75"
          }`}
          style={{
            background: `radial-gradient(circle, ${getAuraColor()} 0%, transparent 70%)`,
            transform: isSpeaking ? `scale(${1.15 + 0.25 * speakingAmp})` : "scale(1)",
          }}
        />

        {/* Orbiting Synaptic Ring during Thinking State */}
        {isThinking && (
          <div
            className="absolute -inset-3 sm:-inset-4 rounded-full border-2 border-dashed border-purple-400/50 animate-spin pointer-events-none z-20"
            style={{ animationDuration: "10s" }}
          />
        )}

        {/* Main 3D Human Character Card */}
        <div
          className={`relative overflow-hidden border bg-[#050b14] transition-all duration-500 ease-out select-none shadow-2xl ${
            cardDimensions[size]
          } ${getBorderColor()}`}
          style={{
            transform: cardTransform,
            transformStyle: "preserve-3d",
          }}
        >
          {isSmall ? (
            /* Compact Circular Avatar for sm size */
            <div
              className="w-full h-full rounded-full overflow-hidden relative bg-cyber-900 flex items-center justify-center border border-cyan-500/40"
              style={{
                backgroundImage: "url(/steve/steve-character.jpg)",
                backgroundSize: "360% auto",
                backgroundPosition: "16.5% 12%",
                backgroundRepeat: "no-repeat",
              }}
            >
              <div className="absolute inset-0 bg-cyan-950/20 pointer-events-none" />
            </div>
          ) : (
            /* True 60-FPS 3D WebGL / Canvas Talking Character Rig (No White Box!) */
            <Steve3DCanvas
              status={status}
              audioLevel={speakingAmp}
              emotion={emotion}
              className="w-full h-full"
              interactive={true}
            />
          )}

          {/* Speaking Live Equalizer Micro-Badge for md/lg sizes */}
          {isSpeaking && !isSmall && (
            <div className="absolute top-2.5 right-2.5 z-20 flex items-center space-x-1 px-2 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-400/50 backdrop-blur-md">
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

          {/* Thinking Neural Indicator Badge */}
          {isThinking && !isSmall && (
            <div className="absolute top-2.5 right-2.5 z-20 flex items-center space-x-1 px-2 py-0.5 rounded-full bg-purple-950/80 border border-purple-400/50 backdrop-blur-md">
              <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-ping" />
              <span className="text-[9px] font-mono font-bold text-purple-300">3/4 COGNITION</span>
            </div>
          )}

          {/* Listening Acoustic Indicator Badge */}
          {status === "listening" && !isSmall && (
            <div className="absolute top-2.5 right-2.5 z-20 flex items-center space-x-1 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-400/50 backdrop-blur-md">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[9px] font-mono font-bold text-emerald-300">ATTENTIVE</span>
            </div>
          )}
        </div>
      </div>

      {/* Telemetry Badge & Live Mood Pill */}
      {size !== "sm" && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 z-10">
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
      )}

      {/* Breathing Keyframes Injection */}
      <style>{`
        @keyframes steveBreath {
          0%, 100% {
            transform: translateY(0px) scale(1);
          }
          50% {
            transform: translateY(-2px) scale(1.008);
          }
        }
      `}</style>
    </div>
  );
};
