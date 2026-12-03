import React from "react";
import { cn } from "@/lib/utils";

export type GlassVariant = "light" | "strong" | "dark";
export type GlassRadius = "lg" | "xl";

export interface GlassPanelProps extends React.HTMLAttributes<HTMLElement> {
  as?: "div" | "aside" | "section" | "nav";
  variant?: GlassVariant;
  radius?: GlassRadius;
}

const VARIANT_CLASSES: Record<GlassVariant, string> = {
  light: "glass text-ink",
  strong: "glass-strong text-ink",
  dark: "glass-dark text-on-dark",
};

const RADIUS_CLASSES: Record<GlassRadius, string> = {
  lg: "rounded-lg",
  xl: "rounded-xl",
};

export function GlassPanel({
  as: Component = "div",
  variant = "light",
  radius = "xl",
  className,
  children,
  ...props
}: GlassPanelProps) {
  return (
    <Component
      className={cn(VARIANT_CLASSES[variant], RADIUS_CLASSES[radius], className)}
      {...props}
    >
      {children}
    </Component>
  );
}
