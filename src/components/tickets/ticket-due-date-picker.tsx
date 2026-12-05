"use client"

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useToday } from "@/hooks/use-today"
import { addDaysToKey, formatMonthYear, WEEKDAYS } from "@/lib/dates"
import {
  addMonthsToKey,
  formatDayLabel,
  getMonthWeeks,
  monthOfKey,
  moveDayKey,
  nextMondayKey,
} from "@/lib/tickets/due-picker"
import { cn } from "@/lib/utils"

/*
 * Due date picker (spec section 13.2): presets, a month grid and Clear in a
 * popover. Picking anything calls `onChange` and closes; Radix returns focus
 * to the trigger. The grid is a roving-tabindex `role="grid"`: arrows move a
 * day or a week, PageUp and PageDown a month, Home and End to the week's
 * edges, Enter or Space picks.
 */

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

const presetClass = "h-7 rounded-full px-2.5 text-2"

export function TicketDueDatePicker({
  value,
  onChange,
  align = "start",
  children,
}: {
  /** `YYYY-MM-DD` or null. */
  value: string | null
  onChange: (value: string | null) => void
  align?: "start" | "center" | "end"
  /** The trigger; must forward its ref and props (a button). */
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const today = useToday()

  function pick(next: string | null) {
    setOpen(false)
    if (next !== value) onChange(next)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        align={align}
        className="w-[272px] rounded-[14px] p-3"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          contentRef.current
            ?.querySelector<HTMLElement>('[data-day-tabbable="true"]')
            ?.focus()
        }}
      >
        {/* The popover only opens after hydration, so `today` is known. */}
        {today ? (
          <DueCalendar value={value} today={today} onPick={pick} />
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

function DueCalendar({
  value,
  today,
  onPick,
}: {
  value: string | null
  /** `YYYY-MM-DD` from `useToday`, never `""`. */
  today: string
  onPick: (value: string | null) => void
}) {
  const [focusKey, setFocusKey] = useState(value ?? today)
  const moveFocus = useRef(false)
  const gridRef = useRef<HTMLTableElement>(null)
  const headingId = useId()

  // Keyboard moves render the new day first, then focus it.
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    gridRef.current
      ?.querySelector<HTMLElement>(`[data-day="${focusKey}"]`)
      ?.focus()
  }, [focusKey])

  const { year, month } = monthOfKey(focusKey)
  const weeks = getMonthWeeks(year, month)

  function onGridKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const next = moveDayKey(focusKey, event.key)
    if (!next) return
    event.preventDefault()
    moveFocus.current = true
    setFocusKey(next)
  }

  return (
    <div>
      <div className="mb-3 flex gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={presetClass}
          onClick={() => onPick(today)}
        >
          Today
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={presetClass}
          onClick={() => onPick(addDaysToKey(today, 1))}
        >
          Tomorrow
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={presetClass}
          onClick={() => onPick(nextMondayKey(today))}
        >
          Next week
        </Button>
      </div>

      <div className="mb-2 flex items-center justify-between">
        <p
          id={headingId}
          aria-live="polite"
          className="text-3 font-semibold text-foreground"
        >
          {formatMonthYear(year, month)}
        </p>
        <div className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Previous month"
            className="rounded-full text-muted-foreground"
            onClick={() => setFocusKey((key) => addMonthsToKey(key, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Next month"
            className="rounded-full text-muted-foreground"
            onClick={() => setFocusKey((key) => addMonthsToKey(key, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>

      <table
        ref={gridRef}
        role="grid"
        aria-labelledby={headingId}
        onKeyDown={onGridKeyDown}
        className="w-full border-collapse"
      >
        <thead>
          <tr>
            {WEEKDAYS.map((day, index) => (
              <th
                key={WEEKDAY_NAMES[index]}
                scope="col"
                abbr={WEEKDAY_NAMES[index]}
                className="pb-1 text-center text-1 font-medium tracking-wide text-muted-foreground"
              >
                <span aria-hidden="true">{day}</span>
                <span className="sr-only">{WEEKDAY_NAMES[index]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.find(Boolean)}>
              {week.map((date, index) => {
                if (!date) return <td key={`empty-${index}`} className="p-0" />
                const isSelected = date === value
                const isToday = date === today
                const isPast = date < today
                return (
                  <td
                    key={date}
                    aria-selected={isSelected}
                    className="p-0 py-0.5 text-center"
                  >
                    <button
                      type="button"
                      data-day={date}
                      data-day-tabbable={date === focusKey ? "true" : undefined}
                      tabIndex={date === focusKey ? 0 : -1}
                      aria-label={formatDayLabel(date)}
                      aria-current={isToday ? "date" : undefined}
                      onClick={() => onPick(date)}
                      onFocus={() => {
                        if (date !== focusKey) setFocusKey(date)
                      }}
                      className={cn(
                        "mx-auto flex size-8 items-center justify-center rounded-full text-2 tabular-nums outline-none transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring/50",
                        isSelected
                          ? "bg-foreground font-semibold text-background"
                          : isToday
                            ? "font-semibold text-foreground ring-1 ring-foreground/20 hover:bg-foreground/[0.06]"
                            : isPast
                              ? "text-muted-foreground hover:bg-foreground/[0.06]"
                              : "text-foreground hover:bg-foreground/[0.06]"
                      )}
                    >
                      {Number(date.slice(8))}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {value ? (
        <div className="mt-2 flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 rounded-full px-2.5 text-2 text-muted-foreground hover:text-foreground"
            onClick={() => onPick(null)}
          >
            Clear due date
          </Button>
        </div>
      ) : null}
    </div>
  )
}
