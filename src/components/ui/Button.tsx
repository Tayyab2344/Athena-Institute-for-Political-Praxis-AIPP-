import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "outlineLight"
  | "gold"
  | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-[#0D2C49] text-white border border-transparent hover:bg-[#081D2E] hover:shadow-md",
  secondary:
    "bg-[#F7F7F7] text-[#0D2C49] border border-[#D9DEE2] hover:bg-[#EBF1F8] hover:border-[#0D2C49]/40",
  outline:
    "border border-[#D9DEE2] bg-white text-[#0D2C49] hover:border-[#0D2C49] hover:bg-[#0D2C49] hover:text-white hover:shadow-sm",
  outlineLight:
    "border border-white/30 bg-white/5 text-white backdrop-blur-xs hover:border-white hover:bg-white/15",
  gold:
    "bg-[#B09C4B] text-[#081D2E] border border-transparent hover:bg-white hover:text-[#081D2E] hover:shadow-lg",
  ghost: "text-[#0D2C49] hover:bg-[#EBF1F8]",
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: "min-h-[44px] sm:min-h-10 px-4 text-xs tracking-[0.02em]",
  md: "min-h-[44px] px-6 text-sm tracking-[0.01em]",
  lg: "min-h-[48px] sm:min-h-[52px] px-7 text-[0.9375rem] tracking-[0.01em]",
};

export function buttonStyles({
  variant = "primary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    "group inline-flex items-center justify-center gap-2 rounded-full font-sans font-semibold leading-none whitespace-nowrap transition-all duration-200 ease-out hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B09C4B] focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
    variantStyles[variant],
    sizeStyles[size],
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export default function Button({
  className,
  variant = "primary",
  size = "md",
  ...props
}: ButtonProps) {
  return <button className={buttonStyles({ variant, size, className })} {...props} />;
}
