import type { ReactNode } from "react";

export type BadgeVariant =
  | "violet"
  | "cyan"
  | "teal"
  | "emerald"
  | "amber"
  | "rose"
  | "slate";

interface BadgeProps {
  variant?: BadgeVariant;
  mono?: boolean;
  className?: string;
  children: ReactNode;
}

const BADGE_STYLES: Record<BadgeVariant, string> = {
  violet: "border-[#9274D8]/30 bg-[#9274D8]/12 text-[#C4B2ED]",
  cyan: "border-[#91B9D9]/30 bg-[#91B9D9]/12 text-[#B8D4EA]",
  teal: "border-[#79B99B]/30 bg-[#79B99B]/12 text-[#A8D6C0]",
  emerald: "border-[#79B99B]/35 bg-[#79B99B]/14 text-[#9FD3BA]",
  amber: "border-[#D6B477]/35 bg-[#D6B477]/14 text-[#E6CE9F]",
  rose: "border-[#D78383]/35 bg-[#D78383]/14 text-[#EAB0B0]",
  slate: "border-white/10 bg-white/[0.04] text-[#A1A5B3]",
};

export function Badge({
  variant = "slate",
  mono = false,
  className = "",
  children,
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-wide ${
        mono ? "font-mono" : ""
      } ${BADGE_STYLES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
