"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react"

import {
  formatLongDate,
  formatWeekdayShort,
  getScrollableDayKeys,
  parseDateKey,
  todayKey,
} from "@/lib/dates"
import type { Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"

type WeekStripProps = {
  selectedDate: string
  workspaces: Workspace[]
  onSelectDate: (date: string) => void
}

export function WeekStrip({
  selectedDate,
  workspaces,
  onSelectDate,
}: WeekStripProps) {
  const active = selectedDate || todayKey()
  const days = useMemo(() => getScrollableDayKeys(active), [active])
  const today = todayKey()
  const marked = useMemo(
    () => new Set(workspaces.map((workspace) => workspace.date)),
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
        className="pointer-events-none absolute inset-y-0 left-1/2 z-0 w-[52px] -translate-x-1/2 rounded-[18px] bg-foreground shadow-[0_8px_20px_oklch(0_0_0/0.12)]"
      />

      <div
        ref={scrollerRef}
        role="listbox"
        aria-label="Days"
        aria-activedescendant={`day-${active}`}
        className="no-scrollbar relative z-10 flex snap-x snap-mandatory gap-1 overflow-x-auto px-[calc(50%-1.375rem)] [overscroll-behavior:contain] [touch-action:pan-x] [-webkit-overflow-scrolling:touch]"
      >
        {days.map((date) => {
          const selected = date === active
          const isToday = date === today
          const hasWorkspace = marked.has(date)

          return (
            <button
              key={date}
              id={`day-${date}`}
              data-day={date}
              type="button"
              role="option"
              aria-selected={selected}
              aria-label={formatLongDate(date)}
              onClick={() => {
                const index = days.indexOf(date)
                scrollToIndex(index, "smooth")
                if (date !== active) {
                  fromScrollRef.current = true
                  onSelectDate(date)
                }
              }}
              className={cn(
                "flex w-11 shrink-0 snap-center flex-col items-center rounded-2xl px-1 py-2",
                "transition-[transform,color,opacity] duration-200 ease-out",
                selected ? "scale-[1.06]" : "scale-100 opacity-65"
              )}
            >
              <span
                className={cn(
                  "text-[10px] font-medium tracking-[0.08em] transition-colors duration-200 ease-out",
                  selected ? "text-background/70" : "text-muted-foreground"
                )}
              >
                {formatWeekdayShort(date)}
              </span>
              <span
                className={cn(
                  "mt-1 text-[15px] font-semibold tabular-nums tracking-[-0.03em] transition-colors duration-200 ease-out",
                  selected
                    ? "text-background"
                    : isToday
                      ? "text-foreground"
                      : "text-foreground/80"
                )}
              >
                {parseDateKey(date).getDate()}
              </span>
              <span
                aria-hidden
                className={cn(
                  "mt-1.5 size-1 rounded-full transition-colors duration-200 ease-out",
                  selected
                    ? "bg-background"
                    : hasWorkspace
                      ? "bg-foreground/45"
                      : "bg-transparent"
                )}
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}
