/** Focus ring shared by the custom buttons on the desktop home page (matches `Button`). */
export const focusRing =
  "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"

/** Hairline used for card borders and dividers on the desktop home page. */
export const hairline = "border-black/[0.06] dark:border-white/10"

export type ProgressTone = "low" | "mid" | "done"

/** Same thresholds as the tickets `ProgressRing`: violet under 50%, amber to 99%, green at 100%. */
export function progressTone(percent: number): ProgressTone {
  if (percent >= 100) return "done"
  if (percent >= 50) return "mid"
  return "low"
}

export const toneStroke: Record<ProgressTone, string> = {
  low: "stroke-violet-500 dark:stroke-violet-400",
  mid: "stroke-amber-500 dark:stroke-amber-400",
  done: "stroke-emerald-500 dark:stroke-emerald-400",
}

export const toneFill: Record<ProgressTone, string> = {
  low: "bg-violet-500 dark:bg-violet-400",
  mid: "bg-amber-500 dark:bg-amber-400",
  done: "bg-emerald-500 dark:bg-emerald-400",
}
