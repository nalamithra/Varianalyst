import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

type ButtonVariant = "primary" | "secondary" | "cyan" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#9274D8] text-[#0B0C10] font-semibold hover:bg-[#A187DF] border border-[#A992E2]/40 shadow-sm",
  secondary:
    "va-elevated border va-border text-[#F0F0F2] hover:bg-[#212636] hover:border-white/20",
  cyan:
    "bg-[#91B9D9]/15 text-[#B8D4EA] border border-[#91B9D9]/35 hover:bg-[#91B9D9]/22",
  ghost:
    "bg-transparent text-[#A1A5B3] border border-transparent hover:bg-white/[0.05] hover:text-[#F0F0F2]",
  danger:
    "bg-[#D78383]/15 text-[#EAB0B0] border border-[#D78383]/35 hover:bg-[#D78383]/22",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs rounded-lg gap-1.5",
  md: "px-4 py-2 text-xs font-medium rounded-lg gap-2",
  lg: "px-5 py-2.5 text-sm font-medium rounded-xl gap-2",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  icon,
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : icon}
      <span>{children}</span>
    </button>
  );
}
