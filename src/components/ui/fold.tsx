import type { ReactNode } from "react"
import { ChevronDown } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Chevron for a fold toggle: points down when open, right when folded.
 * Instant for reduced motion and keyboard input (motion spec 5).
 */
export function FoldChevron({
  folded,
  className,
}: {
  folded: boolean
  className?: string
}) {
  return (
    <ChevronDown
      aria-hidden
      className={cn(
        "size-4 transition-transform duration-200 ease-[var(--mt-ease-out)] motion-reduce:transition-none in-data-[mt-input=keyboard]:transition-none",
        folded && "-rotate-90",
        className
      )}
    />
  )
}

/**
 * Collapsible content that folds through grid-template-rows (projects UI
 * spec 4.5): 200ms open, 140ms close, instant for reduced motion and
 * keyboard input. Folded content is inert, so focus never lands inside it.
 * Pair it with a toggle carrying `aria-expanded` and `aria-controls={id}`.
 */
export function FoldPanel({
  id,
  folded,
  children,
  className,
}: {
  id: string
  folded: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div
      id={id}
      className={cn(
        "grid ease-[var(--mt-ease-out)] motion-reduce:transition-none in-data-[mt-input=keyboard]:transition-none",
        folded
          ? "grid-rows-[0fr] transition-[grid-template-rows] duration-[140ms]"
          : "grid-rows-[1fr] transition-[grid-template-rows] duration-200",
        className
      )}
    >
      <div className="min-h-0 overflow-hidden" inert={folded}>
        {children}
      </div>
    </div>
  )
}
