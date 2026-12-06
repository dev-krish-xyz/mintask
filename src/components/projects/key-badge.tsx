import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** A project key or milestone ref in a quiet mono chip (design spec 0). */
export function KeyBadge({
  children,
  size = "sm",
  className,
}: {
  children: ReactNode
  size?: "sm" | "md"
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-[6px] bg-foreground/[0.06] px-1.5 font-mono text-1 font-medium tabular-nums text-muted-foreground dark:bg-white/[0.08]",
        size === "md" && "h-6 rounded-[7px] text-2",
        className
      )}
    >
      {children}
    </span>
  )
}
