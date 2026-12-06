/**
 * Zero-rerender shared mutable state for the Hero pointer force-field,
 * click/tap shockwave pulse, and idle Lissajous virtual cursor.
 */
export interface HeroPointerState {
  /** Normalized viewport coordinates [-1, 1] */
  ndcX: number;
  ndcY: number;
  /** Raw client coordinates for custom cursor & spotlight */
  clientX: number;
  clientY: number;
  /** Whether a real pointer event has occurred recently */
  hasPointer: boolean;
  /** Timestamp (performance.now()) of last real pointer movement */
  lastPointerTime: number;
  /** Shockwave epicenter in normalized viewport coordinates [-1, 1] */
  shockNdcX: number;
  shockNdcY: number;
  /** Shockwave trigger timestamp in seconds (performance.now() / 1000) */
  shockStartSec: number;
  /** Active interactive micro-label under desktop pointer */
  cursorLabel: string | null;
  cursorExpanded: boolean;
}

export function createHeroPointerState(): HeroPointerState {
  const initialX = typeof window !== "undefined" ? window.innerWidth * 0.62 : 720;
  const initialY = typeof window !== "undefined" ? window.innerHeight * 0.48 : 420;
  return {
    ndcX: 0.24,
    ndcY: 0.04,
    clientX: initialX,
    clientY: initialY,
    hasPointer: false,
    lastPointerTime: 0,
    shockNdcX: 0.22,
    shockNdcY: 0.0,
    shockStartSec: -999,
    cursorLabel: null,
    cursorExpanded: false,
  };
}

/** Deterministic GPU tier / mobile adaptive particle count (10k - 100k range). */
export function selectAdaptiveParticleCount(): number {
  if (typeof window === "undefined") return 55_000;
  const isMobile = window.innerWidth < 768;
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
  const mem =
    typeof navigator !== "undefined" && "deviceMemory" in navigator
      ? Number((navigator as { deviceMemory?: number }).deviceMemory || 4)
      : 4;

  if (isMobile) return 14_000;
  if (cores >= 8 && mem >= 8 && window.innerWidth >= 1200) return 75_000;
  if (cores >= 4 && mem >= 4) return 55_000;
  return 40_000;
}

export function detectWebGLSupport(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}
