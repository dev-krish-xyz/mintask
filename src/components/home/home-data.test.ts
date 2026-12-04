import { describe, expect, it } from "vitest"

import type { Task, Workspace } from "@/lib/tasks"

import {
  activityCells,
  carryOverSummary,
  completionStreak,
  formatDayMonth,
  isoWeekNumber,
  openTaskCount,
  recentDayFullLabel,
  recentDayLabel,
  stepCount,
} from "./home-data"

function task(title: string, completed: boolean, subtasks: boolean[] = []): Task {
  return {
    id: `${title}-${Math.random()}`,
    title,
    completed,
    createdAt: 0,
    subtasks: subtasks.map((done, index) => ({
      id: `${title}-s${index}`,
      title: `step ${index}`,
      completed: done,
    })),
  }
}

function workspace(date: string, tasks: Task[]): Workspace {
  return { id: date, date, title: "Day", createdAt: 0, tasks, ideas: [] }
}

describe("isoWeekNumber", () => {
  it("matches ISO weeks, including year boundaries", () => {
    expect(isoWeekNumber("2026-12-04")).toBe(49)
    expect(isoWeekNumber("2026-01-01")).toBe(1)
    expect(isoWeekNumber("2027-01-01")).toBe(53)
    expect(isoWeekNumber("2024-12-30")).toBe(1)
  })
})

describe("recentDayLabel", () => {
  it("uses Today, Yesterday, the short weekday and day, and adds the month outside the current one", () => {
    expect(recentDayLabel("2026-12-04", "2026-12-04")).toBe("Today")
    expect(recentDayLabel("2026-12-03", "2026-12-04")).toBe("Yesterday")
    expect(recentDayLabel("2026-11-30", "2026-12-01")).toBe("Yesterday")
    const wednesday = new Date(2026, 11, 2).toLocaleDateString(undefined, { weekday: "short" })
    const sameMonth = recentDayLabel("2026-12-02", "2026-12-04")
    expect(sameMonth).toContain(wednesday)
    expect(sameMonth).toMatch(/\b2\b/)
    expect(sameMonth).not.toContain(
      new Date(2026, 11, 2).toLocaleDateString(undefined, { month: "short" })
    )
    expect(recentDayLabel("2026-11-28", "2026-12-04")).toBe(
      new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" }).format(
        new Date(2026, 10, 28)
      )
    )
    expect(recentDayLabel("2025-11-28", "2026-12-04")).toMatch(/2025/)
  })

  it.each([
    ["en-GB", "Wed 2", "Sat 28 Nov", "28 Nov 2025", "4 December"],
    ["en-US", "Wed 2", "Sat, Nov 28", "Nov 28, 2025", "December 4"],
  ])("follows the part order of %s", (locale, sameMonth, otherMonth, otherYear, dayMonth) => {
    expect(recentDayLabel("2026-12-02", "2026-12-04", locale)).toBe(sameMonth)
    expect(recentDayLabel("2026-11-28", "2026-12-04", locale)).toBe(otherMonth)
    expect(recentDayLabel("2025-11-28", "2026-12-04", locale)).toBe(otherYear)
    expect(formatDayMonth("2026-12-04", locale)).toBe(dayMonth)
  })
})

describe("recentDayFullLabel", () => {
  it.each([
    ["en-GB", "Saturday 28 November", "Friday, 28 November 2025"],
    ["en-US", "Saturday, November 28", "Friday, November 28, 2025"],
  ])("writes the full date in %s, with the year outside today's", (locale, sameYear, otherYear) => {
    expect(recentDayFullLabel("2026-11-28", "2026-12-04", locale)).toBe(sameYear)
    expect(recentDayFullLabel("2025-11-28", "2026-12-04", locale)).toBe(otherYear)
  })
})

describe("stepCount", () => {
  it("counts only real sub-steps, ignoring tasks without steps", () => {
    expect(
      stepCount([task("a", false), task("b", false, [true, false]), task("c", true, [true])])
    ).toEqual({ done: 2, total: 3, unit: "steps" })
  })

  it("counts tasks when the day has no sub-steps at all", () => {
    expect(stepCount([task("a", false), task("b", true), task("c", false)])).toEqual({
      done: 1,
      total: 3,
      unit: "tasks",
    })
  })

  it("is zero tasks for an empty day", () => {
    expect(stepCount([])).toEqual({ done: 0, total: 0, unit: "tasks" })
  })
})

describe("openTaskCount", () => {
  it("counts tasks that are not complete", () => {
    expect(
      openTaskCount([task("a", true), task("b", false), task("c", false, [true, false])])
    ).toBe(2)
  })
})

describe("completionStreak", () => {
  const today = "2026-12-04"

  it("counts back from today when today has a completed task", () => {
    const workspaces = [
      workspace("2026-12-04", [task("a", true)]),
      workspace("2026-12-03", [task("b", false, [true])]),
      workspace("2026-12-02", [task("c", true)]),
      workspace("2026-11-30", [task("d", true)]),
    ]
    expect(completionStreak(workspaces, today)).toBe(3)
  })

  it("counts back from yesterday when today has nothing completed yet", () => {
    const workspaces = [
      workspace("2026-12-04", [task("a", false)]),
      workspace("2026-12-03", [task("b", true)]),
      workspace("2026-12-02", [task("c", true)]),
    ]
    expect(completionStreak(workspaces, today)).toBe(2)
  })

  it("counts a day with a ticked step but no finished task", () => {
    const workspaces = [
      workspace("2026-12-04", [task("a", false, [true, false])]),
      workspace("2026-12-03", [task("b", true)]),
    ]
    expect(completionStreak(workspaces, today)).toBe(2)
  })

  it("is zero when neither today nor yesterday has a completed task", () => {
    const workspaces = [workspace("2026-12-02", [task("c", true)])]
    expect(completionStreak(workspaces, today)).toBe(0)
  })
})

describe("activityCells", () => {
  it("returns oldest first, ending today, with levels from day progress", () => {
    const cells = activityCells(
      [
        workspace("2026-12-04", [task("a", true)]),
        workspace("2026-12-03", [task("b", false, [true, false, false])]),
        workspace("2026-12-02", [task("c", false, [true, false])]),
        workspace("2026-12-01", [task("d", false)]),
      ],
      "2026-12-04"
    )
    expect(cells).toHaveLength(42)
    expect(cells[0].date).toBe("2026-10-24")
    expect(cells.slice(-5).map((cell) => cell.level)).toEqual([0, 1, 3, 2, 4])
  })
})

describe("carryOverSummary", () => {
  it("counts unfinished tasks and notes when they all come from yesterday", () => {
    const fromYesterday = carryOverSummary(
      [workspace("2026-12-03", [task("a", false), task("b", true)])],
      "2026-12-04"
    )
    expect(fromYesterday).toEqual({ count: 1, fromYesterday: true })

    const older = carryOverSummary(
      [
        workspace("2026-12-03", [task("a", false)]),
        workspace("2026-12-01", [task("b", false)]),
      ],
      "2026-12-04"
    )
    expect(older).toEqual({ count: 2, fromYesterday: false })
  })
})
