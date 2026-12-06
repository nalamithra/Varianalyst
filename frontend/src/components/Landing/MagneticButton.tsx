import { useEffect, useRef, type ReactNode } from "react";

interface MagneticButtonProps {
  children: ReactNode;
  enabled?: boolean;
  rangePx?: number;
  strength?: number;
  className?: string;
}

/**
 * Subtle magnetic container that leans toward the pointer when within ~80px,
 * and rests neutrally when reducedMotion or coarse touch pointer is active.
 */
export function MagneticButton({
  children,
  enabled = true,
  rangePx = 80,
  strength = 0.24,
  className = "",
}: MagneticButtonProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!enabled || !el) return;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const edgeDist = Math.max(
        0,
        Math.hypot(
          Math.max(0, Math.abs(dx) - rect.width * 0.5),
          Math.max(0, Math.abs(dy) - rect.height * 0.5)
        )
      );

      if (edgeDist < rangePx) {
        const pull = (1 - edgeDist / rangePx) * strength;
        const tx = Math.max(-12, Math.min(12, dx * pull));
        const ty = Math.max(-10, Math.min(10, dy * pull));
        el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
      } else if (el.style.transform) {
        el.style.transform = "";
      }
    };

    const onReset = () => {
      if (el.style.transform) el.style.transform = "";
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("blur", onReset);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("blur", onReset);
      el.style.transform = "";
    };
  }, [enabled, rangePx, strength]);

  return (
    <div
      ref={wrapperRef}
      className={`inline-block transition-transform duration-200 ease-out will-change-transform ${className}`}
    >
      {children}
    </div>
  );
}
