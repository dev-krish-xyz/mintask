import { describe, expect, it } from "vitest"

import { detectSectionChanges, holdCompleting, holdDoneLabel, type SectionEntry } from "./milestone-changes"
import { groupByMilestone } from "@/lib/tickets/milestone-groups"
import type { TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"

let nextNumber = 1

/** Just the fields grouping reads. */
function ticket(fields: Partial<TicketDTO> & { id: string }): TicketDTO {
  return { number: nextNumber++, ref: null, kind: "task", status: "todo", parent_id: null, ...fields } as TicketDTO
}

describe("holdCompleting", () => {
  const milestones = [
    ticket({ id: "m1", ref: "M1", kind: "milestone", status: "in_progress" }),
    ticket({ id: "m2", ref: "M2", kind: "milestone", status: "done" }),
    ticket({ id: "m3", ref: "M3", kind: "milestone", status: "todo" }),
    ticket({ id: "m0", ref: "M0", kind: "milestone", status: "done" }),
  ]
  const tickets = [...milestones, ticket({ id: "a", parent_id: "m2", status: "done" }), ticket({ id: "b" })]
  const groups = groupByMilestone(tickets, null)
  const ids = (sections: { milestone: TicketDTO | null }[]) => sections.map((section) => section.milestone?.id)

  it("puts the completing milestone back in its open slot, by milestone order", () => {
    const held = holdCompleting(groups, "m2")
    expect(ids(held.open)).toEqual(["m1", "m2", "m3"])
    expect(ids(held.done)).toEqual(["m0"])
    expect(held.open[1].tickets.map((item) => item.id)).toEqual(["a"])
    expect(held.noMilestone).toBe(groups.noMilestone)
  })

  it("returns the groups unchanged when nothing is held or the milestone is not in Done", () => {
    expect(holdCompleting(groups, null)).toBe(groups)
    expect(holdCompleting(groups, "m1")).toBe(groups)
  })
})

/** Head entry for a section: a milestone, "none", or the Done label. */
function head(id: string, done: number, total: number, status: SectionEntry["status"] = "todo"): SectionEntry {
  return { kind: "section", id, status, done, total }
}

function row(id: string, section: string, status: TicketStatus): SectionEntry {
  return { kind: "row", id, section, status }
}

const NOTHING = { reordered: [], arrived: [], departed: [], intoDone: [], completed: [], ticked: [] }

describe("detectSectionChanges", () => {
  it("reports nothing for an unchanged list, even as new objects", () => {
    const list = () => [head("m1", 0, 2), row("a", "m1", "todo"), row("b", "m1", "todo")]
    expect(detectSectionChanges(list(), list())).toEqual(NOTHING)
  })

  it("reports a row whose status changed inside its section as reordered", () => {
    const result = detectSectionChanges(
      [head("m1", 0, 2), row("a", "m1", "todo"), row("b", "m1", "todo")],
      [head("m1", 0, 2), row("b", "m1", "in_progress"), row("a", "m1", "todo")]
    )
    expect(result).toEqual({ ...NOTHING, reordered: ["b"] })
  })

  it("reports a created row as arrived and ticks its section's counts", () => {
    const result = detectSectionChanges(
      [head("m1", 0, 1), row("a", "m1", "todo")],
      [head("m1", 0, 2), row("a", "m1", "todo"), row("c", "m1", "todo")]
    )
    expect(result).toEqual({ ...NOTHING, arrived: ["c"], ticked: ["m1"] })
  })

  it("reports a deleted row as departed and ticks its section's counts", () => {
    const result = detectSectionChanges(
      [head("m1", 0, 2), row("a", "m1", "todo"), row("b", "m1", "todo")],
      [head("m1", 0, 1), row("a", "m1", "todo")]
    )
    expect(result).toEqual({ ...NOTHING, departed: ["b"], ticked: ["m1"] })
  })

  it("treats a re-parented row as leaving one section and arriving in the other", () => {
    const result = detectSectionChanges(
      [head("m1", 0, 1), row("a", "m1", "todo"), head("none", 0, 1, null), row("b", "none", "todo")],
      [head("m1", 0, 2), row("a", "m1", "todo"), row("b", "m1", "todo")]
    )
    expect(result).toEqual({ ...NOTHING, arrived: ["b"], departed: ["b"], ticked: ["m1"] })
  })

  it("lists a row that reached Done, which also re-sorts it", () => {
    const result = detectSectionChanges(
      [head("m1", 0, 2, "in_progress"), row("a", "m1", "in_review"), row("b", "m1", "todo")],
      [head("m1", 1, 2, "in_progress"), row("b", "m1", "todo"), row("a", "m1", "done")]
    )
    expect(result).toEqual({ ...NOTHING, reordered: ["a"], intoDone: ["a"], ticked: ["m1"] })
  })

  it("lists a milestone whose own status became Done, and the Done label's count", () => {
    const result = detectSectionChanges(
      [head("m1", 1, 2, "in_progress"), row("a", "m1", "done"), row("b", "m1", "in_review")],
      [
        head("done-label", 1, 1, null),
        head("m1", 2, 2, "done"),
        row("a", "m1", "done"),
        row("b", "m1", "done"),
      ]
    )
    expect(result).toEqual({
      ...NOTHING,
      reordered: ["b"],
      intoDone: ["b"],
      completed: ["m1"],
      ticked: ["m1"],
    })
  })

  it("ticks the Done label when its count changes, and not an unchanged section", () => {
    const result = detectSectionChanges(
      [head("done-label", 1, 1, null), head("m2", 0, 0)],
      [head("done-label", 2, 2, null), head("m2", 0, 0)]
    )
    expect(result).toEqual({ ...NOTHING, ticked: ["done-label"] })
  })
})

describe("holdDoneLabel", () => {
  const before = [head("m1", 2, 2, "in_progress"), head("m0", 1, 1, "done"), head("done-label", 1, 1, null)]
  const after = [head("m0", 1, 1, "done"), head("m1", 2, 2, "done"), head("done-label", 2, 2, null)]

  it("leaves the held milestone out of the Done count, so the hold refresh ticks no Done label", () => {
    expect(holdDoneLabel(after, "m1")).toContainEqual(head("done-label", 1, 1, null))
    expect(detectSectionChanges(before, holdDoneLabel(after, "m1")).ticked).toEqual([])
    // Without the hold the same refresh ticks it.
    expect(detectSectionChanges(before, after).ticked).toEqual(["done-label"])
  })

  it("drops the Done label while the held milestone is its only one", () => {
    const only = [head("m1", 2, 2, "done"), head("done-label", 1, 1, null)]
    expect(holdDoneLabel(only, "m1")).toEqual([head("m1", 2, 2, "done")])
  })

  it("returns the entries unchanged when nothing done is held", () => {
    expect(holdDoneLabel(after, null)).toBe(after)
    expect(holdDoneLabel(before, "m1")).toBe(before)
  })
})
