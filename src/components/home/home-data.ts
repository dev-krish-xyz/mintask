import { addDaysToKey, parseDateKey } from "@/lib/dates"
import {
  getDayProgress,
  getTaskProgress,
  unfinishedGroupsForDate,
  type Task,
  type Workspace,
} from "@/lib/tasks"

/** ISO 8601 week number (weeks start on Monday, week 1 holds the first Thursday). */
export function isoWeekNumber(key: string): number {
  const date = parseDateKey(key)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7) + 3)
  const firstThursday = new Date(date.getFullYear(), 0, 4)
  firstThursday.setDate(
    firstThursday.getDate() - ((firstThursday.getDay() + 6) % 7) + 3
  )
  const days = (date.getTime() - firstThursday.getTime()) / 86_400_000
  return 1 + Math.round(days / 7)
}

const formatters = new Map<string, Intl.DateTimeFormat>()

/**
 * One `Intl.DateTimeFormat` per locale and option set, so the locale decides
 * the order of the parts (never glued by hand). `locale` defaults to the
 * user's; tests pass one explicitly.
 */
function dateFormat(
  options: Intl.DateTimeFormatOptions,
  locale?: string
): Intl.DateTimeFormat {
  const id = `${locale ?? ""}|${JSON.stringify(options)}`
  let format = formatters.get(id)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options)
    formatters.set(id, format)
  }
  return format
}

/** "4 December" or "December 4", as the locale writes it. */
export function formatDayMonth(key: string, locale?: string): string {
  return dateFormat({ day: "numeric", month: "long" }, locale).format(parseDateKey(key))
}

/**
 * Short label for a recent day: "Today", "Yesterday", "Thu 3" in the current
 * month, "Sat 28 Nov" in the current year, "28 Nov 2025" otherwise (locale order).
 */
export function recentDayLabel(key: string, today: string, locale?: string): string {
  if (key === today) return "Today"
  if (key === addDaysToKey(today, -1)) return "Yesterday"
  const date = parseDateKey(key)
  const now = parseDateKey(today)
  if (date.getFullYear() !== now.getFullYear()) {
    return dateFormat({ day: "numeric", month: "short", year: "numeric" }, locale).format(date)
  }
  if (date.getMonth() !== now.getMonth()) {
    return dateFormat({ weekday: "short", day: "numeric", month: "short" }, locale).format(date)
  }
  // Same month: the locale's weekday-day-month order with the month dropped
  // ("weekday day" alone formats oddly in some locales, e.g. "3 Thu").
  const parts = dateFormat(
    { weekday: "short", day: "numeric", month: "short" },
    locale
  ).formatToParts(date)
  const month = parts.findIndex((part) => part.type === "month")
  const literal = month > 0 && parts[month - 1].type === "literal" ? month - 1 : month + 1
  return parts
    .filter((part, index) => index !== month && !(index === literal && part.type === "literal"))
    .map((part) => part.value)
    .join("")
    .trim()
}

/** Full date for labels and tooltips: "Saturday 28 November", with the year outside today's year. */
export function recentDayFullLabel(key: string, today: string, locale?: string): string {
  const date = parseDateKey(key)
  const sameYear = date.getFullYear() === parseDateKey(today).getFullYear()
  return dateFormat(
    sameYear
      ? { weekday: "long", day: "numeric", month: "long" }
      : { weekday: "long", day: "numeric", month: "long", year: "numeric" },
    locale
  ).format(date)
}

export type StepCount = {
  done: number
  total: number
  /** "steps" when the day has any sub-steps, otherwise whole tasks are counted. */
  unit: "steps" | "tasks"
}

/**
 * Done/total for the day's sub-steps. Tasks without steps are not steps, so
 * they are left out; a day with no sub-steps at all counts tasks instead.
 */
export function stepCount(tasks: Task[]): StepCount {
  let done = 0
  let total = 0
  for (const task of tasks) {
    total += task.subtasks.length
    done += task.subtasks.filter((step) => step.completed).length
  }
  if (total > 0) return { done, total, unit: "steps" }
  return {
    done: tasks.filter((task) => getTaskProgress(task).isComplete).length,
    total: tasks.length,
    unit: "tasks",
  }
}

export function openTaskCount(tasks: Task[]): number {
  return tasks.filter((task) => !getTaskProgress(task).isComplete).length
}

/** Any step or task ticked off that day; matches a lit activity cell. */
function hasProgress(workspace: Workspace) {
  return getDayProgress(workspace.tasks).percent > 0
}

/**
 * Consecutive days with some progress (the same days the activity grid
 * lights up), ending today, or ending yesterday when today has none yet.
 */
export function completionStreak(workspaces: Workspace[], today: string): number {
  const active = new Set(
    workspaces.filter(hasProgress).map((workspace) => workspace.date)
  )
  let cursor = active.has(today) ? today : addDaysToKey(today, -1)
  let streak = 0
  while (active.has(cursor)) {
    streak += 1
    cursor = addDaysToKey(cursor, -1)
  }
  return streak
}

/** 0 no tasks, 1 tasks but nothing done, 2 under 50%, 3 under 100%, 4 all done. */
export type ActivityLevel = 0 | 1 | 2 | 3 | 4

export type ActivityCell = {
  date: string
  level: ActivityLevel
  percent: number
  taskTotal: number
}

/** One cell per day for the `days` days ending today, oldest first. */
export function activityCells(
  workspaces: Workspace[],
  today: string,
  days = 42
): ActivityCell[] {
  const byDate = new Map(workspaces.map((workspace) => [workspace.date, workspace]))
  return Array.from({ length: days }, (_, index) => {
    const date = addDaysToKey(today, index - days + 1)
    const tasks = byDate.get(date)?.tasks ?? []
    const progress = getDayProgress(tasks)
    return {
      date,
      level: activityLevel(progress.taskTotal, progress.percent),
      percent: progress.percent,
      taskTotal: progress.taskTotal,
    }
  })
}

function activityLevel(taskTotal: number, percent: number): ActivityLevel {
  if (taskTotal === 0) return 0
  if (percent >= 100) return 4
  if (percent >= 50) return 3
  if (percent > 0) return 2
  return 1
}

export type CarryOver = {
  count: number
  /** Every carryable task comes from the day before `date`. */
  fromYesterday: boolean
}

export function carryOverSummary(workspaces: Workspace[], date: string): CarryOver {
  if (!date) return { count: 0, fromYesterday: false }
  const groups = unfinishedGroupsForDate(workspaces, date)
  const yesterday = addDaysToKey(date, -1)
  return {
    count: groups.reduce((sum, group) => sum + group.tasks.length, 0),
    fromYesterday: groups.length > 0 && groups.every((group) => group.date === yesterday),
  }
}
