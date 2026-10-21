import React, { useEffect, useState, useMemo } from "react";
import type { SteveEmotion } from "../lib/api";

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
  viewMode = "portrait",
  audioLevel = 0,
}) => {
  const [blink, setBlink] = useState(false);
  const [speechPulse, setSpeechPulse] = useState(0);

  // Blinking loop for natural humanoid realism
  useEffect(() => {
    const intervalMs = emotion === "excited" || emotion === "happy" ? 3400 : 4400;
    const blinkInterval = setInterval(() => {
      setBlink(true);
      setTimeout(() => setBlink(false), 140);
    }, intervalMs);

    return () => clearInterval(blinkInterval);
  }, [emotion]);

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
  const bgSize = isSmall
    ? "360% auto"
    : viewMode === "full"
    ? "300% 100%"
    : "315% auto";

  // Front vs 3/4 Side Profile positions
  // Panel 1 (Front view): 16.5% 12% (idle, listening, speaking)
  // Panel 2 (3/4 Profile): 50% 12% (thinking, reasoning)
  const frontPos = isSmall ? "16.5% 12%" : viewMode === "full" ? "16.5% 50%" : "16.5% 12%";
  const sidePos = isSmall ? "50% 12%" : viewMode === "full" ? "50% 50%" : "50% 12%";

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
          {/* Subtle Cyber Grid Texture Background */}
          <div
            className="absolute inset-0 opacity-15 pointer-events-none bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:12px_12px]"
          />

          {/* FRONT PANEL: Visible in idle, listening, speaking */}
          <div
            className="absolute inset-0 transition-opacity duration-500 ease-in-out"
            style={{
              backgroundImage: "url(/steve/steve-character.jpg)",
              backgroundSize: bgSize,
              backgroundPosition: frontPos,
              backgroundRepeat: "no-repeat",
              opacity: isThinking ? 0 : 1,
              transform: isThinking ? "scale(0.96)" : "scale(1)",
              transition: "opacity 0.45s ease-in-out, transform 0.45s ease-in-out",
            }}
          />

          {/* 3/4 SIDE PROFILE PANEL: Crossfades in when thinking / reasoning */}
          <div
            className="absolute inset-0 transition-opacity duration-500 ease-in-out"
            style={{
              backgroundImage: "url(/steve/steve-character.jpg)",
              backgroundSize: bgSize,
              backgroundPosition: sidePos,
              backgroundRepeat: "no-repeat",
              opacity: isThinking ? 1 : 0,
              transform: isThinking ? "scale(1)" : "scale(1.04)",
              transition: "opacity 0.45s ease-in-out, transform 0.45s ease-in-out",
            }}
          />

          {/* Natural Human Eye Blink Overlay */}
          {blink && !isSmall && (
            <div
              className="absolute pointer-events-none bg-slate-900/60 backdrop-blur-[1px] transition-all duration-100"
              style={{
                top: "16%",
                left: isThinking ? "42%" : "34%",
                width: isThinking ? "22%" : "32%",
                height: "3.5%",
                borderRadius: "50%",
              }}
            />
          )}

          {/* Dynamic Audio-Reactive Jaw / Speaking Acoustic Halo inside Card */}
          {isSpeaking && (
            <div
              className="absolute inset-x-0 bottom-0 h-1/3 pointer-events-none bg-gradient-to-t from-cyan-500/25 via-cyan-400/10 to-transparent transition-opacity duration-150"
              style={{ opacity: 0.3 + 0.7 * speakingAmp }}
            />
          )}

          {/* Real-time Breathing Chest Motion Shimmer */}
          <div
            className="absolute inset-0 pointer-events-none mix-blend-screen opacity-20"
            style={{
              background:
                "linear-gradient(180deg, transparent 0%, rgba(255,255,255,0.06) 50%, transparent 100%)",
              animation: "steveBreath 4.2s ease-in-out infinite",
            }}
          />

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

          {/* Subtle Bottom Vignette Gradient */}
          <div className="absolute inset-x-0 bottom-0 h-16 pointer-events-none bg-gradient-to-t from-[#040811] via-[#040811]/40 to-transparent" />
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
