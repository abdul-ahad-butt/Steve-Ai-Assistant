import React, { useEffect, useRef } from "react";

interface Ambient3DStageProps {
  intensity?: "subtle" | "normal";
}

interface StarParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
}

/**
 * Lightweight 60 FPS GPU-throttled neural ambient backdrop.
 * Automatically disables heavy motion when prefers-reduced-motion is set
 * or deviceMemory is constrained.
 */
export const Ambient3DStage: React.FC<Ambient3DStageProps> = ({ intensity = "subtle" }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const navAny = navigator as Navigator & { deviceMemory?: number };
    const lowSpec = (navAny.deviceMemory && navAny.deviceMemory <= 2) || window.innerWidth < 480;
    const starCount = reducedMotion ? 16 : lowSpec ? 22 : intensity === "normal" ? 44 : 30;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let mouseX = 0.5;
    let mouseY = 0.5;

    const stars: StarParticle[] = Array.from({ length: starCount }, (_, idx) => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.25 + Math.random() * 0.75,
      vx: (Math.random() - 0.5) * 0.00018,
      vy: (Math.random() - 0.5) * 0.00014,
      radius: idx % 5 === 0 ? 2.1 : 1.25,
      hue: idx % 3 === 0 ? 186 : idx % 3 === 1 ? 160 : 258,
    }));

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!width || !height) return;
      mouseX = e.clientX / width;
      mouseY = e.clientY / height;
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    let lastDraw = 0;
    const render = (now: number) => {
      if (!reducedMotion) {
        rafId = requestAnimationFrame(render);
      }
      if (now - lastDraw < 28 && lastDraw !== 0) return;
      lastDraw = now;

      ctx.clearRect(0, 0, width, height);

      // Soft radial obsidian-cyan depth mist
      const px = width * (0.25 + mouseX * 0.5);
      const py = height * (0.2 + mouseY * 0.45);
      const mist = ctx.createRadialGradient(px, py, 20, px, py, Math.max(width, height) * 0.6);
      mist.addColorStop(0, "rgba(6, 182, 212, 0.075)");
      mist.addColorStop(0.45, "rgba(16, 185, 129, 0.035)");
      mist.addColorStop(1, "rgba(6, 9, 19, 0)");
      ctx.fillStyle = mist;
      ctx.fillRect(0, 0, width, height);

      const offsetX = (mouseX - 0.5) * 28;
      const offsetY = (mouseY - 0.5) * 20;

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        if (!reducedMotion) {
          s.x = (s.x + s.vx + 1) % 1;
          s.y = (s.y + s.vy + 1) % 1;
        }
        const sx = s.x * width + offsetX * s.z;
        const sy = s.y * height + offsetY * s.z;
        const alpha = 0.14 + s.z * 0.28;

        ctx.beginPath();
        ctx.arc(sx, sy, s.radius * s.z, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${s.hue}, 88%, 68%, ${alpha})`;
        ctx.fill();
      }
    };

    render(0);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", handlePointerMove);
    };
  }, [intensity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 opacity-85"
    />
  );
};
