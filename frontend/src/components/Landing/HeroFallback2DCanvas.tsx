import { useEffect, useRef } from "react";
import type { HeroPointerState } from "./heroPointerStore";

interface HeroFallback2DCanvasProps {
  pointerState: React.MutableRefObject<HeroPointerState>;
  reducedMotion: boolean;
  isCoarsePointer: boolean;
  paused: boolean;
}

interface Particle2D {
  angle: number;
  radiusNorm: number;
  speed: number;
  size: number;
  color: string;
  twinkleOffset: number;
}

const PALETTE = [
  "#4FB4FF",
  "#4FB4FF",
  "#4FB4FF",
  "#4FB4FF",
  "#4FB4FF",
  "#9B7BFF",
  "#9B7BFF",
  "#9B7BFF",
  "#DCE6FF",
  "#E58BFF",
];

/**
 * Fallback 2D canvas spiral particle vortex used when WebGL is unavailable or fails,
 * preserving the identical color palette, dark empty void, cursor repulsion + shockwave,
 * and WCAG-AA left-column dimming.
 */
export function HeroFallback2DCanvas({
  pointerState,
  reducedMotion,
  isCoarsePointer,
  paused,
}: HeroFallback2DCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const count = typeof window !== "undefined" && window.innerWidth < 768 ? 1400 : 2800;
    const particles: Particle2D[] = Array.from({ length: count }, (_, idx) => {
      const arm = idx % 4;
      const t = Math.pow((idx * 0.6180339887) % 1, 0.85);
      const radiusNorm = 0.18 + t * 0.82; // ~18% inner void
      const spread = (((idx * 17) % 100) / 100 - 0.5) * (0.45 + radiusNorm * 0.55);
      const angle = (arm * Math.PI) / 2 + radiusNorm * 3.1 + spread;
      return {
        angle,
        radiusNorm,
        speed: 0.14 / (0.35 + radiusNorm * 0.9),
        size: idx % 9 === 0 ? 1.9 : 1.25,
        color: PALETTE[idx % PALETTE.length],
        twinkleOffset: idx * 0.37,
      };
    });

    let width = 1280;
    let height = 720;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(window.innerWidth, 320);
      height = Math.max(window.innerHeight, 480);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    let rafId: number | null = null;
    let smoothPx = width * 0.62;
    let smoothPy = height * 0.48;
    const startMs = performance.now();

    const renderFrame = (nowMs: number) => {
      const elapsedSec = (nowMs - startMs) * 0.001;
      const state = pointerState.current;

      ctx.fillStyle = "#03030C";
      ctx.fillRect(0, 0, width, height);

      const cx = width >= 900 ? width * 0.62 : width * 0.5;
      const cy = height * 0.5;
      const maxR = Math.min(width, height) * (width >= 900 ? 0.48 : 0.44);

      const idleAge = nowMs - state.lastPointerTime;
      const targetPx =
        !isCoarsePointer && state.hasPointer && idleAge < 2200
          ? state.clientX
          : cx + Math.sin(elapsedSec * 0.55) * maxR * 0.42;
      const targetPy =
        !isCoarsePointer && state.hasPointer && idleAge < 2200
          ? state.clientY
          : cy + Math.sin(elapsedSec * 0.85 + 1.1) * maxR * 0.28;

      smoothPx += (targetPx - smoothPx) * 0.1;
      smoothPy += (targetPy - smoothPy) * 0.1;

      const shockAge = elapsedSec - state.shockStartSec;
      const shockActive = shockAge >= 0 && shockAge < 1.35;
      const shockOriginX = (state.shockNdcX * 0.5 + 0.5) * width;
      const shockOriginY = (-state.shockNdcY * 0.5 + 0.5) * height;
      const shockRingR = shockAge * 480;

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const curAngle = reducedMotion ? p.angle : p.angle + elapsedSec * p.speed * 0.45;
        const r = p.radiusNorm * maxR;
        let x = cx + Math.cos(curAngle) * r * 1.12;
        let y = cy + Math.sin(curAngle) * r * 0.68;

        let alpha = 0.82 * (1.08 - p.radiusNorm * 0.72);
        let size = p.size;

        if (!reducedMotion && !isCoarsePointer) {
          const dx = x - smoothPx;
          const dy = y - smoothPy;
          const dist = Math.hypot(dx, dy);
          if (dist < 130 && dist > 0.5) {
            const falloff = Math.pow(1 - dist / 130, 1.8);
            x += (dx / dist) * falloff * 38 - (dy / dist) * falloff * 26;
            y += (dy / dist) * falloff * 38 + (dx / dist) * falloff * 26;
            alpha = Math.min(1, alpha + falloff * 0.35);
            size += falloff * 1.1;
          }
        }

        if (!reducedMotion && shockActive) {
          const sdx = x - shockOriginX;
          const sdy = y - shockOriginY;
          const sdist = Math.hypot(sdx, sdy);
          const ringDiff = sdist - shockRingR;
          if (Math.abs(ringDiff) < 90 && sdist > 1) {
            const pulse = Math.exp(-(ringDiff * ringDiff) / 1800) * (1 - shockAge / 1.35);
            x += (sdx / sdist) * pulse * 46;
            y += (sdy / sdist) * pulse * 46;
          }
        }

        // Dim left column (~45%) for WCAG AA headline legibility
        if (x < width * 0.44) {
          alpha *= 0.45;
        }

        if (!reducedMotion) {
          alpha *= 0.82 + 0.18 * Math.sin(elapsedSec * 2.1 + p.twinkleOffset);
        }

        ctx.globalAlpha = Math.max(0.06, Math.min(0.95, alpha));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!reducedMotion && !paused) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    if (reducedMotion || paused) {
      renderFrame(performance.now());
    } else {
      rafId = window.requestAnimationFrame(renderFrame);
    }

    return () => {
      window.removeEventListener("resize", resize);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [pointerState, reducedMotion, isCoarsePointer, paused]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 block h-full w-full"
    />
  );
}
