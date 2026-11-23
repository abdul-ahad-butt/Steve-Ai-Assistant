import React, { useRef, useEffect, useState, useCallback } from "react";
import type { SteveEmotion } from "../lib/api";

export type CharacterStatus = "idle" | "listening" | "thinking" | "speaking";

interface Steve3DCanvasProps {
  status: CharacterStatus;
  audioLevel?: number; // 0.0 to 1.0 live audio amplitude
  emotion?: SteveEmotion;
  className?: string;
  isSpeaking?: boolean;
  viewMode?: "portrait" | "full";
  onToggleViewMode?: (mode: "portrait" | "full") => void;
  showViewToggle?: boolean;
}

export const Steve3DCanvas: React.FC<Steve3DCanvasProps> = ({
  status,
  audioLevel = 0,
  emotion: _emotion = "happy",
  className = "",
  isSpeaking: explicitIsSpeaking,
  viewMode: controlledViewMode,
  onToggleViewMode,
  showViewToggle = true,
}) => {
  // Local view mode state with external control fallback
  const [internalViewMode, setInternalViewMode] = useState<"portrait" | "full">("portrait");
  const currentViewMode = controlledViewMode ?? internalViewMode;

  const handleSetViewMode = useCallback(
    (mode: "portrait" | "full") => {
      setInternalViewMode(mode);
      onToggleViewMode?.(mode);
    },
    [onToggleViewMode]
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const idleVideoRef = useRef<HTMLVideoElement | null>(null);
  const listeningVideoRef = useRef<HTMLVideoElement | null>(null);

  // 3D Perspective Micro-tilt State
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);

  // Smooth speaking amplitude
  const isTalking = explicitIsSpeaking !== undefined ? explicitIsSpeaking : status === "speaking";
  const isListening = status === "listening";

  // Preload and autoplay videos continuously in sync without flicker
  useEffect(() => {
    const playVideo = (v: HTMLVideoElement | null) => {
      if (!v) return;
      v.muted = true;
      v.playsInline = true;
      v.loop = true;
      const promise = v.play();
      if (promise !== undefined) {
        promise.catch(() => {
          // Autoplay policy fallback: re-attempt on next user gesture
        });
      }
    };

    playVideo(idleVideoRef.current);
    playVideo(listeningVideoRef.current);
  }, []);

  // Ensure videos continue looping even after tab focus switch
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        idleVideoRef.current?.play().catch(() => {});
        listeningVideoRef.current?.play().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  // Interactive 3D Perspective Tilt Handler
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5; // -0.5 to 0.5
    const y = (e.clientY - rect.top) / rect.height - 0.5; // -0.5 to 0.5
    setTilt({ x: x * 8, y: -y * 8 });
  }, []);

  const handleMouseLeave = useCallback(() => {
    setIsHovered(false);
    setTilt({ x: 0, y: 0 });
  }, []);

  const handleMouseEnter = useCallback(() => {
    setIsHovered(true);
  }, []);

  // Dynamic audio-reactive rim glow values
  const normalizedAudio = Math.min(1, Math.max(0, audioLevel));
  const dynamicGlowOpacity = isTalking
    ? 0.45 + normalizedAudio * 0.45
    : isListening
    ? 0.55
    : status === "thinking"
    ? 0.4
    : 0.25;

  const glowColorPrimary = isListening
    ? "rgba(16, 185, 129, "
    : status === "thinking"
    ? "rgba(168, 85, 247, "
    : "rgba(0, 240, 255, ";

  const glowColorSecondary = isTalking
    ? "rgba(16, 185, 129, "
    : "rgba(6, 182, 212, ";

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative w-full h-full overflow-hidden select-none bg-[#060913] transition-all duration-300 ${className}`}
      style={{
        perspective: "1000px",
      }}
    >
      {/* ── 1. STUDIO OBSIDIAN BACKDROP & DYNAMIC RIM LIGHTING ─────── */}
      <div
        className="absolute inset-0 pointer-events-none transition-all duration-500 z-0"
        style={{
          background: `radial-gradient(ellipse at 50% 35%, ${glowColorPrimary}${dynamicGlowOpacity * 0.35}) 0%, ${glowColorSecondary}${dynamicGlowOpacity * 0.15}) 45%, #060913 85%)`,
        }}
      />

      {/* Edge Rim Lighting Highlight */}
      <div
        className="absolute inset-0 pointer-events-none z-10 transition-opacity duration-300"
        style={{
          boxShadow: `inset 0 0 ${25 + normalizedAudio * 35}px ${glowColorPrimary}${dynamicGlowOpacity * 0.45})`,
          opacity: dynamicGlowOpacity,
        }}
      />

      {/* ── 2. 3D PERSPECTIVE TRANSFORM STAGE ───────────────────────── */}
      <div
        className="relative w-full h-full transform-gpu transition-transform duration-200 ease-out will-change-transform z-1"
        style={{
          transform: `rotateX(${tilt.y}deg) rotateY(${tilt.x}deg) scale(${
            isTalking ? 1.015 + normalizedAudio * 0.02 : isHovered ? 1.01 : 1
          })`,
          transformStyle: "preserve-3d",
        }}
      >
        {/* ── PORTRAIT MODE: DUAL-LAYER VIDEO ENGINE ────────────────── */}
        <div
          className={`absolute inset-0 w-full h-full transition-opacity duration-500 ${
            currentViewMode === "portrait" ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        >
          {/* Layer A: Idle Looping Video */}
          <video
            ref={idleVideoRef}
            src="/steve/steve_idle.mp4"
            poster="/steve/steve_portrait.png"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-500 ease-in-out ${
              isListening ? "opacity-0" : "opacity-100"
            }`}
            style={{
              filter: isTalking
                ? `drop-shadow(0 0 ${12 + normalizedAudio * 15}px rgba(0,240,255,0.3))`
                : undefined,
            }}
          />

          {/* Layer B: Listening Looping Video */}
          <video
            ref={listeningVideoRef}
            src="/steve/steve_listening.mp4"
            poster="/steve/steve_portrait.png"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-500 ease-in-out ${
              isListening ? "opacity-100" : "opacity-0"
            }`}
            style={{
              filter: "drop-shadow(0 0 15px rgba(16,185,129,0.35))",
            }}
          />
        </div>

        {/* ── FULL BODY MODE: HYPER-REALISTIC STUDIO RENDER ─────────── */}
        <div
          className={`absolute inset-0 w-full h-full flex items-center justify-center transition-opacity duration-500 ${
            currentViewMode === "full" ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        >
          <img
            src="/steve/steve_body.png"
            alt="Steve Full Body Persona"
            className="w-full h-full object-contain object-center transition-transform duration-700 animate-steve-breathe"
            style={{
              filter: isTalking
                ? `drop-shadow(0 0 ${15 + normalizedAudio * 20}px rgba(0,240,255,0.4))`
                : isListening
                ? "drop-shadow(0 0 15px rgba(16,185,129,0.35))"
                : "drop-shadow(0 0 12px rgba(6,182,212,0.25))",
            }}
          />
        </div>
      </div>

      {/* ── 3. SLEEK GLASSMORPHIC VIEW SWITCHER TOGGLE (BOTTOM EDGE) ─ */}
      {showViewToggle && (
        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center p-0.5 rounded-full bg-[#060913]/80 border border-cyan-500/30 backdrop-blur-md shadow-[0_4px_20px_rgba(0,0,0,0.6)]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleSetViewMode("portrait");
            }}
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono tracking-wide font-medium transition-all duration-300 cursor-pointer flex items-center space-x-1 ${
              currentViewMode === "portrait"
                ? "bg-gradient-to-r from-cyan-500/30 to-emerald-500/30 text-cyan-200 border border-cyan-400/50 shadow-sm"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <span>Portrait</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleSetViewMode("full");
            }}
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono tracking-wide font-medium transition-all duration-300 cursor-pointer flex items-center space-x-1 ${
              currentViewMode === "full"
                ? "bg-gradient-to-r from-cyan-500/30 to-emerald-500/30 text-emerald-200 border border-emerald-400/50 shadow-sm"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <span>Full Body</span>
          </button>
        </div>
      )}

      {/* ── 4. SUBTLE AMBIENT SCANLINE VIGNETTE OVERLAY ────────────── */}
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#060913]/90 via-transparent to-transparent opacity-40 z-10" />

      {/* Ambient Breathing Keyframes */}
      <style>{`
        @keyframes steveBreathe {
          0%, 100% {
            transform: scale(1) translateY(0px);
          }
          50% {
            transform: scale(1.008) translateY(-3px);
          }
        }
        .animate-steve-breathe {
          animation: steveBreathe 4.5s ease-in-out infinite;
        }
      `}</style>
    </div>
  );
};
