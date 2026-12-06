"use client"

import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"

/**
 * Done-of-total bar (design spec 0). The fill glides when the numbers change,
 * never on first paint; it turns green at 100%.
 */
export function ProgressBar({
  done,
  total,
  className,
}: {
  done: number
  total: number
  className?: string
}) {
  const percent = total > 0 ? Math.min(100, (done / total) * 100) : 0
  const complete = total > 0 && done >= total
  // Off for the first paint so the bar renders at its value without a sweep.
  const [animate, setAnimate] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setAnimate(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div
      role="img"
      aria-label={`${done} of ${total} tickets done`}
      className={cn(
        "h-1.5 overflow-hidden rounded-full bg-foreground/[0.08] dark:bg-white/[0.10]",
        className
      )}
    >
      <div
        className={cn(
          "h-full rounded-full",
          complete ? "bg-emerald-500 dark:bg-emerald-400" : "bg-foreground/70",
          animate &&
            "transition-[width] duration-(--mt-dur-data) ease-(--mt-ease-out) motion-reduce:transition-none"
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}
