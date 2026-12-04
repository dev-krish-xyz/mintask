import { cn } from "@/lib/utils"

import { progressTone, toneStroke } from "./home-styles"

type ProgressDialProps = {
  percent: number
  viewBox: number
  radius: number
  strokeWidth: number
  className?: string
  /** Accessible label; without one the dial is decorative. */
  label?: string
}

/** Circular progress in the app-wide violet / amber / green scale. */
export function ProgressDial({
  percent,
  viewBox,
  radius,
  strokeWidth,
  className,
  label,
}: ProgressDialProps) {
  const ratio = Math.min(1, Math.max(0, percent / 100))
  const length = 2 * Math.PI * radius
  const center = viewBox / 2

  return (
    <svg
      viewBox={`0 0 ${viewBox} ${viewBox}`}
      fill="none"
      strokeWidth={strokeWidth}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("shrink-0 -rotate-90", className)}
    >
      <circle cx={center} cy={center} r={radius} className="stroke-foreground/[0.07] dark:stroke-foreground/[0.12]" />
      {ratio > 0 ? (
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeLinecap="round"
          strokeDasharray={`${length * ratio} ${length}`}
          className={cn(
            "transition-[stroke-dasharray] duration-300 ease-out motion-reduce:transition-none",
            toneStroke[progressTone(percent)]
          )}
        />
      ) : null}
    </svg>
  )
}
