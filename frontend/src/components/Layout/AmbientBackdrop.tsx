import { useEffect, useRef } from "react";

/**
 * Restrained cursor-reactive spotlight and ultra-subtle parallax backdrop.
 * Mutates GPU-composited styles via refs inside requestAnimationFrame to avoid
 * React re-renders, and automatically disables pointer motion on touch or
 * prefers-reduced-motion devices.
 */
export function AmbientBackdrop() {
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const parallaxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarsePointer =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;

    if (reducedMotion || coarsePointer) return;

    let targetX = window.innerWidth * 0.52;
    let targetY = window.innerHeight * 0.28;
    let currentX = targetX;
    let currentY = targetY;
    let frameId: number | null = null;
    let active = true;

    const updateFrame = () => {
      if (!active) return;
      currentX += (targetX - currentX) * 0.12;
      currentY += (targetY - currentY) * 0.12;

      if (spotlightRef.current) {
        spotlightRef.current.style.background = `radial-gradient(680px circle at ${currentX.toFixed(
          1
        )}px ${currentY.toFixed(
          1
        )}px, rgba(146, 116, 216, 0.068), rgba(145, 185, 217, 0.028) 38%, transparent 72%)`;
      }

      if (parallaxRef.current) {
        const vw = Math.max(window.innerWidth, 1);
        const vh = Math.max(window.innerHeight, 1);
        const normX = currentX / vw - 0.5;
        const normY = currentY / vh - 0.5;
        const shiftX = (-normX * 14).toFixed(2);
        const shiftY = (-normY * 14).toFixed(2);
        parallaxRef.current.style.transform = `translate3d(${shiftX}px, ${shiftY}px, 0)`;
      }

      if (Math.abs(targetX - currentX) > 0.35 || Math.abs(targetY - currentY) > 0.35) {
        frameId = window.requestAnimationFrame(updateFrame);
      } else {
        frameId = null;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== "mouse") return;
      targetX = event.clientX;
      targetY = event.clientY;
      if (frameId === null) {
        frameId = window.requestAnimationFrame(updateFrame);
      }
    };

    updateFrame();
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    return () => {
      active = false;
      window.removeEventListener("pointermove", onPointerMove);
      if (frameId !== null) window.cancelAnimationFrame(frameId);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Static editorial ambient horizon */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(1200px 540px at 50% -120px, rgba(146, 116, 216, 0.055), rgba(145, 185, 217, 0.025) 45%, transparent 78%)",
        }}
      />
      {/* Subtle transform-only parallax decorative grid & micro-dots */}
      <div
        ref={parallaxRef}
        className="va-editorial-grid absolute -inset-6 opacity-55 will-change-transform"
      />
      {/* Soft cursor-following radial illumination */}
      <div
        ref={spotlightRef}
        className="absolute inset-0 transition-opacity duration-500"
      />
    </div>
  );
}
