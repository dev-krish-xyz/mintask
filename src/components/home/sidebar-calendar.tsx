"use client"

import { useRef, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { useSwapIn } from "@/hooks/use-motion"
import {
  addDaysToKey,
  formatLongDate,
  parseDateKey,
  toDateKey,
  WEEKDAYS,
} from "@/lib/dates"
import { getDayProgress, type Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { focusRing, hairline, progressTone, toneFill } from "./home-styles"

type SidebarCalendarProps = {
  /** Today's date key, or `""` before the client clock is known. */
  today: string
  selectedDate: string
  workspaces: Workspace[]
  onSelectDate: (date: string) => void
  /** 44px tap targets for phones. */
  touch?: boolean
  /** Draws the calendar on its own card; off where it sits straight on the sidebar. */
  framed?: boolean
}

const navButton = cn(
  "grid place-items-center rounded-[7px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground",
  focusRing
)

/** Month calendar: today filled, a dot under days with a workspace. */
export function SidebarCalendar({
  today,
  selectedDate,
  workspaces,
  onSelectDate,
  touch = false,
  framed = true,
}: SidebarCalendarProps) {
  const navSize = touch ? "size-11" : "size-[26px]"
  const [browseIndex, setBrowseIndex] = useState<number | null>(null)
  const [syncedSelection, setSyncedSelection] = useState(selectedDate)

  if (selectedDate !== syncedSelection) {
    setSyncedSelection(selectedDate)
    setBrowseIndex(null)
  }

  const selected = parseDateKey(selectedDate || today || "2000-01-01")
  const selectedMonthIndex = selected.getFullYear() * 12 + selected.getMonth()
  const viewIndex = browseIndex ?? selectedMonthIndex

  // A month change slides the month name and the days in from the side the
  // calendar moved toward (later months from the right). The key is blank
  // until the clock is known, so the first real render does not animate.
  const monthRef = useRef<HTMLHeadingElement | null>(null)
  const daysRef = useRef<HTMLDivElement | null>(null)
  const monthKey = today ? viewIndex : ""
  const slide = (previous: number | "", next: number | "") =>
    previous !== "" && next !== "" && next < previous ? "from-left" : "from-right"
  useSwapIn(monthRef, monthKey, { variant: slide })
  useSwapIn(daysRef, monthKey, { variant: slide })

  const sectionClass = framed
    ? cn("rounded-[14px] border bg-card px-2.5 pt-3.5 pb-2.5", hairline)
    : "px-1"

  // Before the client clock is known, keep the box and its size but render
  // nothing that depends on the date or locale (avoids a hydration mismatch).
  if (!today) {
    return (
      <section aria-label="Calendar" aria-busy="true" className={sectionClass}>
        <div className={cn("mb-2", navSize)} />
        <div
          className={cn(
            "grid grid-cols-7 gap-y-0.5",
            // Header row plus six week rows, at the real row heights.
            touch ? "h-[298px]" : "h-[208px]"
          )}
        />
      </section>
    )
  }

  const year = Math.floor(viewIndex / 12)
  const month = viewIndex % 12
  // Only the weeks the month spans; the first and last week are filled out
  // with the neighbouring months' days, dimmed.
  const leading = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const weeks = Math.ceil((leading + daysInMonth) / 7)
  const firstCell = addDaysToKey(toDateKey(new Date(year, month, 1)), -leading)
  const cells = Array.from({ length: weeks * 7 }, (_, index) => addDaysToKey(firstCell, index))
  const monthPrefix = toDateKey(new Date(year, month, 1)).slice(0, 7)
  const workspaceByDate = new Map(workspaces.map((item) => [item.date, item]))
  const monthLabel = new Date(year, month, 1).toLocaleDateString(
    undefined,
    year === parseDateKey(today).getFullYear()
      ? { month: "long" }
      : { month: "long", year: "numeric" }
  )

  return (
    <section aria-label="Calendar" className={sectionClass}>
      <div className="mb-2 flex items-center justify-between px-0.5">
        <h2 ref={monthRef} aria-live="polite" className="text-3 font-semibold text-foreground">
          {monthLabel}
        </h2>
        <div className="flex gap-0.5">
          <button
            type="button"
            aria-label="Previous month"
            className={cn(navButton, navSize)}
            onClick={() => setBrowseIndex(viewIndex - 1)}
          >
            <ChevronLeft aria-hidden="true" className="size-[13px]" strokeWidth={2.2} />
          </button>
          <button
            type="button"
            aria-label="Next month"
            className={cn(navButton, navSize)}
            onClick={() => setBrowseIndex(viewIndex + 1)}
          >
            <ChevronRight aria-hidden="true" className="size-[13px]" strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {/* Desktop days are 26px circles inside ~31px columns with 6px between
          rows, so a highlight, hover or focus ring never touches a neighbour. */}
      <div className={cn("flex flex-col text-center", touch ? "gap-y-0.5" : "gap-y-1.5")}>
        <div className="grid grid-cols-7">
          {WEEKDAYS.map((day, index) => (
            <span
              key={`${day}-${index}`}
              aria-hidden="true"
              className={cn(
                "pt-0.5 text-1 font-medium text-muted-foreground",
                touch && "pb-1"
              )}
            >
              {day}
            </span>
          ))}
        </div>

        <div ref={daysRef} className={cn("grid grid-cols-7", touch ? "gap-y-0.5" : "gap-y-1.5")}>
          {cells.map((date) => {
            const outside = !date.startsWith(monthPrefix)
            const workspace = workspaceByDate.get(date)
            const progress = workspace ? getDayProgress(workspace.tasks) : null
            const isSelected = date === selectedDate
            const isToday = date === today
            const status = progress
              ? progress.taskTotal === 0
                ? ", empty workspace"
                : `, ${progress.percent}% done`
              : ""

            return (
              <button
                key={date}
                type="button"
                onClick={() => onSelectDate(date)}
                aria-label={`${formatLongDate(date)}${status}`}
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                className={cn(
                  "relative mx-auto grid w-full place-items-center rounded-full tabular-nums transition-colors",
                  focusRing,
                  touch ? "h-11 max-w-11 text-4" : "size-[26px] text-2 focus-visible:ring-2",
                  isToday
                    ? "bg-foreground font-bold text-background"
                    : isSelected
                      ? "bg-foreground/[0.06] font-semibold text-foreground ring-1 ring-foreground/25"
                      : outside
                        ? "text-muted-foreground/45 hover:bg-foreground/[0.05] hover:text-foreground"
                          : date < today
                          ? "text-foreground hover:bg-foreground/[0.05]"
                          : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
                )}
              >
                {parseDateKey(date).getDate()}
                {progress && !isToday ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute left-1/2 -ml-[2px] size-1 rounded-full",
                      touch ? "bottom-[2px]" : "bottom-[3px]",
                      outside && "opacity-50",
                      progress.taskTotal === 0
                        ? "bg-foreground/25"
                        : toneFill[progressTone(progress.percent)]
                    )}
                  />
                ) : null}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
