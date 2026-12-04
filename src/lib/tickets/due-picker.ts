import {
  addDaysToKey,
  getMonthGrid,
  parseDateKey,
  startOfWeekKey,
  toDateKey,
} from "@/lib/dates"
import { daysBetween } from "@/lib/tickets/due"

/*
 * Pure helpers for the due date picker and the detail sheet's due row
 * (spec section 13). Keys are local calendar dates (`YYYY-MM-DD`); nothing
 * here parses them as UTC.
 */

/** `{ year, month }` (month 0 to 11) of a date key. */
export function monthOfKey(key: string): { year: number; month: number } {
  const date = parseDateKey(key)
  return { year: date.getFullYear(), month: date.getMonth() }
}

/** The month as weeks of 7 cells, Sunday first; null pads both ends. */
export function getMonthWeeks(year: number, month: number): (string | null)[][] {
  const cells = getMonthGrid(year, month)
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: (string | null)[][] = []
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7))
  }
  return weeks
}

/** Same day `months` later, clamped to the end of a shorter month. */
export function addMonthsToKey(key: string, months: number): string {
  const date = parseDateKey(key)
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0
  ).getDate()
  target.setDate(Math.min(date.getDate(), lastDay))
  return toDateKey(target)
}

/** The Monday after `today` (a week ahead when today is a Monday). */
export function nextMondayKey(today: string): string {
  const weekday = parseDateKey(today).getDay()
  const ahead = (8 - weekday) % 7 || 7
  return addDaysToKey(today, ahead)
}

/**
 * Where a key press moves the focused day in the grid, or null when the key
 * is not a grid navigation key. Weeks start on Sunday, as the grid does.
 */
export function moveDayKey(key: string, pressed: string): string | null {
  switch (pressed) {
    case "ArrowLeft":
      return addDaysToKey(key, -1)
    case "ArrowRight":
      return addDaysToKey(key, 1)
    case "ArrowUp":
      return addDaysToKey(key, -7)
    case "ArrowDown":
      return addDaysToKey(key, 7)
    case "PageUp":
      return addMonthsToKey(key, -1)
    case "PageDown":
      return addMonthsToKey(key, 1)
    case "Home":
      return startOfWeekKey(key)
    case "End":
      return addDaysToKey(startOfWeekKey(key), 6)
    default:
      return null
  }
}

/** "Friday, September 4, 2026", the day button's accessible name. */
export function formatDayLabel(key: string): string {
  return parseDateKey(key).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  })
}

/** "Sep 04, 2026": the full date shown in the detail sheet's due row. */
export function formatDueFull(key: string): string {
  return parseDateKey(key).toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  })
}

/** "today", "tomorrow", "in 5 days", "1 day overdue", "3 days overdue". */
export function dueHint(dueDate: string, today: string): string {
  const days = daysBetween(today, dueDate)
  if (days === 0) return "today"
  if (days === 1) return "tomorrow"
  if (days > 1) return `in ${days} days`
  return days === -1 ? "1 day overdue" : `${-days} days overdue`
}
