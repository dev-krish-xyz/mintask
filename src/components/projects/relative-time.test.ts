import { describe, expect, it } from "vitest"

import { formatRelativeTime } from "@/components/projects/relative-time"

// Local times, so calendar days follow the machine's zone like the app does.
const now = new Date(2026, 11, 6, 15, 30)
const at = (...parts: [number, number, number, number?, number?]) =>
  new Date(parts[0], parts[1], parts[2], parts[3] ?? 0, parts[4] ?? 0).toISOString()

describe("formatRelativeTime", () => {
  it("says just now under a minute, and for a time slightly ahead", () => {
    expect(formatRelativeTime(at(2026, 11, 6, 15, 30), now)).toBe("just now")
    expect(formatRelativeTime(at(2026, 11, 6, 15, 31), now)).toBe("just now")
  })

  it("counts minutes under an hour and hours under a day", () => {
    expect(formatRelativeTime(at(2026, 11, 6, 15, 25), now)).toBe("5m ago")
    expect(formatRelativeTime(at(2026, 11, 6, 12, 10), now)).toBe("3h ago")
    expect(formatRelativeTime(at(2026, 11, 5, 16, 0), now)).toBe("23h ago")
  })

  it("says Yesterday, then days under a week", () => {
    expect(formatRelativeTime(at(2026, 11, 5, 9, 0), now)).toBe("Yesterday")
    expect(formatRelativeTime(at(2026, 11, 2, 9, 0), now)).toBe("4d ago")
  })

  it("shows the date from a week on, with the year only when it differs", () => {
    expect(formatRelativeTime(at(2026, 10, 12, 9, 0), now)).toBe("12 Nov")
    expect(formatRelativeTime(at(2025, 10, 12, 9, 0), now)).toBe("12 Nov 2025")
  })
})
