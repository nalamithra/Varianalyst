import { useMemo } from "react";

/**
 * Lightweight CSS-only ring of glowing points rendered immediately on #03030C
 * while WebGL chunks initialize, eliminating any blank flash.
 */
export function HeroStaticPoster() {
  const dots = useMemo(() => {
    const palette = ["#4FB4FF", "#4FB4FF", "#9B7BFF", "#DCE6FF", "#E58BFF"];
    return Array.from({ length: 48 }, (_, idx) => {
      const arm = idx % 3;
      const t = idx / 48;
      const radiusPct = 18 + t * 28;
      const angle = t * Math.PI * 3.4 + (arm * Math.PI * 2) / 3;
      const leftPct = 60 + Math.cos(angle) * radiusPct;
      const topPct = 50 + Math.sin(angle) * radiusPct * 0.72;
      const dim = leftPct < 45 ? 0.35 : 0.72;
      const color = palette[idx % palette.length];
      return {
        id: idx,
        left: `${Math.max(4, Math.min(96, leftPct)).toFixed(1)}%`,
        top: `${Math.max(8, Math.min(92, topPct)).toFixed(1)}%`,
        size: idx % 7 === 0 ? 3 : 2,
        color,
        opacity: dim,
      };
    });
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#03030C]"
    >
      {/* Faint violet atmospheric halo off-center around vortex */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(62% 58% at 62% 50%, rgba(139, 108, 240, 0.14), rgba(79, 180, 255, 0.05) 42%, rgba(3, 3, 12, 0) 76%)",
        }}
      />
      {/* Empty dark void core in the vortex middle */}
      <div
        className="absolute left-[61%] top-[50%] h-36 w-36 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#03030C]/90 blur-xl"
      />
      {dots.map((dot) => (
        <span
          key={dot.id}
          className="absolute rounded-full"
          style={{
            left: dot.left,
            top: dot.top,
            width: `${dot.size}px`,
            height: `${dot.size}px`,
            backgroundColor: dot.color,
            opacity: dot.opacity,
            boxShadow: `0 0 8px ${dot.color}`,
          }}
        />
      ))}
    </div>
  );
}
