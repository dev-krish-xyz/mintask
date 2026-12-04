import { describe, expect, it } from "vitest"

import { getScrollableDayKeys } from "./dates"

describe("getScrollableDayKeys", () => {
  it("spans 60 days back to 45 days ahead of today", () => {
    const days = getScrollableDayKeys("2026-12-04", "2026-12-04")
    expect(days).toHaveLength(106)
    expect(days[0]).toBe("2026-10-05")
    expect(days.at(-1)).toBe("2027-01-18")
  })

  it("stretches to include a selected day outside the window", () => {
    const days = getScrollableDayKeys("2027-03-01", "2026-12-04")
    expect(days[0]).toBe("2026-10-05")
    expect(days.at(-1)).toBe("2027-03-01")
  })

  it("returns no days for an empty or invalid key instead of looping forever", () => {
    expect(getScrollableDayKeys("", "")).toEqual([])
    expect(getScrollableDayKeys("2026-12-04", "")).toEqual([])
    expect(getScrollableDayKeys("not-a-date", "2026-12-04")).toEqual([])
  })
})
