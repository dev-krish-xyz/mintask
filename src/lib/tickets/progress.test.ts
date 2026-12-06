import { describe, expect, it } from "vitest"

import { progressPercent } from "@/lib/tickets/progress"

describe("progressPercent", () => {
  it("rounds down to a whole number", () => {
    expect(progressPercent(4, 7)).toBe(57)
    expect(progressPercent(2, 3)).toBe(66)
    expect(progressPercent(1, 2)).toBe(50)
    expect(progressPercent(57, 100)).toBe(57)
  })

  it("is 0 when there is nothing to measure or nothing done", () => {
    expect(progressPercent(0, 0)).toBe(0)
    expect(progressPercent(0, 5)).toBe(0)
  })

  it("shows 1 when something is done but rounding would give 0", () => {
    expect(progressPercent(1, 300)).toBe(1)
  })

  it("reaches 100 only when every child is done", () => {
    expect(progressPercent(199, 200)).toBe(99)
    expect(progressPercent(5, 5)).toBe(100)
    expect(progressPercent(6, 5)).toBe(100)
  })
})
