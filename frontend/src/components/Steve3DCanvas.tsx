import React, { useRef, useEffect, useState, useCallback } from "react";
import type { SteveEmotion } from "../lib/api";

export type CharacterStatus = "idle" | "listening" | "thinking" | "speaking";

interface Steve3DCanvasProps {
  status: CharacterStatus;
  audioLevel?: number; // 0.0 to 1.0 live audio amplitude
  emotion?: SteveEmotion;
  className?: string;
  interactive?: boolean;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

export const Steve3DCanvas: React.FC<Steve3DCanvasProps> = ({
  status,
  audioLevel = 0,
  emotion = "happy",
  className = "",
  interactive = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Chroma-keyed offscreen canvases
  const frontCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sideCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isLoadedRef = useRef(false);

  // 3D Parallax & Camera state
  const mouseRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });
  const [hasLoaded, setHasLoaded] = useState(false);

  // Particles state
  const particlesRef = useRef<Particle[]>([]);

  // Blinking state
  const blinkStateRef = useRef({
    isBlinking: false,
    progress: 0, // 0 to 1
    nextBlinkTime: Date.now() + 2500,
  });

  // Smooth speaking amplitude
  const smoothAudioRef = useRef(0);

  // Pose blend (0: Front, 1: 3/4 Side Profile for thinking)
  const poseBlendRef = useRef(0);

  // Load and chroma-key character sheet
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = "/steve/steve-character.jpg";

    img.onload = () => {
      const fullW = img.naturalWidth || img.width;
      const fullH = img.naturalHeight || img.height;
      const panelW = Math.floor(fullW / 3);
      const panelH = fullH;

      // Helper to chroma-key background pixels
      const processPanel = (sourceX: number): HTMLCanvasElement => {
        const offCanvas = document.createElement("canvas");
        offCanvas.width = panelW;
        offCanvas.height = panelH;
        const ctx = offCanvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return offCanvas;

        ctx.drawImage(img, sourceX, 0, panelW, panelH, 0, 0, panelW, panelH);
        const imgData = ctx.getImageData(0, 0, panelW, panelH);
        const d = imgData.data;

        // Strip white studio background with smooth edge feathering
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];

          // Whiteness metric
          const minVal = Math.min(r, g, b);
          const maxVal = Math.max(r, g, b);
          const colorDiff = maxVal - minVal;

          // Pure or near-pure white background
          if (minVal > 212 && colorDiff < 28) {
            if (minVal >= 238) {
              d[i + 3] = 0; // Fully transparent
            } else {
              // Smooth alpha feather
              const factor = (minVal - 212) / 26;
              d[i + 3] = Math.round(255 * (1 - factor));
              // Slight despill dark tint so edge doesn't show bright halo
              d[i] = Math.round(r * 0.45);
              d[i + 1] = Math.round(g * 0.45);
              d[i + 2] = Math.round(b * 0.45);
            }
          }
        }

        ctx.putImageData(imgData, 0, 0);
        return offCanvas;
      };

      // Extract Front (Panel 1) and 3/4 Profile (Panel 2)
      frontCanvasRef.current = processPanel(0);
      sideCanvasRef.current = processPanel(panelW);
      isLoadedRef.current = true;
      setHasLoaded(true);
    };

    // Initialize 3D Floating Particles
    const particles: Particle[] = [];
    for (let i = 0; i < 45; i++) {
      particles.push({
        x: (Math.random() - 0.5) * 500,
        y: (Math.random() - 0.5) * 600,
        z: Math.random() * 400 + 50,
        vx: (Math.random() - 0.5) * 0.4,
        vy: -Math.random() * 0.6 - 0.2,
        size: Math.random() * 2.5 + 1,
        alpha: Math.random() * 0.6 + 0.2,
      });
    }
    particlesRef.current = particles;
  }, []);

  // Mouse Parallax Listeners
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    mouseRef.current.targetX = nx;
    mouseRef.current.targetY = ny;
  }, []);

  const handleMouseLeave = useCallback(() => {
    mouseRef.current.targetX = 0;
    mouseRef.current.targetY = 0;
  }, []);

  // 60-FPS Render Loop
  useEffect(() => {
    let animId: number;
    let startTime = performance.now();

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

      // Smooth mouse lerp
      mouseRef.current.x += (mouseRef.current.targetX - mouseRef.current.x) * 0.08;
      mouseRef.current.y += (mouseRef.current.targetY - mouseRef.current.y) * 0.08;
      const camYaw = mouseRef.current.x * 0.12; // radians
      const camPitch = -mouseRef.current.y * 0.08;

      // Smooth audio amplitude
      const rawAmp = status === "speaking" ? Math.max(audioLevel, 0.15 + 0.25 * Math.abs(Math.sin(time * 14))) : audioLevel;
      smoothAudioRef.current += (rawAmp - smoothAudioRef.current) * 0.25;
      const amp = smoothAudioRef.current;

      // Pose blend for Thinking state (0 = front, 1 = 3/4 profile)
      const targetPoseBlend = status === "thinking" ? 1 : 0;
      poseBlendRef.current += (targetPoseBlend - poseBlendRef.current) * 0.08;
      const poseBlend = poseBlendRef.current;

      // Eye Blinking logic
      const blink = blinkStateRef.current;
      if (now > blink.nextBlinkTime && !blink.isBlinking) {
        blink.isBlinking = true;
        blink.progress = 0;
      }
      if (blink.isBlinking) {
        blink.progress += 0.14;
        if (blink.progress >= 1) {
          blink.isBlinking = false;
          blink.progress = 0;
          blink.nextBlinkTime = now + 3200 + Math.random() * 2200;
        }
      }

      // --- CLEAR CANVAS ---
      ctx.clearRect(0, 0, width, height);

      // --- 1. 3D HOLODECK ENVIRONMENT & FLOOR GRID ---
      // Radial cyber aura centered behind Steve's chest
      const auraColor =
        status === "speaking"
          ? "rgba(0, 240, 255, "
          : status === "listening"
          ? "rgba(16, 185, 129, "
          : status === "thinking"
          ? "rgba(168, 85, 247, "
          : "rgba(14, 165, 233, ";

      const auraRadius = width * (0.45 + amp * 0.15);
      const auraGradient = ctx.createRadialGradient(
        width * 0.5 + camYaw * 30,
        height * 0.45,
        10,
        width * 0.5 + camYaw * 30,
        height * 0.45,
        auraRadius
      );
      auraGradient.addColorStop(0, auraColor + "0.32)");
      auraGradient.addColorStop(0.5, auraColor + "0.10)");
      auraGradient.addColorStop(1, "rgba(5, 11, 20, 0)");

      ctx.fillStyle = auraGradient;
      ctx.fillRect(0, 0, width, height);

      // 3D Perspective Floor Grid
      const horizonY = height * 0.68;
      ctx.strokeStyle = "rgba(0, 240, 255, 0.12)";
      ctx.lineWidth = 1;

      // Transverse perspective lines
      for (let y = horizonY; y < height; y += (y - horizonY + 8) * 0.32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Converging depth lines
      const vanishingX = width * 0.5 + camYaw * 40;
      for (let x = -width * 0.5; x <= width * 1.5; x += 45) {
        ctx.beginPath();
        ctx.moveTo(vanishingX, horizonY);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      // --- 2. 3D FLOATING DEPTH PARTICLES ---
      ctx.fillStyle = auraColor + "0.8)";
      for (const p of particlesRef.current) {
        p.y += p.vy;
        p.x += p.vx;
        if (p.y < -300) p.y = 300;
        if (p.x < -250) p.x = 250;
        if (p.x > 250) p.x = -250;

        // 3D perspective projection
        const fov = 350;
        const scale = fov / (fov + p.z);
        const projX = width * 0.5 + (p.x + camYaw * 120) * scale;
        const projY = height * 0.45 + (p.y + camPitch * 100) * scale;

        ctx.globalAlpha = p.alpha * scale;
        ctx.beginPath();
        ctx.arc(projX, projY, Math.max(1, p.size * scale), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1.0;

      // --- 3. 3D MULTI-BONE ARTICULATED CHARACTER RIG ---
      if (isLoadedRef.current && frontCanvasRef.current && sideCanvasRef.current) {
        const frontCanvas = frontCanvasRef.current;
        const sideCanvas = sideCanvasRef.current;
        const panelW = frontCanvas.width;
        const panelH = frontCanvas.height;

        // Continuous 3D Breathing & Idle Sway
        const breathY = Math.sin(time * 2.2) * 2.5;
        const breathScale = 1 + Math.sin(time * 2.2) * 0.008;
        const shoulderSwayX = Math.sin(time * 1.6) * 1.8;

        // 3D Head rotation & gestures
        let headNod = 0;
        let headBobX = 0;
        let headTiltZ = 0;

        if (status === "listening") {
          // Attentive rhythmic nodding
          headNod = Math.sin(time * 3.2) * 3.5;
        } else if (status === "speaking") {
          // Speech cadence gesture
          headNod = Math.sin(time * 6.0) * (3 + amp * 6);
          headBobX = Math.cos(time * 3.0) * (2 + amp * 3);
          headTiltZ = Math.sin(time * 2.5) * 0.025;
        } else if (status === "thinking") {
          // Slight upward reflective tilt
          headNod = -4;
          headTiltZ = 0.04;
        }

        // 3D Lip-Sync & Jaw Articulation
        const syllableOscillation = status === "speaking" ? Math.sin(time * 28) * amp : 0;
        const jawDisplacement = Math.max(0, amp * 16 + syllableOscillation * 6);

        // Calculate destination character scale and positioning (zoom on upper-body portrait)
        const targetH = height * 1.35;
        const scale = targetH / panelH;
        const targetW = panelW * scale;

        const charCenterX = width * 0.5 + camYaw * 35 + shoulderSwayX;
        const charBaseY = height * 0.08 + camPitch * 25;

        // Render helper that blends between Front and Side panels
        const drawRigSegment = (
          sy: number,
          sh: number,
          destOffsetY: number,
          destOffsetX: number,
          extraScaleY = 1,
          rotZ = 0,
          pivotX = 0,
          pivotY = 0
        ) => {
          ctx.save();
          const drawW = targetW;
          const drawH = sh * scale * extraScaleY;
          const dx = charCenterX - drawW * 0.5 + destOffsetX;
          const dy = charBaseY + sy * scale + destOffsetY;

          if (rotZ !== 0) {
            const px = dx + drawW * pivotX;
            const py = dy + drawH * pivotY;
            ctx.translate(px, py);
            ctx.rotate(rotZ);
            ctx.translate(-px, -py);
          }

          // Blend front & side
          if (poseBlend < 0.98) {
            ctx.globalAlpha = 1 - poseBlend;
            ctx.drawImage(frontCanvas, 0, sy, panelW, sh, dx, dy, drawW, drawH);
          }
          if (poseBlend > 0.02) {
            ctx.globalAlpha = poseBlend;
            ctx.drawImage(sideCanvas, 0, sy, panelW, sh, dx, dy, drawW, drawH);
          }

          ctx.restore();
        };

        // BONE 1: Torso, Shoulders & Chest (Breathes and sways)
        // From neck (y: 28% of panel) to waist/legs (y: 100%)
        const torsoSy = Math.floor(panelH * 0.28);
        const torsoSh = panelH - torsoSy;
        drawRigSegment(
          torsoSy,
          torsoSh,
          breathY,
          0,
          breathScale,
          camYaw * 0.03,
          0.5,
          0.2
        );

        // BONE 2: Upper Head, Eyes & Forehead (Nods, rotates in 3D)
        // From top of head (y: 0) to below nose (y: 23% of panel)
        const headSy = 0;
        const headSh = Math.floor(panelH * 0.225);
        drawRigSegment(
          headSy,
          headSh,
          breathY * 0.5 + headNod,
          headBobX,
          1,
          camYaw * 0.08 + headTiltZ,
          0.5,
          0.8
        );

        // BONE 3: Lower Jaw, Mouth & Chin (Articulates with Audio Level!)
        // From upper lip / nose base (y: 22.5%) to chin / collar (y: 29%)
        const jawSy = Math.floor(panelH * 0.225);
        const jawSh = Math.floor(panelH * 0.065);
        const jawExtraScale = 1 + (jawDisplacement / (jawSh * scale)) * 0.8;

        drawRigSegment(
          jawSy,
          jawSh,
          breathY * 0.5 + headNod + jawDisplacement,
          headBobX,
          jawExtraScale,
          camYaw * 0.08 + headTiltZ,
          0.5,
          0.0
        );

        // 3D Dynamic Lip-Sync Mouth Opening Cavity (Renders live mouth aperture)
        if (jawDisplacement > 1.5) {
          ctx.save();
          const mouthCenterX = charCenterX + headBobX + (poseBlend > 0.5 ? targetW * 0.02 : 0);
          const mouthCenterY = charBaseY + panelH * 0.245 * scale + breathY * 0.5 + headNod + jawDisplacement * 0.45;
          const mouthW = targetW * 0.075 + amp * 4;
          const mouthH = Math.max(1, jawDisplacement * 0.45);

          ctx.fillStyle = "rgba(10, 10, 14, 0.95)";
          ctx.beginPath();
          ctx.ellipse(mouthCenterX, mouthCenterY, mouthW, mouthH, 0, 0, Math.PI * 2);
          ctx.fill();

          // Subtle internal acoustic resonance glow
          ctx.fillStyle = auraColor + "0.35)";
          ctx.beginPath();
          ctx.ellipse(mouthCenterX, mouthCenterY, mouthW * 0.6, mouthH * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Natural Human Eye Blinking (Curves over eyelids)
        if (blink.isBlinking) {
          ctx.save();
          const blinkHeight = Math.sin(blink.progress * Math.PI) * 5;
          const eyeY = charBaseY + panelH * 0.185 * scale + breathY * 0.5 + headNod;
          const leftEyeX = charCenterX + headBobX - targetW * (poseBlend > 0.5 ? 0.01 : 0.065);
          const rightEyeX = charCenterX + headBobX + targetW * (poseBlend > 0.5 ? 0.09 : 0.065);
          const eyeW = targetW * 0.045;

          ctx.fillStyle = "#2d231e"; // Natural skin eyelid crease tone
          ctx.beginPath();
          ctx.ellipse(leftEyeX, eyeY, eyeW, Math.max(1, blinkHeight), 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.ellipse(rightEyeX, eyeY, eyeW, Math.max(1, blinkHeight), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Volumetric Holographic Rim Lighting Silhouette
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const rimGrad = ctx.createLinearGradient(0, charBaseY, width, charBaseY + targetH);
        rimGrad.addColorStop(0, auraColor + "0.15)");
        rimGrad.addColorStop(0.5, "transparent");
        rimGrad.addColorStop(1, auraColor + "0.22)");
        ctx.fillStyle = rimGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // --- 4. TELEMETRY SCAN LINES & VIGNETTE ---
      // Subtle cyber scan lines
      ctx.fillStyle = "rgba(0, 0, 0, 0.03)";
      for (let y = 0; y < height; y += 4) {
        ctx.fillRect(0, y, width, 1.5);
      }

      // Bottom fade vignette so character grounds into bottom interface cleanly
      const bottomFade = ctx.createLinearGradient(0, height - 70, 0, height);
      bottomFade.addColorStop(0, "rgba(5, 11, 20, 0)");
      bottomFade.addColorStop(1, "rgba(5, 11, 20, 0.95)");
      ctx.fillStyle = bottomFade;
      ctx.fillRect(0, height - 70, width, 70);

      ctx.restore();
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [status, audioLevel, emotion]);

  return (
    <div
      ref={containerRef}
      onMouseMove={interactive ? handleMouseMove : undefined}
      onMouseLeave={interactive ? handleMouseLeave : undefined}
      className={`relative w-full h-full flex items-center justify-center overflow-hidden select-none cursor-pointer ${className}`}
      style={{ perspective: "1000px" }}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block object-contain transition-opacity duration-500"
        style={{
          opacity: hasLoaded ? 1 : 0,
        }}
      />

      {/* Loading Shimmer while Chroma-Keying passes execute */}
      {!hasLoaded && (
        <div className="absolute inset-0 flex flex-col items-center justify-center space-y-2 bg-[#050b14]/90">
          <div className="w-8 h-8 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
          <span className="text-[11px] font-mono text-cyan-300">Initializing 3D Character Mesh...</span>
        </div>
      )}
    </div>
  );
};
