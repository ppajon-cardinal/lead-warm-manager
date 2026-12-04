import React from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}

export function SegmentedControl<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center p-[3px] rounded-md bg-surface-muted gap-[2px]",
        className
      )}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex items-center gap-2 h-[var(--control-sm)] px-3 rounded-sm text-[13px] leading-[18px] cursor-pointer whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ease-out",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
              isActive
                ? "bg-surface text-ink font-semibold shadow-xs"
                : "bg-transparent text-ink-muted font-medium hover:text-ink"
            )}
          >
            <span>{opt.label}</span>
            {typeof opt.count === "number" && (
              <span className="tabular-nums text-ink-subtle font-normal">
                {opt.count.toLocaleString("es-AR")}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
