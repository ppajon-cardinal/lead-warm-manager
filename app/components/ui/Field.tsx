import React from "react";
import { cn } from "@/lib/utils";

export type ControlSize = "sm" | "md";

export interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  controlSize?: ControlSize;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  controlSize?: ControlSize;
}

const SIZE_CLASSES: Record<ControlSize, string> = {
  sm: "h-[var(--control-sm)] px-3 text-[13px] leading-[18px] rounded-sm",
  md: "h-[var(--control-md)] px-3 text-[14px] leading-[20px] rounded-md",
};

const BASE_CLASSES =
  "w-full bg-surface text-ink border border-border-strong placeholder:text-ink-subtle transition-[border-color,box-shadow] duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-45 disabled:cursor-not-allowed";

export const Field = React.forwardRef<HTMLInputElement, FieldProps>(
  ({ className, controlSize = "md", ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={cn(BASE_CLASSES, SIZE_CLASSES[controlSize], className)}
        {...props}
      />
    );
  }
);

Field.displayName = "Field";

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, controlSize = "md", ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          BASE_CLASSES,
          SIZE_CLASSES[controlSize],
          "cursor-pointer",
          className
        )}
        {...props}
      />
    );
  }
);

Select.displayName = "Select";
