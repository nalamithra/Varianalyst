import { useEffect, useRef, useState } from "react";
import type { HeroPointerState } from "./heroPointerStore";

interface CustomCursorProps {
  pointerState: React.MutableRefObject<HeroPointerState>;
  enabled: boolean;
}

/**
 * Renders a faint lagging violet spotlight behind hero particles plus a precision
 * desktop dot + trailing ring cursor that expands with micro-labels over [data-cursor-label].
 * Automatically inactive on touch/coarse pointers and prefers-reduced-motion.
 */
export function CustomCursor({ pointerState, enabled }: CustomCursorProps) {
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!enabled) return;

    let rafId: number | null = null;
    const initX = pointerState.current.clientX;
    const initY = pointerState.current.clientY;
    let ringX = initX;
    let ringY = initY;
    let spotX = initX;
    let spotY = initY;
    let lastLabel: string | null = null;

    const tick = () => {
      const state = pointerState.current;

      if (state.cursorLabel !== lastLabel) {
        lastLabel = state.cursorLabel;
        setLabel(lastLabel);
      }

      const targetX = state.clientX;
      const targetY = state.clientY;

      // Trailing ring & lagging violet spotlight
      ringX += (targetX - ringX) * 0.18;
      ringY += (targetY - ringY) * 0.18;
      spotX += (targetX - spotX) * 0.085;
      spotY += (targetY - spotY) * 0.085;

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${targetX.toFixed(1)}px, ${targetY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ringX.toFixed(1)}px, ${ringY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
      if (spotlightRef.current) {
        spotlightRef.current.style.background = `radial-gradient(560px circle at ${spotX.toFixed(
          1
        )}px ${spotY.toFixed(
          1
        )}px, rgba(139, 108, 240, 0.095), rgba(79, 180, 255, 0.035) 38%, transparent 72%)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onEnter = () => setVisible(true);
    const onLeave = () => setVisible(false);

    document.addEventListener("mouseenter", onEnter);
    document.addEventListener("mouseleave", onLeave);
    if (pointerState.current.hasPointer) setVisible(true);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      document.removeEventListener("mouseenter", onEnter);
      document.removeEventListener("mouseleave", onLeave);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [enabled, pointerState]);

  if (!enabled) return null;

  const isExpanded = Boolean(label);

  return (
    <>
      {/* Faint lagging violet spotlight */}
      <div
        ref={spotlightRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[2]"
      />

      {/* Precision Cursor: white center dot */}
      <div
        ref={dotRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 z-50 h-1.5 w-1.5 rounded-full bg-[#F6F6FB] transition-opacity duration-200 ${
          visible && !isExpanded ? "opacity-95" : "opacity-0"
        }`}
      />

      {/* Precision Cursor: trailing ring with micro-label */}
      <div
        ref={ringRef}
        aria-hidden="true"
        className={`pointer-events-none fixed left-0 top-0 z-50 flex items-center justify-center rounded-full border transition-[width,height,border-color,background-color,opacity] duration-200 ease-out ${
          visible ? "opacity-100" : "opacity-0"
        } ${
          isExpanded
            ? "h-14 w-14 border-[#B58CFF]/75 bg-[#8B6CF0]/20 backdrop-blur-[2px]"
            : "h-8 w-8 border-[#F6F6FB]/35 bg-transparent"
        }`}
      >
        {label && (
          <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-[#F6F6FB]">
            {label}
          </span>
        )}
      </div>
    </>
  );
}
