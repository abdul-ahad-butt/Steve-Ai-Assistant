import React, { useEffect, useState } from "react";
import type { SteveEmotion } from "../lib/api";

export type AvatarStatus = "idle" | "listening" | "thinking" | "speaking";
export type { SteveEmotion };

interface SteveAvatarProps {
  status: AvatarStatus;
  emotion?: SteveEmotion;
  size?: "sm" | "md" | "lg";
  className?: string;
  showMoodPill?: boolean;
}

export const SteveAvatar: React.FC<SteveAvatarProps> = ({
  status,
  emotion = "happy",
  size = "md",
  className = "",
  showMoodPill = false,
}) => {
  const [blink, setBlink] = useState(false);
  const [pulsePhase, setPulsePhase] = useState(0);

  // Blinking loop for natural humanoid behavior (more frequent when excited/happy)
  useEffect(() => {
    const blinkIntervalMs = emotion === "excited" || emotion === "happy" ? 3200 : 4200;
    const blinkInterval = setInterval(() => {
      setBlink(true);
      setTimeout(() => setBlink(false), 160);
    }, blinkIntervalMs);

    return () => clearInterval(blinkInterval);
  }, [emotion]);

  // Waveform loop for speaking and thinking states
  useEffect(() => {
    let animId: number;
    let count = 0;
    const animate = () => {
      count = (count + 1) % 360;
      setPulsePhase(count);
      animId = requestAnimationFrame(animate);
    };
    animId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animId);
  }, []);

  const sizeDimensions = {
    sm: "w-10 h-10",
    md: "w-24 h-24",
    lg: "w-36 h-36",
  };

  // Dynamic emotional aura & glow
  const getGlowColor = () => {
    if (status === "speaking") return "rgba(0, 240, 255, 0.55)";
    if (status === "listening") return "rgba(16, 185, 129, 0.55)";
    if (status === "thinking") return "rgba(168, 85, 247, 0.5)";

    switch (emotion) {
      case "excited":
      case "happy":
        return "rgba(16, 185, 129, 0.45)"; // Warm Cyan-Emerald
      case "empathetic":
      case "calm":
        return "rgba(20, 184, 166, 0.4)"; // Soft Teal-Amber
      case "focused":
      case "vigilant":
        return "rgba(99, 102, 241, 0.5)"; // Crisp Electric-Blue / Indigo
      default:
        return "rgba(0, 240, 255, 0.3)";
    }
  };

  const getHaloStroke = () => {
    if (status === "thinking") return "#a855f7";
    if (status === "listening") return "#10b981";
    if (status === "speaking") return "#00f0ff";

    switch (emotion) {
      case "excited":
      case "happy":
        return "#10b981"; // Emerald
      case "empathetic":
      case "calm":
        return "#14b8a6"; // Teal
      case "focused":
      case "vigilant":
        return "#6366f1"; // Indigo
      default:
        return "#00f0ff";
    }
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
        return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
      case "thinking":
        return "bg-purple-500/20 text-purple-300 border-purple-500/40 animate-pulse";
      case "speaking":
        return "bg-cyan-500/20 text-cyan-300 border-cyan-500/40";
      case "idle":
      default:
        return "bg-slate-800/60 text-slate-400 border-slate-700/50";
    }
  };

  // Live Mood Pill metadata based on Steve's live emotional state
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
          label: "Mood: Enthusiastic & Ready",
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

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      {/* Outer Glow Wrapper */}
      <div
        className={`relative ${sizeDimensions[size]} transition-all duration-500 ${
          emotion === "calm" || emotion === "empathetic" ? "animate-pulse" : ""
        }`}
        style={{
          filter: `drop-shadow(0 0 16px ${getGlowColor()})`,
        }}
      >
        <svg
          viewBox="0 0 120 120"
          className="w-full h-full"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Cybernetic Radial Halo Background */}
          <circle
            cx="60"
            cy="60"
            r="54"
            stroke={getHaloStroke()}
            strokeWidth="1.5"
            strokeDasharray={status === "thinking" ? "6 4" : "100 0"}
            strokeDashoffset={pulsePhase * 0.5}
            opacity={status === "idle" ? 0.45 : 0.85}
            className={status === "thinking" ? "animate-spin" : ""}
            style={{ transformOrigin: "60px 60px" }}
          />

          {/* Torso & Collar Chassis */}
          <path
            d="M26 112 C 34 94, 46 88, 60 88 C 74 88, 86 94, 94 112 Z"
            fill="#0f172a"
            stroke="#1e293b"
            strokeWidth="2"
          />
          {/* Neck Support */}
          <path
            d="M52 74 L52 89 L68 89 L68 74 Z"
            fill="#1e293b"
            stroke="#334155"
            strokeWidth="1.5"
          />

          {/* Cranial Head Hull */}
          <path
            d="M60 16 C 38 16, 32 34, 32 54 C 32 72, 44 80, 60 80 C 76 80, 88 72, 88 54 C 88 34, 82 16, 60 16 Z"
            fill="#0b1120"
            stroke={emotion === "focused" || emotion === "vigilant" ? "#312e81" : "#1e2e50"}
            strokeWidth="2"
          />

          {/* Head Neural Circuit Nodes */}
          <path
            d="M44 26 L52 36 L68 36 L76 26"
            stroke={
              status === "thinking"
                ? "#c084fc"
                : emotion === "focused" || emotion === "vigilant"
                ? "#818cf8"
                : emotion === "happy" || emotion === "excited"
                ? "#34d399"
                : "#00f0ff"
            }
            strokeWidth="1.2"
            opacity={status === "thinking" ? 0.9 : 0.4}
            strokeDasharray={status === "thinking" ? "3 3" : "none"}
          />
          <circle
            cx="52"
            cy="36"
            r="1.5"
            fill={status === "thinking" ? "#a855f7" : emotion === "focused" ? "#6366f1" : "#00f0ff"}
          />
          <circle
            cx="68"
            cy="36"
            r="1.5"
            fill={status === "thinking" ? "#a855f7" : emotion === "focused" ? "#6366f1" : "#00f0ff"}
          />

          {/* Cyber Visor / Eye Brow Frame */}
          <path
            d="M38 43 L82 43"
            stroke={emotion === "focused" ? "#3730a3" : "#1f2937"}
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Eyes (Left & Right) with Emotional Modulation */}
          {blink ? (
            // Blinking Slit
            <>
              <line x1="43" y1="52" x2="53" y2="52" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" />
              <line x1="67" y1="52" x2="77" y2="52" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" />
            </>
          ) : (
            <>
              {/* Left Eye */}
              <rect
                x="42"
                y="48"
                width="12"
                height={emotion === "focused" || emotion === "vigilant" ? "7" : "8"}
                rx="3"
                fill="#030712"
                stroke={
                  status === "listening"
                    ? "#34d399"
                    : status === "thinking"
                    ? "#c084fc"
                    : emotion === "happy" || emotion === "excited"
                    ? "#34d399"
                    : emotion === "empathetic" || emotion === "calm"
                    ? "#2dd4bf"
                    : "#38bdf8"
                }
                strokeWidth="1.5"
              />
              <circle
                cx={status === "listening" ? "49" : "48"}
                cy="52"
                r={emotion === "excited" ? "3" : "2.5"}
                fill={
                  status === "listening"
                    ? "#10b981"
                    : status === "thinking"
                    ? "#a855f7"
                    : emotion === "happy" || emotion === "excited"
                    ? "#10b981"
                    : emotion === "empathetic" || emotion === "calm"
                    ? "#14b8a6"
                    : emotion === "focused" || emotion === "vigilant"
                    ? "#6366f1"
                    : "#00f0ff"
                }
                className={status === "thinking" ? "animate-ping" : ""}
              />

              {/* Right Eye */}
              <rect
                x="66"
                y="48"
                width="12"
                height={emotion === "focused" || emotion === "vigilant" ? "7" : "8"}
                rx="3"
                fill="#030712"
                stroke={
                  status === "listening"
                    ? "#34d399"
                    : status === "thinking"
                    ? "#c084fc"
                    : emotion === "happy" || emotion === "excited"
                    ? "#34d399"
                    : emotion === "empathetic" || emotion === "calm"
                    ? "#2dd4bf"
                    : "#38bdf8"
                }
                strokeWidth="1.5"
              />
              <circle
                cx={status === "listening" ? "71" : "72"}
                cy="52"
                r={emotion === "excited" ? "3" : "2.5"}
                fill={
                  status === "listening"
                    ? "#10b981"
                    : status === "thinking"
                    ? "#a855f7"
                    : emotion === "happy" || emotion === "excited"
                    ? "#10b981"
                    : emotion === "empathetic" || emotion === "calm"
                    ? "#14b8a6"
                    : emotion === "focused" || emotion === "vigilant"
                    ? "#6366f1"
                    : "#00f0ff"
                }
                className={status === "thinking" ? "animate-ping" : ""}
              />
            </>
          )}

          {/* Ear Auditory Receivers */}
          <rect
            x="29"
            y="48"
            width="3"
            height="10"
            rx="1.5"
            fill={status === "listening" ? "#10b981" : "#1e293b"}
            stroke="#0ea5e9"
            strokeWidth="0.8"
          />
          <rect
            x="88"
            y="48"
            width="3"
            height="10"
            rx="1.5"
            fill={status === "listening" ? "#10b981" : "#1e293b"}
            stroke="#0ea5e9"
            strokeWidth="0.8"
          />

          {/* Mouth / Voice Synthesizer Aperture with Dynamic Emotional Expressions */}
          {status === "speaking" ? (
            // Audio-reactive equalizer mouth
            (() => {
              const h0 = Math.max(2, 3 + Math.abs(Math.sin(pulsePhase * 0.25)) * 8);
              const h1 = Math.max(2, 4 + Math.abs(Math.cos(pulsePhase * 0.35)) * 10);
              const h2 = Math.max(2, 3 + Math.abs(Math.sin(pulsePhase * 0.3)) * 9);
              const h3 = Math.max(2, 2 + Math.abs(Math.cos(pulsePhase * 0.2)) * 6);
              const mouthColor =
                emotion === "happy" || emotion === "excited"
                  ? "#34d399"
                  : emotion === "empathetic" || emotion === "calm"
                  ? "#2dd4bf"
                  : "#00f0ff";
              return (
                <g transform="translate(48, 62)">
                  <rect x="0" y={Math.max(0, 7 - h0 / 2)} width="3" height={h0} rx="1" fill={mouthColor} />
                  <rect x="7" y={Math.max(0, 7 - h1 / 2)} width="3" height={h1} rx="1" fill="#38bdf8" />
                  <rect x="14" y={Math.max(0, 7 - h2 / 2)} width="3" height={h2} rx="1" fill={mouthColor} />
                  <rect x="21" y={Math.max(0, 7 - h3 / 2)} width="3" height={h3} rx="1" fill="#38bdf8" />
                </g>
              );
            })()
          ) : status === "thinking" ? (
            // Concentrated subtle mouth line
            <line
              x1="52"
              y1="67"
              x2="68"
              y2="67"
              stroke="#c084fc"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.8"
            />
          ) : emotion === "happy" || emotion === "excited" ? (
            // Curved smiling mouth SVG path
            <path
              d="M49 63 Q60 74 71 63"
              stroke="#10b981"
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
              opacity="0.95"
            />
          ) : emotion === "empathetic" || emotion === "calm" ? (
            // Gentle reassuring warm curve
            <path
              d="M51 65 Q60 70 69 65"
              stroke="#14b8a6"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
              opacity="0.9"
            />
          ) : (
            // Focused / Vigilant / Neutral deliberate line
            <line
              x1="52"
              y1="66"
              x2="68"
              y2="66"
              stroke="#6366f1"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.85"
            />
          )}
        </svg>

        {/* Synaptic Orbital Ring for Thinking State */}
        {status === "thinking" && (
          <div className="absolute inset-0 border-2 border-purple-500/40 rounded-full animate-ping pointer-events-none" />
        )}
      </div>

      {/* Telemetry Badge & Live Mood Pill */}
      {size !== "sm" && (
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
          <div
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono tracking-widest border transition-all ${getStatusBadgeColor()}`}
          >
            ● STEVE: {getStatusText()}
          </div>
          {(showMoodPill || size === "lg" || size === "md") && (
            <div
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono border flex items-center space-x-1 transition-all ${mood.badgeClass}`}
            >
              <span>{mood.icon}</span>
              <span>{mood.label}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

