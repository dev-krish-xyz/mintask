import { describe, expect, it } from "vitest"

import {
  addMonthsToKey,
  dueHint,
  formatDayLabel,
  formatDueFull,
  getMonthWeeks,
  monthOfKey,
  moveDayKey,
  nextMondayKey,
} from "@/lib/tickets/due-picker"

describe("monthOfKey", () => {
  it("reads the local year and zero-based month", () => {
    expect(monthOfKey("2026-01-01")).toEqual({ year: 2026, month: 0 })
    expect(monthOfKey("2026-12-31")).toEqual({ year: 2026, month: 11 })
  })
})

describe("getMonthWeeks", () => {
  it("pads September 2026 (starts on a Tuesday) into full weeks", () => {
    const weeks = getMonthWeeks(2026, 8)
    expect(weeks).toHaveLength(5)
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    expect(weeks[0]).toEqual([
      null,
      null,
      "2026-09-01",
      "2026-09-02",
      "2026-09-03",
      "2026-09-04",
      "2026-09-05",
    ])
    expect(weeks[4]).toEqual([
      "2026-09-27",
      "2026-09-28",
      "2026-09-29",
      "2026-09-30",
      null,
      null,
      null,
    ])
  })

  it("needs no padding for February 2026 (Sunday start, 28 days)", () => {
    const weeks = getMonthWeeks(2026, 1)
    expect(weeks).toHaveLength(4)
    expect(weeks[0][0]).toBe("2026-02-01")
    expect(weeks[3][6]).toBe("2026-02-28")
  })

  it("uses six weeks when the month needs them", () => {
    // August 2026 starts on a Saturday and has 31 days.
    expect(getMonthWeeks(2026, 7)).toHaveLength(6)
  })
})

describe("addMonthsToKey", () => {
  it("keeps the day of month", () => {
    expect(addMonthsToKey("2026-09-04", 1)).toBe("2026-10-04")
    expect(addMonthsToKey("2026-09-04", -1)).toBe("2026-08-04")
  })

  it("clamps to the end of a shorter month", () => {
    expect(addMonthsToKey("2026-01-31", 1)).toBe("2026-02-28")
    expect(addMonthsToKey("2028-01-31", 1)).toBe("2028-02-29")
    expect(addMonthsToKey("2026-03-31", -1)).toBe("2026-02-28")
  })

  it("crosses years", () => {
    expect(addMonthsToKey("2026-12-15", 1)).toBe("2027-01-15")
    expect(addMonthsToKey("2026-01-15", -1)).toBe("2025-12-15")
  })
})

describe("nextMondayKey", () => {
  it("is the coming Monday", () => {
    // 2026-12-03 is a Thursday.
    expect(nextMondayKey("2026-12-03")).toBe("2026-12-07")
    // Sunday to Monday is one day.
    expect(nextMondayKey("2026-12-06")).toBe("2026-12-07")
  })

  it("is a week ahead on a Monday", () => {
    expect(nextMondayKey("2026-12-07")).toBe("2026-12-14")
  })
})

describe("moveDayKey", () => {
  const day = "2026-09-04" // Friday

  it("moves by a day or a week with the arrows", () => {
    expect(moveDayKey(day, "ArrowLeft")).toBe("2026-09-03")
    expect(moveDayKey(day, "ArrowRight")).toBe("2026-09-05")
    expect(moveDayKey(day, "ArrowUp")).toBe("2026-08-28")
    expect(moveDayKey(day, "ArrowDown")).toBe("2026-09-11")
  })

  it("crosses month and year edges", () => {
    expect(moveDayKey("2026-12-31", "ArrowRight")).toBe("2027-01-01")
    expect(moveDayKey("2026-03-01", "ArrowLeft")).toBe("2026-02-28")
  })

  it("moves a month with PageUp and PageDown", () => {
    expect(moveDayKey(day, "PageUp")).toBe("2026-08-04")
    expect(moveDayKey(day, "PageDown")).toBe("2026-10-04")
  })

  it("goes to the week's Sunday and Saturday with Home and End", () => {
    expect(moveDayKey(day, "Home")).toBe("2026-08-30")
    expect(moveDayKey(day, "End")).toBe("2026-09-05")
  })

  it("ignores other keys", () => {
    expect(moveDayKey(day, "Enter")).toBeNull()
    expect(moveDayKey(day, "a")).toBeNull()
  })
})

describe("formatting", () => {
  it("labels a day with its long date", () => {
    expect(formatDayLabel("2026-09-04")).toBe("Friday, September 4, 2026")
  })

  it("formats the full due date with the year", () => {
    expect(formatDueFull("2026-09-04")).toBe("Sep 04, 2026")
  })
})

describe("dueHint", () => {
  const today = "2026-12-03"

  it("reads today, tomorrow and future days", () => {
    expect(dueHint("2026-12-03", today)).toBe("today")
    expect(dueHint("2026-12-04", today)).toBe("tomorrow")
    expect(dueHint("2026-12-08", today)).toBe("in 5 days")
  })

  it("reads overdue days", () => {
    expect(dueHint("2026-12-02", today)).toBe("1 day overdue")
    expect(dueHint("2026-11-30", today)).toBe("3 days overdue")
  })

  it("counts across a DST change", () => {
    expect(dueHint("2027-03-20", "2027-03-10")).toBe("in 10 days")
  })
})
