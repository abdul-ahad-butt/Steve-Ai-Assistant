import React, { useRef, useEffect, useState } from "react";
import type { SteveEmotion } from "../lib/api";

export type CharacterStatus = "idle" | "listening" | "thinking" | "speaking";
export type AvatarRenderMode = "canvas-reactive" | "live-webrtc-video";

interface Steve3DCanvasProps {
  status: CharacterStatus;
  audioLevel?: number; // 0.0 to 1.0 live audio amplitude
  emotion?: SteveEmotion;
  className?: string;
  isSpeaking?: boolean;
  renderMode?: AvatarRenderMode;
  onToggleRenderMode?: (mode: AvatarRenderMode) => void;
}

export const Steve3DCanvas: React.FC<Steve3DCanvasProps> = ({
  status,
  audioLevel = 0,
  emotion = "happy",
  className = "",
  isSpeaking: explicitIsSpeaking,
  renderMode = "canvas-reactive",
  onToggleRenderMode,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Chroma-keyed offscreen canvas holding ONLY the front portrait
  const portraitCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgWidthRef = useRef(1376);
  const imgHeightRef = useRef(768);
  const isLoadedRef = useRef(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  // Blinking state (130ms every ~3.8s)
  const blinkRef = useRef({
    isBlinking: false,
    startTime: 0,
    progress: 0,
    nextBlinkTime: Date.now() + 2800,
  });

  // Audio amplitude & 3-viseme smoothing (audioLevel, mouthOpen, mouthWide)
  const smoothAudioRef = useRef(0);
  const smoothOpenRef = useRef(0);
  const smoothWideRef = useRef(0);
  const visemesRef = useRef({ audioLevel: 0, mouthOpen: 0, mouthWide: 0 });

  useEffect(() => {
    const handleVisemes = (e: Event) => {
      const custom = e as CustomEvent<{ audioLevel: number; mouthOpen: number; mouthWide: number }>;
      if (custom.detail) {
        visemesRef.current = custom.detail;
      }
    };
    window.addEventListener("steve:live-visemes", handleVisemes);
    return () => window.removeEventListener("steve:live-visemes", handleVisemes);
  }, []);

  // Load image, crop front-facing portrait centered on srcX = 240.5, and strip white background
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = "/steve/steve-character.jpg";

    img.onload = () => {
      const nw = img.naturalWidth || 1376;
      const nh = img.naturalHeight || 768;
      imgWidthRef.current = nw;
      imgHeightRef.current = nh;
      const scaleNormX = nw / 1376;
      const scaleNormY = nh / 768;

      // Crop centered horizontally on srcX = 240.5:
      // sx = 105.5, sy = 24.0, sw = 270.0, sh = 340.0
      const sx = 105.5 * scaleNormX;
      const sy = 24.0 * scaleNormY;
      const sw = 270.0 * scaleNormX;
      const sh = 340.0 * scaleNormY;

      const offCanvas = document.createElement("canvas");
      offCanvas.width = Math.floor(sw);
      offCanvas.height = Math.floor(sh);
      const ctx = offCanvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, offCanvas.width, offCanvas.height);

      // Chroma-key pass: remove white studio backdrop with soft alpha feathering
      const imgData = ctx.getImageData(0, 0, offCanvas.width, offCanvas.height);
      const d = imgData.data;

      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const minVal = Math.min(r, g, b);
        const maxVal = Math.max(r, g, b);
        const colorDiff = maxVal - minVal;

        // Studio white background pixel
        if (minVal > 212 && colorDiff < 28) {
          if (minVal >= 236) {
            d[i + 3] = 0; // Fully transparent
          } else {
            const factor = (minVal - 212) / 24;
            d[i + 3] = Math.round(255 * (1 - factor));
            // Darken edge pixels to eliminate white fringe
            d[i] = Math.round(r * 0.4);
            d[i + 1] = Math.round(g * 0.4);
            d[i + 2] = Math.round(b * 0.4);
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      portraitCanvasRef.current = offCanvas;
      isLoadedRef.current = true;
      setHasLoaded(true);
    };
  }, []);

  // 60-FPS Animation & Mesh Warping Loop
  useEffect(() => {
    let animId: number;
    const startTime = performance.now();

    const render = (now: number) => {
      animId = requestAnimationFrame(render);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const displayW = canvas.clientWidth || 320;
      const displayH = canvas.clientHeight || 420;

      if (canvas.width !== Math.floor(displayW * dpr) || canvas.height !== Math.floor(displayH * dpr)) {
        canvas.width = Math.floor(displayW * dpr);
        canvas.height = Math.floor(displayH * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const time = (now - startTime) / 1000;
      const width = displayW;
      const height = displayH;

      const isTalking = explicitIsSpeaking !== undefined ? explicitIsSpeaking : status === "speaking";

      // Smooth audio amplitude
      const rawAmp = isTalking ? Math.max(audioLevel, 0.12 + 0.22 * Math.abs(Math.sin(time * 14))) : audioLevel;
      smoothAudioRef.current += (rawAmp - smoothAudioRef.current) * 0.25;
      const amp = smoothAudioRef.current;

      // Real-time viseme tracking from AnalyserNode
      const live = visemesRef.current;
      const targetOpen = isTalking ? Math.max(live.mouthOpen, amp * 0.85) : 0;
      const targetWide = isTalking ? Math.max(live.mouthWide, 0.2) : 0;
      smoothOpenRef.current += (targetOpen - smoothOpenRef.current) * 0.35;
      smoothWideRef.current += (targetWide - smoothWideRef.current) * 0.35;
      const curOpen = smoothOpenRef.current;
      const curWide = smoothWideRef.current;

      // Natural Eye Blinks (130ms every 3.2–4.8s)
      const blink = blinkRef.current;
      if (now > blink.nextBlinkTime && !blink.isBlinking) {
        blink.isBlinking = true;
        blink.startTime = now;
      }
      if (blink.isBlinking) {
        const elapsed = now - blink.startTime;
        if (elapsed >= 130) {
          blink.isBlinking = false;
          blink.progress = 0;
          blink.nextBlinkTime = now + 3200 + Math.random() * 1600;
        } else {
          blink.progress = Math.sin((elapsed / 130) * Math.PI);
        }
      }

      // --- 1. CLEAN STUDIO DARK GRADIENT BACKDROP ---
      ctx.clearRect(0, 0, width, height);

      const bgGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.38,
        20,
        width * 0.5,
        height * 0.5,
        width * 0.75
      );

      const glowColor =
        status === "speaking"
          ? "rgba(0, 240, 255, "
          : status === "listening"
          ? "rgba(16, 185, 129, "
          : status === "thinking"
          ? "rgba(168, 85, 247, "
          : "rgba(14, 165, 233, ";

      bgGrad.addColorStop(0, glowColor + "0.22)");
      bgGrad.addColorStop(0.5, "#091222");
      bgGrad.addColorStop(1, "#040812");

      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle cyber horizon lines in background
      ctx.strokeStyle = "rgba(0, 240, 255, 0.08)";
      ctx.lineWidth = 1;
      for (let y = height * 0.65; y < height; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // --- 2. RENDER CENTERED 60-FPS TALKING PORTRAIT ---
      if (isLoadedRef.current && portraitCanvasRef.current) {
        const pCanvas = portraitCanvasRef.current;
        const pw = pCanvas.width;
        const ph = pCanvas.height;

        // Scaling to center Steve's head & chest in the stationary frame
        const scale = Math.max(width / pw, height / ph) * 0.98;
        const drawW = pw * scale;
        const drawH = ph * scale;

        // Visual state transitions:
        // Listening: attentive posture, subtle head tilt, slight forward posture
        // Thinking: reflective posture, slight eye shift, subtle lateral drift
        // Speaking: audio-reactive head micro-nods and jaw/lip articulation
        // Idle/Interrupted: calm breathing motion
        let headDx = Math.cos(time * 1.2) * 1.5;
        let headDy = Math.sin(time * 1.6) * 1.8;
        let breathDy = Math.sin(time * 1.5) * 1.8;
        let eyebrowLift = 0;

        if (status === "listening") {
          headDx = Math.cos(time * 0.8) * 1.2 + 1.8; // subtle head tilt
          headDy = -2.0 + Math.sin(time * 1.5) * 1.0; // attentive forward posture
          eyebrowLift = 1.2;
        } else if (status === "thinking") {
          headDx = Math.sin(time * 0.9) * 2.2;
          headDy = 1.0 + Math.sin(time * 1.2) * 1.2;
          eyebrowLift = -0.8;
        } else if (status === "speaking" || isTalking) {
          headDy = Math.sin(time * 3.8) * (2.0 + amp * 3.2); // micro-nods synced to speech
          eyebrowLift = 1.5;
        }

        // Center coordinates
        const drawX = (width - drawW) * 0.5;
        const drawY = (height - drawH) * 0.5 + 4;

        // Exact source-pixel-to-canvas-pixel mappers (centered horizontally on srcX = 240.5):
        const toCanvasX = (srcX: number) => drawX + ((srcX - 105.5) / 270.0) * drawW + headDx;
        const toCanvasY = (srcY: number) => drawY + ((srcY - 24.0) / 340.0) * drawH + headDy + breathDy;
        const scaleX = drawW / 270.0;
        const scaleY = drawH / 340.0;
        const scaleNormX = (imgWidthRef.current || 1376) / 1376;
        const scaleNormY = (imgHeightRef.current || 768) / 768;

        // 1. Draw Steve's complete upper-body portrait as ONE un-sliced continuous image
        ctx.drawImage(
          pCanvas,
          0,
          0,
          pw,
          ph,
          drawX + headDx,
          drawY + headDy + breathDy,
          drawW,
          drawH
        );

        // 2. Exact Anatomical Lip & Jaw Articulation at (srcX = 240.5, srcY = 126.5)
        if (isTalking && (curOpen > 0.03 || amp > 0.03)) {
          const syllableWave = 0.55 + 0.45 * Math.sin(time * 24) * Math.cos(time * 11);
          const effectiveLevel = Math.max(0.22, amp) * syllableWave;
          const jawDropSrcPx = effectiveLevel * 5.2; // 0 to 5.2 source pixels of vertical lip/jaw opening

          // A. Move real lower lip & chin texture downward (srcY: 126.5 to 146.5)
          if (jawDropSrcPx > 0.3) {
            const chinSrcX = (240.5 - 16.0 - 105.5) * scaleNormX;
            const chinSrcY = (135.5 - 10.0 - 24.0) * scaleNormY;
            const chinSrcW = 32.0 * scaleNormX;
            const chinSrcH = 20.0 * scaleNormY;

            ctx.save();
            ctx.beginPath();
            ctx.ellipse(
              toCanvasX(240.5),
              toCanvasY(135.5) + jawDropSrcPx * scaleY,
              16.0 * scaleX,
              10.0 * scaleY,
              0,
              0,
              Math.PI * 2
            );
            ctx.clip();
            ctx.drawImage(
              pCanvas,
              chinSrcX,
              chinSrcY,
              chinSrcW,
              chinSrcH,
              toCanvasX(240.5) - 16.0 * scaleX,
              toCanvasY(135.5) - 10.0 * scaleY + jawDropSrcPx * scaleY,
              32.0 * scaleX,
              20.0 * scaleY
            );
            ctx.restore();
          }

          // B. Render parted lip opening at exact (toCanvasX(240.5), toCanvasY(126.8))
          if (jawDropSrcPx > 0.4) {
            const lipOpenH = Math.max(0.8, jawDropSrcPx * 0.52) * scaleY;
            const lipOpenW = 11.5 * scaleX * (1.0 + curWide * 0.12);

            ctx.save();
            ctx.beginPath();
            ctx.ellipse(
              toCanvasX(240.5),
              toCanvasY(126.8),
              lipOpenW,
              lipOpenH,
              0,
              0,
              Math.PI * 2
            );
            ctx.clip();

            // Center: warm dark oral cavity
            const mouthGrad = ctx.createRadialGradient(
              toCanvasX(240.5),
              toCanvasY(126.8),
              1,
              toCanvasX(240.5),
              toCanvasY(126.8),
              lipOpenW
            );
            mouthGrad.addColorStop(0, "rgba(48, 18, 18, 0.95)");
            mouthGrad.addColorStop(0.7, "rgba(35, 12, 12, 0.90)");
            mouthGrad.addColorStop(1, "rgba(175, 105, 92, 0.65)");
            ctx.fillStyle = mouthGrad;
            ctx.fill();

            // Top 30% of opening: subtle off-white upper teeth hint
            if (jawDropSrcPx > 1.4) {
              const teethY = toCanvasY(126.8) - lipOpenH * 0.25;
              const teethW = lipOpenW * 0.74;
              const teethH = Math.min(jawDropSrcPx * 0.35 * scaleY, 2.5 * scaleY);
              ctx.fillStyle = "rgba(238, 232, 225, 0.78)";
              ctx.beginPath();
              ctx.ellipse(toCanvasX(240.5), teethY, teethW, teethH, 0, 0, Math.PI);
              ctx.fill();
            }

            ctx.restore();
          }
        }

        // 3. Exact Eye Blinking at (srcX = 227.0, srcY = 101.0) and (srcX = 254.0, srcY = 101.0)
        if (blink.isBlinking && blink.progress > 0) {
          ctx.save();
          const eyeProgress = blink.progress;
          const eyeRx = 6.5 * scaleX;
          const eyeRy = Math.max(0.6, eyeProgress * 3.2 * scaleY);
          const eyeLashY = toCanvasY(102.0) - eyebrowLift * 0.5;

          ctx.fillStyle = "rgb(205, 148, 118)";
          ctx.beginPath();
          ctx.ellipse(toCanvasX(227.0), toCanvasY(101.0) - eyebrowLift * 0.5, eyeRx, eyeRy, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.ellipse(toCanvasX(254.0), toCanvasY(101.0) - eyebrowLift * 0.5, eyeRx, eyeRy, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "rgba(45, 30, 24, 0.85)";
          ctx.lineWidth = Math.max(1, 1.2 * scaleY);
          ctx.beginPath();
          ctx.moveTo(toCanvasX(227.0) - eyeRx * 0.9, eyeLashY);
          ctx.lineTo(toCanvasX(227.0) + eyeRx * 0.9, eyeLashY);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(toCanvasX(254.0) - eyeRx * 0.9, eyeLashY);
          ctx.lineTo(toCanvasX(254.0) + eyeRx * 0.9, eyeLashY);
          ctx.stroke();
          ctx.restore();
        }

        // Soft bottom gradient vignette for smooth framing
        const bottomFade = ctx.createLinearGradient(0, height - 45, 0, height);
        bottomFade.addColorStop(0, "rgba(4, 8, 18, 0)");
        bottomFade.addColorStop(1, "rgba(4, 8, 18, 0.85)");
        ctx.fillStyle = bottomFade;
        ctx.fillRect(0, height - 45, width, 45);
      }

      ctx.restore();
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [status, audioLevel, emotion, explicitIsSpeaking]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full flex items-center justify-center overflow-hidden select-none bg-[#050b14] ${className}`}
    >
      {/* Truthful Visual Mode Badge & Adapter Interface */}
      <div className="absolute top-2 left-2 z-10 flex items-center space-x-1.5">
        <button
          type="button"
          onClick={() => onToggleRenderMode?.(renderMode === "canvas-reactive" ? "live-webrtc-video" : "canvas-reactive")}
          className="px-2 py-0.5 rounded-full bg-cyber-900/80 hover:bg-cyber-800/90 border border-cyan-500/30 text-[9px] font-mono text-cyan-300 flex items-center space-x-1.5 backdrop-blur-sm transition-all"
          title="Click to toggle visual mode adapter"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${renderMode === "live-webrtc-video" ? "bg-purple-400" : "bg-cyan-400 animate-pulse"}`} />
          <span>{renderMode === "live-webrtc-video" ? "LIVE TALKING-HEAD VIDEO (WEBRTC)" : "REACTIVE NEURAL CANVAS (AUDIO-DRIVEN 60FPS)"}</span>
        </button>
      </div>

      <canvas
        ref={canvasRef}
        className="w-full h-full block object-contain transition-opacity duration-300"
        style={{ opacity: hasLoaded ? 1 : 0 }}
      />

      {!hasLoaded && (
        <div className="absolute inset-0 flex flex-col items-center justify-center space-y-2 bg-[#050b14]">
          <div className="w-7 h-7 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
          <span className="text-[10px] font-mono text-cyan-300">Connecting Steve Video Stream...</span>
        </div>
      )}
    </div>
  );
};
