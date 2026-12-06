import { describe, expect, it } from "vitest"

import { compareMilestoneOrder } from "@/lib/tickets/milestone-order"

const m = (ref: string | null, number: number) => ({ ref, number })
const order = (list: { ref: string | null; number: number }[]) =>
  [...list].sort(compareMilestoneOrder).map((item) => item.ref ?? `#${item.number}`)

describe("compareMilestoneOrder", () => {
  it("orders by the first number in the ref, not by text", () => {
    expect(order([m("M10", 1), m("M2", 2), m("M1", 3)])).toEqual(["M1", "M2", "M10"])
  })

  it("puts refs without a number after numbered ones, and missing refs last", () => {
    expect(order([m(null, 1), m("Launch", 2), m("M10", 3), m("M1", 4), m("M2", 5)])).toEqual([
      "M1",
      "M2",
      "M10",
      "Launch",
      "#1",
    ])
  })

  it("breaks a number tie by the ref's text, then by ticket number", () => {
    expect(order([m("M1b", 1), m("M1a", 2), m("M01", 3)])).toEqual(["M01", "M1a", "M1b"])
    expect(order([m("Beta", 4), m("Alpha", 9)])).toEqual(["Alpha", "Beta"])
    expect(order([m(null, 7), m(null, 3)])).toEqual(["#3", "#7"])
  })

  it("compares long numbers exactly", () => {
    expect(
      order([m("M90071992547409930", 1), m("M90071992547409929", 2), m("M9", 3)])
    ).toEqual(["M9", "M90071992547409929", "M90071992547409930"])
  })
})
