import React from "react";
import { cn } from "@/lib/utils";

export type CardVariant = "default" | "brand";

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  as?: "div" | "section" | "article" | "aside";
  variant?: CardVariant;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: "bg-surface text-ink border border-border shadow-sm",
  brand: "bg-brand text-on-brand border border-brand-hover shadow-sm",
};

export function Card({
  as: Component = "section",
  variant = "default",
  className,
  children,
  ...props
}: CardProps) {
  return (
    <Component
      className={cn("rounded-lg", VARIANT_CLASSES[variant], className)}
      {...props}
    >
      {children}
    </Component>
  );
}
