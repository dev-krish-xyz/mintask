import { describe, expect, it } from "vitest"

import {
  nextTableSort,
  sortTickets,
  tableAriaSort,
} from "@/lib/tickets/table-sort"
import type { TicketDTO } from "@/lib/tickets/types"

function ticket(overrides: Partial<TicketDTO>): TicketDTO {
  return {
    id: "id",
    key: "CB-1",
    project: "CB",
    number: 1,
    ref: null,
    kind: "task",
    title: "Fix login",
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

const ids = (tickets: TicketDTO[]) => tickets.map((item) => item.id)

describe("sortTickets", () => {
  it("keeps board order without a sort and returns a copy", () => {
    const input = [ticket({ id: "a" }), ticket({ id: "b" })]
    const output = sortTickets(input, null)
    expect(ids(output)).toEqual(["a", "b"])
    expect(output).not.toBe(input)
  })

  it("sorts by key number and reverses", () => {
    const input = [
      ticket({ id: "a", number: 12 }),
      ticket({ id: "b", number: 2 }),
      ticket({ id: "c", number: 7 }),
    ]
    expect(ids(sortTickets(input, { key: "key", desc: false }))).toEqual([
      "b",
      "c",
      "a",
    ])
    expect(ids(sortTickets(input, { key: "key", desc: true }))).toEqual([
      "a",
      "c",
      "b",
    ])
  })

  it("sorts by status in board order", () => {
    const input = [
      ticket({ id: "done", status: "done" }),
      ticket({ id: "backlog", status: "backlog" }),
      ticket({ id: "review", status: "in_review" }),
    ]
    expect(ids(sortTickets(input, { key: "status", desc: false }))).toEqual([
      "backlog",
      "review",
      "done",
    ])
  })

  it("sorts priority high first with empty last in both directions", () => {
    const input = [
      ticket({ id: "none" }),
      ticket({ id: "low", priority: "low" }),
      ticket({ id: "high", priority: "high" }),
      ticket({ id: "medium", priority: "medium" }),
    ]
    expect(ids(sortTickets(input, { key: "priority", desc: false }))).toEqual([
      "high",
      "medium",
      "low",
      "none",
    ])
    expect(ids(sortTickets(input, { key: "priority", desc: true }))).toEqual([
      "low",
      "medium",
      "high",
      "none",
    ])
  })

  it("sorts due earliest first with empty last in both directions", () => {
    const input = [
      ticket({ id: "none" }),
      ticket({ id: "late", due_date: "2027-01-05" }),
      ticket({ id: "early", due_date: "2026-11-30" }),
      ticket({ id: "none2" }),
    ]
    expect(ids(sortTickets(input, { key: "due", desc: false }))).toEqual([
      "early",
      "late",
      "none",
      "none2",
    ])
    expect(ids(sortTickets(input, { key: "due", desc: true }))).toEqual([
      "late",
      "early",
      "none",
      "none2",
    ])
  })

  it("sorts milestone progress most done first; others and empty last", () => {
    const input = [
      ticket({ id: "task", progress: { done: 1, total: 1 } }),
      ticket({ id: "empty", kind: "milestone", progress: { done: 0, total: 0 } }),
      ticket({ id: "half", kind: "milestone", progress: { done: 1, total: 2 } }),
      ticket({ id: "full", kind: "milestone", progress: { done: 3, total: 3 } }),
    ]
    expect(ids(sortTickets(input, { key: "progress", desc: false }))).toEqual([
      "full",
      "half",
      "task",
      "empty",
    ])
    expect(ids(sortTickets(input, { key: "progress", desc: true }))).toEqual([
      "half",
      "full",
      "task",
      "empty",
    ])
  })

  it("breaks ties by board order in both directions", () => {
    const input = [
      ticket({ id: "a", priority: "high" }),
      ticket({ id: "b", priority: "low" }),
      ticket({ id: "c", priority: "high" }),
    ]
    expect(ids(sortTickets(input, { key: "priority", desc: false }))).toEqual([
      "a",
      "c",
      "b",
    ])
    expect(ids(sortTickets(input, { key: "priority", desc: true }))).toEqual([
      "b",
      "a",
      "c",
    ])
  })
})

describe("nextTableSort", () => {
  it("cycles natural, reversed, then board order", () => {
    const first = nextTableSort(null, "due")
    expect(first).toEqual({ key: "due", desc: false })
    const second = nextTableSort(first, "due")
    expect(second).toEqual({ key: "due", desc: true })
    expect(nextTableSort(second, "due")).toBeNull()
  })

  it("starts a different column at its natural direction", () => {
    expect(nextTableSort({ key: "due", desc: true }, "priority")).toEqual({
      key: "priority",
      desc: false,
    })
  })
})

describe("tableAriaSort", () => {
  it("is none for other or no sort", () => {
    expect(tableAriaSort(null, "due")).toBe("none")
    expect(tableAriaSort({ key: "key", desc: false }, "due")).toBe("none")
  })

  it("follows each key's natural direction", () => {
    expect(tableAriaSort({ key: "due", desc: false }, "due")).toBe("ascending")
    expect(tableAriaSort({ key: "due", desc: true }, "due")).toBe("descending")
    expect(tableAriaSort({ key: "priority", desc: false }, "priority")).toBe(
      "descending"
    )
    expect(tableAriaSort({ key: "progress", desc: true }, "progress")).toBe(
      "ascending"
    )
  })
})
