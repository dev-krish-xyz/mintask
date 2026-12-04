"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react"

import {
  formatLongDate,
  formatWeekdayShort,
  getScrollableDayKeys,
  parseDateKey,
} from "@/lib/dates"
import { progressTone, toneFill } from "@/components/home/home-styles"
import { getDayProgress, type Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"

type WeekStripProps = {
  /** Today's date key, or `""` before the client clock is known (no days render). */
  today: string
  selectedDate: string
  workspaces: Workspace[]
  onSelectDate: (date: string) => void
}

export function WeekStrip({
  today,
  selectedDate,
  workspaces,
  onSelectDate,
}: WeekStripProps) {
  const active = selectedDate || today
  const days = useMemo(
    () => (today ? getScrollableDayKeys(active, today) : []),
    [active, today]
  )
  const workspaceByDate = useMemo(
    () => new Map(workspaces.map((workspace) => [workspace.date, workspace])),
    [workspaces]
  )

  const scrollerRef = useRef<HTMLDivElement>(null)
  const strideRef = useRef(48)
  const fromScrollRef = useRef(false)
  const programmaticRef = useRef(false)
  const initializedRef = useRef(false)
  const settleRef = useRef(0)
  const activeRef = useRef(active)
  const daysRef = useRef(days)
  const onSelectRef = useRef(onSelectDate)

  useEffect(() => {
    activeRef.current = active
    daysRef.current = days
    onSelectRef.current = onSelectDate
  }, [active, days, onSelectDate])

  const measureStride = useCallback((el: HTMLDivElement) => {
    const items = el.querySelectorAll<HTMLElement>("[data-day]")
    if (items.length < 2) return
    const stride = items[1].offsetLeft - items[0].offsetLeft
    if (stride > 0) strideRef.current = stride
  }, [])

  const dateAtCenter = useCallback(
    (el: HTMLDivElement) => {
      measureStride(el)
      const stride = strideRef.current || 1
      const list = daysRef.current
      const index = Math.min(
        list.length - 1,
        Math.max(0, Math.round(el.scrollLeft / stride))
      )
      return list[index]
    },
    [measureStride]
  )

  const scrollToIndex = useCallback(
    (index: number, behavior: ScrollBehavior) => {
      const el = scrollerRef.current
      if (!el || index < 0) return
      measureStride(el)
      const target = index * strideRef.current
      if (Math.abs(el.scrollLeft - target) < 1) return
      programmaticRef.current = true
      el.scrollTo({ left: target, behavior })
    },
    [measureStride]
  )

  useLayoutEffect(() => {
    if (fromScrollRef.current) {
      fromScrollRef.current = false
      return
    }
    const index = days.indexOf(active)
    if (index < 0) return
    scrollToIndex(index, initializedRef.current ? "smooth" : "instant")
    initializedRef.current = true
  }, [active, days, scrollToIndex])

  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return

    const commitCentered = () => {
      const next = dateAtCenter(el)
      if (!next || next === activeRef.current) return
      fromScrollRef.current = true
      onSelectRef.current(next)
    }

    const onScroll = () => {
      if (programmaticRef.current) return
      window.clearTimeout(settleRef.current)
      settleRef.current = window.setTimeout(() => {
        programmaticRef.current = false
        commitCentered()
      }, 90)
      commitCentered()
    }

    const onScrollEnd = () => {
      programmaticRef.current = false
      commitCentered()
    }

    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      el.scrollLeft += event.deltaY
    }

    el.addEventListener("scroll", onScroll, { passive: true })
    el.addEventListener("scrollend", onScrollEnd)
    el.addEventListener("wheel", onWheel, { passive: false })

    return () => {
      window.clearTimeout(settleRef.current)
      el.removeEventListener("scroll", onScroll)
      el.removeEventListener("scrollend", onScrollEnd)
      el.removeEventListener("wheel", onWheel)
    }
  }, [dateAtCenter])

  return (
    <div className="relative min-w-0">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-1 left-1/2 z-0 w-11 -translate-x-1/2 rounded-[14px] bg-foreground shadow-[0_6px_16px_oklch(0_0_0/0.14)]"
      />

      <div
        ref={scrollerRef}
        role="listbox"
        aria-label="Days"
        aria-activedescendant={days.includes(active) ? `day-${active}` : undefined}
        className="no-scrollbar relative z-10 flex snap-x snap-mandatory gap-1 overflow-x-auto px-[calc(50%-1.375rem)] [mask-image:linear-gradient(to_right,transparent,transparent_1.5rem,black_4rem,black_calc(100%-4rem),transparent_calc(100%-1.5rem),transparent)] py-1 [overscroll-behavior:contain] [touch-action:pan-x] [-webkit-overflow-scrolling:touch]"
      >
        {days.map((date) => {
          const selected = date === active
          const isToday = date === today
          const workspace = workspaceByDate.get(date)
          const progress = workspace ? getDayProgress(workspace.tasks) : null
          const hasTasks = Boolean(progress && progress.leafTotal > 0)
          const percent = progress && hasTasks ? progress.percent : 0
          const muted = !workspace && date > today
          const status = progress
            ? hasTasks
              ? `, ${percent}% done`
              : ", empty workspace"
            : ""

          return (
            <button
              key={date}
              id={`day-${date}`}
              data-day={date}
              type="button"
              role="option"
              aria-selected={selected}
              aria-current={isToday ? "date" : undefined}
              aria-label={`${formatLongDate(date)}${status}`}
              onClick={() => {
                const index = days.indexOf(date)
                scrollToIndex(index, "smooth")
                if (date !== active) {
                  fromScrollRef.current = true
                  onSelectDate(date)
                }
              }}
              className={cn(
                "flex w-11 shrink-0 snap-center flex-col items-center rounded-[14px] px-1 pt-2 pb-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                isToday && !selected && "ring-1 ring-foreground/20 ring-inset"
              )}
            >
              <span
                className={cn(
                  "text-1 font-medium transition-colors duration-200 ease-out motion-reduce:transition-none",
                  selected ? "text-background/75" : "text-muted-foreground"
                )}
              >
                {formatWeekdayShort(date)}
              </span>
              <span
                className={cn(
                  "mt-0.5 text-5 font-bold tabular-nums transition-colors duration-200 ease-out motion-reduce:transition-none",
                  selected
                    ? "text-background"
                    : muted
                      ? "font-semibold text-muted-foreground"
                      : "text-foreground"
                )}
              >
                {parseDateKey(date).getDate()}
              </span>
              <span
                aria-hidden
                className={cn(
                  "mt-1.5 h-[3px] w-5 overflow-hidden rounded-full",
                  !workspace
                    ? "bg-transparent"
                    : selected
                      ? "bg-background/35"
                      : "bg-foreground/10"
                )}
              >
                {hasTasks && percent > 0 ? (
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      // On the inverted pill a colored fill nearly vanishes in
                      // dark mode, so draw it in the pill's text color.
                      selected ? "bg-background" : toneFill[progressTone(percent)]
                    )}
                    style={{ width: `${percent}%` }}
                  />
                ) : null}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
