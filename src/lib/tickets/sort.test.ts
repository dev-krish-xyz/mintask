import { describe, expect, it } from "vitest"

import { compareBoardTickets, compareMilestones, compareTickets } from "@/lib/tickets/sort"

describe("compareMilestones", () => {
  it("orders naturally: M2 before M10", () => {
    expect(compareMilestones("M2", "M10")).toBeLessThan(0)
    expect(compareMilestones("M10", "M2")).toBeGreaterThan(0)
  })

  it("orders M1a before M1b", () => {
    expect(compareMilestones("M1a", "M1b")).toBeLessThan(0)
  })

  it("puts null last", () => {
    expect(compareMilestones(null, "M0")).toBeGreaterThan(0)
    expect(compareMilestones("M0", null)).toBeLessThan(0)
    expect(compareMilestones(null, null)).toBe(0)
  })

  it("sorts a full list", () => {
    const list = ["M10", null, "M1b", "M2", "M1a", "M0"]
    expect([...list].sort(compareMilestones)).toEqual(["M0", "M1a", "M1b", "M2", "M10", null])
  })
})

describe("compareTickets", () => {
  const t = (milestone: string | null, sortOrder: number, number: number) => ({
    milestone,
    sortOrder,
    number,
  })

  it("milestone wins over sort order", () => {
    expect(compareTickets(t("M2", 9, 9), t("M10", 0, 1))).toBeLessThan(0)
  })

  it("then sort order", () => {
    expect(compareTickets(t("M1", 1, 9), t("M1", 2, 1))).toBeLessThan(0)
  })

  it("then number", () => {
    expect(compareTickets(t("M1", 1, 2), t("M1", 1, 3))).toBeLessThan(0)
    expect(compareTickets(t("M1", 1, 3), t("M1", 1, 3))).toBe(0)
  })

  it("board order ignores milestone", () => {
    expect(compareBoardTickets(t("M10", 1, 5), t("M2", 2, 1))).toBeLessThan(0)
    expect(compareBoardTickets(t(null, 1, 2), t(null, 1, 1))).toBeGreaterThan(0)
  })
})
