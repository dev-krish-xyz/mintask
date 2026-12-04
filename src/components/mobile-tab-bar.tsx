"use client"

import { useRef } from "react"
import { CalendarDays, House, LayoutGrid, Lightbulb } from "lucide-react"

import { focusRing, hairline } from "@/components/home/home-styles"
import { useSlidingIndicator } from "@/hooks/use-motion"
import { cn } from "@/lib/utils"

export type MobileTab = "today" | "calendar" | "workspaces" | "ideas"

type MobileTabBarProps = {
  tab: MobileTab
  onTabChange: (tab: MobileTab) => void
}

const TABS: {
  id: MobileTab
  label: string
  icon: typeof House
}[] = [
  { id: "today", label: "Today", icon: House },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "workspaces", label: "Workspaces", icon: LayoutGrid },
  { id: "ideas", label: "Ideas", icon: Lightbulb },
]

/**
 * Phone tab bar, docked under the content. The body already pads the bottom
 * safe area, so the bar sits above the home indicator on its own.
 */
export function MobileTabBar({ tab, onTabChange }: MobileTabBarProps) {
  const listRef = useRef<HTMLDivElement | null>(null)
  const { indicatorRef, ready } = useSlidingIndicator(listRef, tab, { size: "fixed" })

  return (
    <nav
      aria-label="Primary"
      className={cn("shrink-0 border-t bg-background px-2 pt-1.5 pb-1", hairline)}
    >
      <div
        ref={listRef}
        data-indicator-ready={ready ? "" : undefined}
        className="relative mx-auto max-w-[640px]"
      >
        {/* One pill slides under the active icon; until it is measured, the
            active tab draws its own. Same size as the icon span. */}
        <span
          ref={indicatorRef}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-0 left-0 h-7 w-12 rounded-full bg-foreground/[0.07] dark:bg-foreground/[0.12]",
            !ready && "invisible"
          )}
        />
        <ul className="flex items-stretch justify-between gap-1">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = tab === id
            return (
              <li key={id} className="min-w-0 flex-1">
                <button
                  type="button"
                  data-indicator-key={id}
                  aria-current={active ? "page" : undefined}
                  onClick={() => onTabChange(id)}
                  className={cn(
                    focusRing,
                    "group relative z-10 flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] whitespace-nowrap transition-colors",
                    active
                      ? "font-semibold text-foreground"
                      : "font-medium text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span
                    aria-hidden="true"
                    data-indicator-anchor=""
                    className={cn(
                      "grid h-7 w-12 place-items-center rounded-full",
                      active && !ready && "bg-foreground/[0.07] dark:bg-foreground/[0.12]"
                    )}
                  >
                    <Icon className="size-[18px]" strokeWidth={active ? 2.2 : 1.9} />
                  </span>
                  {label}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}
