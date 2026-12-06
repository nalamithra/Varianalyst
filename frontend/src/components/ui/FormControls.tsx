import type { InputHTMLAttributes, SelectHTMLAttributes } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function TextInput({ label, className = "", ...rest }: InputProps) {
  return (
    <label className="block space-y-1.5 text-xs">
      {label && <span className="block font-medium va-text-secondary">{label}</span>}
      <input
        className={`w-full rounded-lg border va-border va-elevated px-3 py-2 text-xs text-[#F0F0F2] placeholder:text-[#707585] focus:border-[#9274D8] focus:outline-none ${className}`}
        {...rest}
      />
    </label>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export function SelectInput({ label, className = "", children, ...rest }: SelectProps) {
  return (
    <label className="block space-y-1.5 text-xs">
      {label && <span className="block font-medium va-text-secondary">{label}</span>}
      <select
        className={`w-full rounded-lg border va-border va-elevated px-3 py-2 text-xs text-[#F0F0F2] focus:border-[#9274D8] focus:outline-none ${className}`}
        {...rest}
      >
        {children}
      </select>
    </label>
  );
}

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function CheckboxControl({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: CheckboxProps) {
  return (
    <label
      className={`flex items-start gap-2.5 text-xs ${
        disabled ? "opacity-50" : "cursor-pointer"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#0B0C10] accent-[#9274D8]"
      />
      <span>
        <span className="block font-medium text-[#F0F0F2]">{label}</span>
        {description && <span className="mt-0.5 block va-text-muted">{description}</span>}
      </span>
    </label>
  );
}
