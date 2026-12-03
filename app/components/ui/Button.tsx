import React from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-brand text-on-brand border border-olive hover:bg-brand-hover",
  secondary:
    "bg-surface text-ink border border-border-strong shadow-xs hover:bg-surface-muted",
  ghost:
    "bg-transparent text-brand-ink border border-transparent hover:bg-brand-soft",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-[var(--control-sm)] px-3 text-[13px] leading-[18px] rounded-sm",
  md: "h-[var(--control-md)] px-[18px] text-[14px] leading-[20px] rounded-md",
  lg: "h-[var(--control-lg)] px-[18px] text-[14px] leading-[20px] rounded-md",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap cursor-pointer select-none",
          "transition-[background-color,box-shadow,color] duration-150 ease-out",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
          "disabled:opacity-45 disabled:cursor-not-allowed disabled:pointer-events-none",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";
