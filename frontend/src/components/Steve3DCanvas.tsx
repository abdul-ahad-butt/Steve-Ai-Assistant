import React, { useRef, useEffect, useState } from "react";
import type { SteveEmotion } from "../lib/api";

export type CharacterStatus = "idle" | "listening" | "thinking" | "speaking";

interface Steve3DCanvasProps {
  status: CharacterStatus;
  audioLevel?: number; // 0.0 to 1.0 live audio amplitude
  emotion?: SteveEmotion;
  className?: string;
  isSpeaking?: boolean;
}

export const Steve3DCanvas: React.FC<Steve3DCanvasProps> = ({
  status,
  audioLevel = 0,
  emotion = "happy",
  className = "",
  isSpeaking: explicitIsSpeaking,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Chroma-keyed offscreen canvas holding ONLY the front portrait
  const portraitCanvasRef = useRef<HTMLCanvasElement | null>(null);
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

  // Load image, crop front-facing portrait dead-center, and strip white background
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = "/steve/steve-character.jpg";

    img.onload = () => {
      const nw = img.naturalWidth || img.width;
      const nh = img.naturalHeight || img.height;

      // Clean dead-center crop of front-facing head and upper chest:
      // Left character on sheet: x ~ 6.8% to 26.6%, y ~ 2.5% to 50.5%
      const sx = nw * 0.068;
      const sy = nh * 0.025;
      const sw = nw * 0.198;
      const sh = nh * 0.48;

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
        const dw = pw * scale;
        const dh = ph * scale;

        // Continuous Lifelike Head & Chest Micro-Motion (Inside stationary frame)
        // Head micro-nod:
        const headDy = Math.sin(time * 2.0) * (status === "listening" ? 3.0 : 2.5);
        const headDx = Math.cos(time * 1.3) * 1.8;
        // Torso breathing:
        const breathDy = Math.sin(time * 1.8) * 2.0;
        // Subtle eyebrow lift when listening or speaking:
        const eyebrowLift = status === "speaking" ? 1.5 : (status === "listening" ? 1.0 : 0);

        // Center coordinates
        const cx = (width - dw) * 0.5;
        const cy = (height - dh) * 0.5 + 4;

        // 1. Draw Steve's complete upper-body portrait as ONE un-sliced continuous image
        ctx.drawImage(
          pCanvas,
          0,
          0,
          pw,
          ph,
          cx + headDx,
          cy + headDy + breathDy,
          dw,
          dh
        );

        // 2. Smooth Anatomical Mouth & Chin Parting (Steve's exact mouth x = 48.5%, y = 33.2%, chin y = 35.2%)
        if (isTalking && (curOpen > 0.03 || amp > 0.03)) {
          const mouthCenterX = cx + headDx + dw * 0.485;
          const mouthCenterY = cy + headDy + breathDy + dh * 0.332;
          const chinCenterX = cx + headDx + dw * 0.485;
          const chinCenterY = cy + headDy + breathDy + dh * 0.352;
          const chinRx = dw * 0.055;
          const chinRy = dh * 0.032;

          // Dynamic jaw drop articulation up to 9px
          const openAmount = Math.max(0.18, amp) * (0.6 + 0.4 * Math.sin(time * 26)) * 9.0;

          if (openAmount > 0.4) {
            // A. Smooth feathered jaw & chin drop
            const chinShift = openAmount * 0.65;
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(chinCenterX, chinCenterY + chinShift, chinRx, chinRy, 0, 0, Math.PI * 2);
            ctx.clip();
            const srcChinX = pw * 0.485 - (chinRx / dw) * pw;
            const srcChinY = ph * 0.352 - (chinRy / dh) * ph;
            const srcChinW = (chinRx * 2 / dw) * pw;
            const srcChinH = (chinRy * 2 / dh) * ph;
            ctx.drawImage(
              pCanvas,
              srcChinX,
              srcChinY,
              srcChinW,
              srcChinH,
              chinCenterX - chinRx,
              chinCenterY - chinRy + chinShift,
              chinRx * 2,
              chinRy * 2
            );
            ctx.restore();

            // B. Parted lips and dark inner oral cavity with upper-teeth shading
            const mouthCavityRx = dw * 0.032 * (1.0 + curWide * 0.15);
            const mouthCavityRy = Math.max(0.8, openAmount * 0.55);

            ctx.save();
            ctx.beginPath();
            ctx.ellipse(
              mouthCenterX,
              mouthCenterY + openAmount * 0.18,
              mouthCavityRx,
              mouthCavityRy,
              0,
              0,
              Math.PI * 2
            );
            ctx.clip();

            // Natural dark inner-mouth cavity depth
            const mouthGrad = ctx.createRadialGradient(
              mouthCenterX,
              mouthCenterY,
              1,
              mouthCenterX,
              mouthCenterY + openAmount * 0.18,
              mouthCavityRx
            );
            mouthGrad.addColorStop(0, "rgba(10, 5, 5, 0.98)");
            mouthGrad.addColorStop(0.7, "rgba(22, 10, 10, 0.95)");
            mouthGrad.addColorStop(1, "rgba(35, 18, 18, 0.85)");
            ctx.fillStyle = mouthGrad;
            ctx.fill();

            // Subtle upper-teeth shading at top edge
            if (openAmount > 1.8) {
              const teethY = mouthCenterY - mouthCavityRy * 0.2;
              const teethW = mouthCavityRx * (0.68 + curWide * 0.15);
              const teethH = Math.min(mouthCavityRy * 0.55, openAmount * 0.32);
              ctx.fillStyle = "rgba(245, 243, 238, 0.92)";
              ctx.beginPath();
              ctx.ellipse(mouthCenterX, teethY, teethW, teethH, 0, 0, Math.PI);
              ctx.fill();
            }

            // Lower lip interior soft pink shading
            const lipGrad = ctx.createLinearGradient(0, mouthCenterY, 0, mouthCenterY + mouthCavityRy * 2);
            lipGrad.addColorStop(0, "rgba(160, 50, 50, 0)");
            lipGrad.addColorStop(1, "rgba(130, 35, 35, 0.35)");
            ctx.fillStyle = lipGrad;
            ctx.fill();

            ctx.restore();
          }
        }

        // 3. Natural Eye Blinks (Steve's exact eyes y = 25.5%, leftX = 44.5%, rightX = 52.5%)
        if (blink.isBlinking && blink.progress > 0) {
          ctx.save();
          const eyeY = cy + headDy + breathDy + dh * 0.255 - eyebrowLift * 0.5;
          const leftEyeX = cx + headDx + dw * 0.445;
          const rightEyeX = cx + headDx + dw * 0.525;
          const eyeRx = dw * 0.022;
          const eyeRy = Math.max(0.6, blink.progress * dh * 0.009);

          ctx.fillStyle = "#382921"; // Natural skin crease tone
          ctx.beginPath();
          ctx.ellipse(leftEyeX, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.ellipse(rightEyeX, eyeY, eyeRx, eyeRy, 0, 0, Math.PI * 2);
          ctx.fill();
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
