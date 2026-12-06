import { describe, expect, it } from "vitest"

import { matchesTicketFilters, type TicketFilters } from "@/lib/tickets/filters"
import { groupByMilestone } from "@/lib/tickets/milestone-groups"
import type { TicketDTO } from "@/lib/tickets/types"

let nextNumber = 1

function ticket(overrides: Partial<TicketDTO>): TicketDTO {
  const number = nextNumber++
  return {
    id: `id-${number}`,
    key: `CB-${number}`,
    project: "CB",
    number,
    ref: null,
    kind: "task",
    title: `Ticket ${number}`,
    body: null,
    status: "todo",
    priority: null,
    due_date: null,
    milestone: null,
    parent_id: null,
    parent: null,
    blocked_by: [],
    blocked: false,
    brief_path: null,
    pr_url: null,
    model: null,
    models: [],
    sort_order: 0,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    done_at: null,
    progress: null,
    child_count: 0,
    note_count: 0,
    ...overrides,
  }
}

function milestone(ref: string, overrides: Partial<TicketDTO> = {}) {
  return ticket({ kind: "milestone", ref, milestone: ref, title: `${ref} title`, ...overrides })
}

function child(parent: TicketDTO, overrides: Partial<TicketDTO> = {}) {
  return ticket({
    parent_id: parent.id,
    parent: parent.key,
    milestone: parent.ref,
    ...overrides,
  })
}

const NO_FILTERS: TicketFilters = {
  statuses: [],
  priorities: [],
  kinds: [],
  models: [],
  milestone: null,
  blockers: null,
  query: "",
}

const filterBy = (filters: TicketFilters) => (item: TicketDTO) =>
  matchesTicketFilters(item, filters)

const refs =(sections: { milestone: TicketDTO | null }[]) =>
  sections.map((section) => section.milestone?.ref ?? null)

describe("groupByMilestone", () => {
  it("lists open milestones in numeric ref order and folds done ones at the end", () => {
    const m10 = milestone("M10")
    const m2 = milestone("M2")
    const m1 = milestone("M1", { status: "done" })
    const m3 = milestone("M3", { status: "in_progress" })
    const m0 = milestone("M0", { status: "done" })

    const groups = groupByMilestone([m10, m2, m1, m3, m0], null)

    expect(refs(groups.open)).toEqual(["M2", "M3", "M10"])
    expect(refs(groups.done)).toEqual(["M0", "M1"])
    expect(groups.hasMilestones).toBe(true)
  })

  it("lists milestones in the server's order: numbered refs first, then the rest", () => {
    const groups = groupByMilestone(
      [milestone("Launch"), milestone("M10"), milestone("M2"), milestone("M1")],
      null
    )

    expect(refs(groups.open)).toEqual(["M1", "M2", "M10", "Launch"])
  })

  it("orders tickets in a milestone by status, then ref", () => {
    const m1 = milestone("M1")
    const done = child(m1, { ref: "M1-1", status: "done" })
    const todo2 = child(m1, { ref: "M1-10", status: "todo" })
    const backlog = child(m1, { ref: "M1-2", status: "backlog" })
    const review = child(m1, { ref: "M1-3", status: "in_review" })
    const todo1 = child(m1, { ref: "M1-9", status: "todo" })
    const progress = child(m1, { ref: "M1-4", status: "in_progress" })

    const [section] = groupByMilestone(
      [done, todo2, backlog, m1, review, todo1, progress],
      null
    ).open

    expect(section.tickets.map((item) => item.ref)).toEqual([
      "M1-4",
      "M1-3",
      "M1-9",
      "M1-10",
      "M1-2",
      "M1-1",
    ])
    expect(section.total).toBe(6)
    expect(section.done).toBe(1)
  })

  it("puts a ticket in its milestone by parent only", () => {
    const m1 = milestone("M1")
    const byParent = child(m1, { milestone: null })
    const byName = ticket({ milestone: "M1" })
    const unknownName = ticket({ milestone: "Someday" })
    const loose = ticket({})

    const groups = groupByMilestone(
      [m1, byParent, byName, unknownName, loose],
      null
    )

    expect(groups.open[0].tickets.map((item) => item.id)).toEqual([
      byParent.id,
    ])
    expect(groups.noMilestone?.tickets.map((item) => item.id)).toEqual([
      byName.id,
      unknownName.id,
      loose.id,
    ])
  })

  it("section totals match the milestone's server progress (children by parent)", () => {
    const m1 = milestone("M1")
    const kids = [
      child(m1, { status: "done" }),
      child(m1, { status: "todo" }),
      child(m1, { milestone: null, status: "done" }),
    ]
    const nameOnly = ticket({ milestone: "M1", status: "done" })
    // The server counts a milestone's children by parent_id.
    const children = kids.filter((item) => item.parent_id === m1.id)
    m1.progress = {
      done: children.filter((item) => item.status === "done").length,
      total: children.length,
    }

    const [section] = groupByMilestone([m1, ...kids, nameOnly], null).open

    expect({ done: section.done, total: section.total }).toEqual(m1.progress)
  })

  it("keeps empty open milestones but drops an empty No milestone group", () => {
    const m1 = milestone("M1")

    const groups = groupByMilestone([m1], null)

    expect(groups.open).toEqual([
      { milestone: m1, tickets: [], total: 0, done: 0 },
    ])
    expect(groups.noMilestone).toBeNull()
  })

  it("has no milestones when the project only holds loose tickets", () => {
    const loose = ticket({})

    const groups = groupByMilestone([loose], null)

    expect(groups.hasMilestones).toBe(false)
    expect(groups.open).toEqual([])
    expect(groups.noMilestone?.tickets).toEqual([loose])
  })

  it("with a filter on, hides sections without matches and keeps true totals", () => {
    const m1 = milestone("M1")
    const m2 = milestone("M2")
    const m3 = milestone("M3", { status: "done" })
    const m4 = milestone("M4", { status: "done" })
    const m1Todo = child(m1, { status: "todo" })
    const m1Done = child(m1, { status: "done" })
    const m1Backlog = child(m1, { status: "backlog" })
    child(m2, { status: "done" })
    const m3Todo = child(m3, { status: "todo" })
    const m4Done = child(m4, { status: "done" })
    const looseDone = ticket({ status: "done" })
    const all = [m1, m2, m3, m4, m1Todo, m1Done, m1Backlog, m3Todo, m4Done, looseDone]
    all.push(child(m2, { status: "done" }))

    const groups = groupByMilestone(
      all,
      filterBy({ ...NO_FILTERS, statuses: ["todo"] })
    )

    expect(groups.open).toEqual([
      { milestone: m1, tickets: [m1Todo], total: 3, done: 1 },
    ])
    expect(groups.noMilestone).toBeNull()
    expect(groups.done).toEqual([
      { milestone: m3, tickets: [m3Todo], total: 1, done: 0 },
    ])
    expect(groups.hasMilestones).toBe(true)
  })

  it("filters by search text through the shared filter rules", () => {
    const m1 = milestone("M1")
    const login = child(m1, { title: "Fix login" })
    child(m1, { title: "Ship docs" })

    const groups = groupByMilestone(
      [m1, login],
      filterBy({ ...NO_FILTERS, query: "login" })
    )

    expect(groups.open[0].tickets).toEqual([login])
  })
})
