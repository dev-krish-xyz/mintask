import { describe, expect, it } from "vitest"

import { daysBetween, dueState, formatDue } from "@/lib/tickets/due"

const TODAY = "2026-12-03"

describe("dueState", () => {
  it("is null without a due date", () => {
    expect(dueState(null, "todo", TODAY)).toBeNull()
  })

  it("is done for finished tickets, even when overdue", () => {
    expect(dueState("2026-11-01", "done", TODAY)).toBe("done")
  })

  it("compares calendar dates", () => {
    expect(dueState("2026-12-02", "todo", TODAY)).toBe("overdue")
    expect(dueState("2026-12-03", "in_progress", TODAY)).toBe("today")
    expect(dueState("2026-12-04", "backlog", TODAY)).toBe("tomorrow")
    expect(dueState("2026-12-05", "in_review", TODAY)).toBe("later")
  })

  it("handles month and year edges", () => {
    expect(dueState("2027-01-01", "todo", "2026-12-31")).toBe("tomorrow")
    expect(dueState("2026-12-31", "todo", "2027-01-01")).toBe("overdue")
  })

  it("reads neutrally while today is unknown", () => {
    expect(dueState("2020-01-01", "todo", "")).toBe("later")
    expect(dueState("2020-01-01", "done", "")).toBe("done")
    expect(dueState(null, "todo", "")).toBeNull()
  })
})

describe("formatDue", () => {
  it("names the nearest days", () => {
    expect(formatDue("2026-12-03", TODAY)).toBe("Today")
    expect(formatDue("2026-12-04", TODAY)).toBe("Tomorrow")
    expect(formatDue("2026-12-02", TODAY)).toBe("Yesterday")
  })

  it("shows a short date this year", () => {
    expect(formatDue("2026-09-04", TODAY)).toBe("Sep 04")
    expect(formatDue("2026-12-25", TODAY)).toBe("Dec 25")
  })

  it("adds the year when it differs", () => {
    expect(formatDue("2027-09-04", TODAY)).toBe("Sep 04, 2027")
    expect(formatDue("2025-01-15", TODAY)).toBe("Jan 15, 2025")
  })

  it("shows only the short date while today is unknown", () => {
    expect(formatDue("2026-12-03", "")).toBe("Dec 03")
    expect(formatDue("2027-09-04", "")).toBe("Sep 04")
  })
})

describe("daysBetween", () => {
  it("counts whole calendar days in both directions", () => {
    expect(daysBetween(TODAY, TODAY)).toBe(0)
    expect(daysBetween("2026-11-30", TODAY)).toBe(3)
    expect(daysBetween(TODAY, "2026-11-30")).toBe(-3)
  })

  it("ignores daylight saving shifts", () => {
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31)
    expect(daysBetween("2026-10-20", "2026-11-10")).toBe(21)
  })
})
