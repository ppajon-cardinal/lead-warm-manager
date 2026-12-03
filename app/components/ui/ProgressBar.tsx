import React from "react";
import { cn } from "@/lib/utils";

export type ProgressTone = "olive" | "amber" | "ink" | "subtle";

export interface ProgressBarProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number;
  max?: number;
  label: string;
  tone?: ProgressTone;
}

const TONE_CLASSES: Record<ProgressTone, string> = {
  olive: "bg-olive",
  amber: "bg-chart-2",
  ink: "bg-ink",
  subtle: "bg-ink-subtle",
};

export function ProgressBar({
  value,
  max = 100,
  label,
  tone = "olive",
  className,
  ...props
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("progress-track h-2 w-full rounded-full overflow-hidden", className)}
      {...props}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-150 ease-out",
          TONE_CLASSES[tone]
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
