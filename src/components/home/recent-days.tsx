"use client"

import { formatWeekday } from "@/lib/dates"
import { getDayProgress, type Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { recentDayFullLabel, recentDayLabel } from "./home-data"
import { focusRing } from "./home-styles"
import { ProgressDial } from "./progress-dial"

type RecentDaysProps = {
  /** Today's date key, or "" while the client clock is not known yet. */
  today: string
  selectedDate: string
  workspaces: Workspace[]
  onSelectDate: (date: string) => void
  className?: string
  /** 44px tap targets for phones. */
  touch?: boolean
}

/** Every workspace, newest first, with its completion. */
export function RecentDays({
  today,
  selectedDate,
  workspaces,
  onSelectDate,
  className,
  touch = false,
}: RecentDaysProps) {
  // Labels are relative to today, so list nothing until the clock is known.
  const sorted = today ? [...workspaces].sort((a, b) => b.date.localeCompare(a.date)) : []

  return (
    <nav aria-label="Recent days" className={cn("flex min-h-0 flex-col", className)}>
      <h2 className="px-2.5 pb-1.5 text-1 font-semibold tracking-caps text-muted-foreground uppercase">
        Recent
      </h2>

      {!today ? null : sorted.length === 0 ? (
        <p className="px-2.5 text-3 leading-relaxed text-muted-foreground">
          Create a workspace for a day to start tracking it.
        </p>
      ) : (
        <ul
          className={cn(
            "no-scrollbar -mx-1 flex min-h-0 flex-1 flex-col gap-px overflow-y-auto p-1",
            // Desktop: the list scrolls inside the sidebar, so fade its bottom edge.
            !touch &&
              "pb-6 [mask-image:linear-gradient(to_bottom,black_calc(100%-24px),transparent)]"
          )}
        >
          {sorted.map((workspace) => {
            const progress = getDayProgress(workspace.tasks)
            const isActive = workspace.date === (selectedDate || today)
            const customTitle =
              workspace.title.trim() && workspace.title !== formatWeekday(workspace.date)
                ? workspace.title
                : null
            const status = progress.taskTotal === 0 ? "Empty" : `${progress.percent}%`
            // The row shows a short date and may cut the title; the full text
            // stays available as a tooltip and to screen readers.
            const fullLabel = [
              recentDayFullLabel(workspace.date, today),
              customTitle,
              status,
            ]
              .filter(Boolean)
              .join(", ")

            return (
              <li key={workspace.id}>
                <button
                  type="button"
                  onClick={() => onSelectDate(workspace.date)}
                  aria-current={isActive ? "date" : undefined}
                  aria-label={fullLabel}
                  title={fullLabel}
                  className={cn(
                    // Touch: the rows sit in a 20px card, 7px in at the sides and 11px at the bottom.
                    touch ? "h-11 rounded-[11px]" : "h-[34px] rounded-[9px]",
                    "flex w-full items-center justify-between gap-2 px-2.5 text-left transition-colors",
                    focusRing,
                    isActive
                      ? "bg-foreground/[0.06] dark:bg-foreground/[0.08]"
                      : "hover:bg-foreground/[0.04]"
                  )}
                >
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    {/* The date never shrinks; only the custom title truncates. */}
                    <span className="min-w-[4.5rem] shrink-0 text-3 font-[550] text-foreground tabular-nums">
                      {recentDayLabel(workspace.date, today)}
                    </span>
                    {customTitle ? (
                      <span className="min-w-0 truncate text-2 text-muted-foreground">
                        {customTitle}
                      </span>
                    ) : null}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-2 tabular-nums text-muted-foreground">
                    {status}
                    <ProgressDial
                      percent={progress.taskTotal === 0 ? 0 : progress.percent}
                      viewBox={16}
                      radius={6}
                      strokeWidth={2.4}
                      className="size-3.5"
                    />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </nav>
  )
}
