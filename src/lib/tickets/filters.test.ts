import { describe, expect, it } from "vitest"

import {
  blockerParam,
  defaultNewTicketStatus,
  listParam,
  matchesTicketFilters,
  milestoneOptions,
  modelFilterOptions,
  parseBlockerParam,
  parseFreeListParam,
  parseListParam,
  parseSortParam,
  PRIORITY_FILTERS,
  sortParam,
  toggleListValue,
  type TicketFilters,
} from "@/lib/tickets/filters"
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

const none: TicketFilters = {
  statuses: [],
  priorities: [],
  kinds: [],
  models: [],
  milestone: null,
  blockers: null,
  query: "",
}

describe("matchesTicketFilters", () => {
  it("matches everything with no filters", () => {
    expect(matchesTicketFilters(ticket({}), none)).toBe(true)
  })

  it("is OR inside a facet and AND across facets", () => {
    const a = ticket({ status: "in_progress", priority: "high" })
    const b = ticket({ status: "in_review", priority: "low" })
    const filters = {
      ...none,
      statuses: ["in_progress", "in_review"] as const,
      priorities: ["high"] as const,
    }
    expect(matchesTicketFilters(a, filters)).toBe(true)
    expect(matchesTicketFilters(b, filters)).toBe(false)
  })

  it("matches no priority with none", () => {
    const filters = { ...none, priorities: ["none"] as const }
    expect(matchesTicketFilters(ticket({}), filters)).toBe(true)
    expect(matchesTicketFilters(ticket({ priority: "low" }), filters)).toBe(false)
  })

  it("filters by milestone and no milestone", () => {
    const m = ticket({ milestone: "M1" })
    expect(matchesTicketFilters(m, { ...none, milestone: "M1" })).toBe(true)
    expect(matchesTicketFilters(m, { ...none, milestone: "none" })).toBe(false)
    expect(matchesTicketFilters(ticket({}), { ...none, milestone: "none" })).toBe(
      true
    )
  })

  it("keeps the chosen milestone's own card, matched by its ref", () => {
    const filters = { ...none, milestone: "M1" }
    const own = ticket({ kind: "milestone", ref: "M1", milestone: null })
    const other = ticket({ kind: "milestone", ref: "M2", milestone: null })
    expect(matchesTicketFilters(own, filters)).toBe(true)
    expect(matchesTicketFilters(other, filters)).toBe(false)
  })

  it("matches a milestone without a ref by its label", () => {
    const own = ticket({ kind: "milestone", ref: null, milestone: "Beta" })
    expect(matchesTicketFilters(own, { ...none, milestone: "Beta" })).toBe(true)
  })

  it("leaves milestone cards out of no milestone", () => {
    const card = ticket({ kind: "milestone", ref: "M1", milestone: null })
    expect(matchesTicketFilters(card, { ...none, milestone: "none" })).toBe(false)
  })
})

describe("milestoneOptions", () => {
  it("lists milestone tickets in milestone order with done and progress", () => {
    const tickets = [
      ticket({ kind: "task", milestone: "M1", number: 9 }),
      ticket({
        kind: "milestone",
        number: 3,
        ref: "M10",
        title: "Launch",
        progress: { done: 0, total: 2 },
      }),
      ticket({
        kind: "milestone",
        number: 1,
        ref: "M2",
        title: "Beta",
        status: "done",
        progress: { done: 4, total: 4 },
      }),
      ticket({
        kind: "milestone",
        number: 2,
        ref: null,
        milestone: "Someday",
        title: "Later",
        progress: null,
      }),
    ]
    expect(milestoneOptions(tickets)).toEqual([
      { name: "M2", title: "Beta", done: true, progress: { done: 4, total: 4 } },
      { name: "M10", title: "Launch", done: false, progress: { done: 0, total: 2 } },
      { name: "Someday", title: "Later", done: false, progress: { done: 0, total: 0 } },
    ])
  })

  it("skips a milestone ticket with neither ref nor label", () => {
    expect(
      milestoneOptions([ticket({ kind: "milestone", ref: null, milestone: null })])
    ).toEqual([])
  })
})

describe("matchesTicketFilters, other facets", () => {
  it("filters by model short name across id forms", () => {
    const direct = ticket({ models: ["claude-opus-5-5"] })
    const gateway = ticket({ models: ["llama-3", "anthropic/claude-opus-5-5"] })
    const other = ticket({ models: ["llama-3"] })
    const untouched = ticket({})
    const filters = { ...none, models: ["Opus 5.5"] }
    expect(matchesTicketFilters(direct, filters)).toBe(true)
    expect(matchesTicketFilters(gateway, filters)).toBe(true)
    expect(matchesTicketFilters(other, filters)).toBe(false)
    expect(matchesTicketFilters(untouched, filters)).toBe(false)
    // Values inside the facet are OR.
    const either = { ...none, models: ["Opus 5.5", "llama-3"] }
    expect(matchesTicketFilters(other, either)).toBe(true)
    expect(matchesTicketFilters(untouched, either)).toBe(false)
    // Empty selection means no filter.
    expect(matchesTicketFilters(untouched, none)).toBe(true)
  })

  it("ANDs the model facet with the others", () => {
    const t = ticket({ status: "done", models: ["claude-opus-5-5"] })
    const filters = { ...none, models: ["Opus 5.5"] }
    expect(matchesTicketFilters(t, { ...filters, statuses: ["done"] })).toBe(true)
    expect(matchesTicketFilters(t, { ...filters, statuses: ["todo"] })).toBe(
      false
    )
  })

  it("filters to blocked tickets", () => {
    const filters = { ...none, blockers: "blocked" as const }
    expect(matchesTicketFilters(ticket({ blocked: true }), filters)).toBe(true)
    expect(
      matchesTicketFilters(ticket({ blocked: true, status: "in_progress" }), filters)
    ).toBe(true)
    expect(matchesTicketFilters(ticket({}), filters)).toBe(false)
  })

  it("filters to ready tickets: todo, not a milestone, not blocked", () => {
    const filters = { ...none, blockers: "ready" as const }
    expect(matchesTicketFilters(ticket({}), filters)).toBe(true)
    expect(matchesTicketFilters(ticket({ blocked: true }), filters)).toBe(false)
    expect(matchesTicketFilters(ticket({ status: "backlog" }), filters)).toBe(false)
    expect(matchesTicketFilters(ticket({ status: "in_progress" }), filters)).toBe(
      false
    )
    expect(matchesTicketFilters(ticket({ kind: "milestone" }), filters)).toBe(false)
  })

  it("ANDs the blockers facet with the others", () => {
    const t = ticket({ blocked: true, priority: "high" })
    const filters = { ...none, blockers: "blocked" as const }
    expect(matchesTicketFilters(t, { ...filters, priorities: ["high"] })).toBe(
      true
    )
    expect(matchesTicketFilters(t, { ...filters, priorities: ["low"] })).toBe(
      false
    )
  })

  it("searches key, title and body", () => {
    const t = ticket({ body: "Session cookie expires" })
    expect(matchesTicketFilters(t, { ...none, query: "cb-1" })).toBe(true)
    expect(matchesTicketFilters(t, { ...none, query: "login" })).toBe(true)
    expect(matchesTicketFilters(t, { ...none, query: "cookie" })).toBe(true)
    expect(matchesTicketFilters(t, { ...none, query: "logout" })).toBe(false)
  })
})

describe("list params", () => {
  it("keeps known values in allowed order", () => {
    expect(parseListParam("none, high,bogus,high", PRIORITY_FILTERS)).toEqual([
      "high",
      "none",
    ])
    expect(parseListParam(null, PRIORITY_FILTERS)).toEqual([])
  })

  it("toggles in order", () => {
    expect(toggleListValue(["low"], "high", PRIORITY_FILTERS)).toEqual([
      "high",
      "low",
    ])
    expect(toggleListValue(["high", "low"], "high", PRIORITY_FILTERS)).toEqual([
      "low",
    ])
  })

  it("writes null for an empty list", () => {
    expect(listParam([])).toBeNull()
    expect(listParam(["a", "b"])).toBe("a,b")
  })

  it("parses free-text lists: trimmed, no empties, deduped", () => {
    expect(parseFreeListParam(" Opus 5.5,,GPT-5.1 Codex , Opus 5.5,")).toEqual([
      "Opus 5.5",
      "GPT-5.1 Codex",
    ])
    expect(parseFreeListParam(" , ")).toEqual([])
    expect(parseFreeListParam(null)).toEqual([])
  })

  it("round-trips model names through the URL", () => {
    const search = new URLSearchParams()
    search.set("model", listParam(["Opus 5.5", "GPT-5.1 Codex"])!)
    const parsed = new URLSearchParams(search.toString())
    expect(parseFreeListParam(parsed.get("model"))).toEqual([
      "Opus 5.5",
      "GPT-5.1 Codex",
    ])
  })
})

describe("blockers param", () => {
  it("parses blocked and ready, anything else means any", () => {
    expect(parseBlockerParam("blocked")).toBe("blocked")
    expect(parseBlockerParam(" ready ")).toBe("ready")
    expect(parseBlockerParam("bogus")).toBeNull()
    expect(parseBlockerParam("blocked,ready")).toBeNull()
    expect(parseBlockerParam("")).toBeNull()
    expect(parseBlockerParam(null)).toBeNull()
  })

  it("round-trips through the URL, any drops the param", () => {
    expect(parseBlockerParam(blockerParam("ready"))).toBe("ready")
    expect(parseBlockerParam(blockerParam("blocked"))).toBe("blocked")
    expect(blockerParam(null)).toBeNull()
  })
})

describe("modelFilterOptions", () => {
  it("groups ids by short name and counts tickets", () => {
    const options = modelFilterOptions(
      [
        ticket({ models: ["claude-opus-5-5", "anthropic/claude-opus-5-5"] }),
        ticket({ models: ["llama-3"] }),
        ticket({ models: ["anthropic/claude-opus-5-5", "llama-3"] }),
        ticket({ models: ["alpaca"] }),
        ticket({}),
      ],
      []
    )
    expect(options).toEqual([
      { name: "llama-3", model: "llama-3", count: 2 },
      { name: "Opus 5.5", model: "claude-opus-5-5", count: 2 },
      { name: "alpaca", model: "alpaca", count: 1 },
    ])
  })

  it("keeps a selected name no ticket has", () => {
    expect(modelFilterOptions([ticket({})], ["Gone 1"])).toEqual([
      { name: "Gone 1", model: "Gone 1", count: 0 },
    ])
    expect(modelFilterOptions([ticket({})], [])).toEqual([])
  })
})

describe("sort params", () => {
  it("parses ascending, descending and unknown keys", () => {
    expect(parseSortParam("due")).toEqual({ key: "due", desc: false })
    expect(parseSortParam("-priority")).toEqual({ key: "priority", desc: true })
    expect(parseSortParam("title")).toBeNull()
    expect(parseSortParam(null)).toBeNull()
  })

  it("round-trips", () => {
    expect(sortParam({ key: "due", desc: true })).toBe("-due")
    expect(sortParam(null)).toBeNull()
  })
})

describe("defaultNewTicketStatus", () => {
  const all = ["backlog", "todo", "in_progress", "in_review", "done"] as const

  it("uses the only visible status", () => {
    expect(defaultNewTicketStatus(["in_review"])).toBe("in_review")
    expect(defaultNewTicketStatus(["in_review"], "todo")).toBe("in_review")
  })

  it("uses the phone lane when it is visible", () => {
    expect(defaultNewTicketStatus(all, "in_progress")).toBe("in_progress")
    expect(defaultNewTicketStatus(["todo", "done"], "backlog")).toBe("todo")
  })

  it("keeps To do when it is visible", () => {
    expect(defaultNewTicketStatus(all)).toBe("todo")
    expect(defaultNewTicketStatus([])).toBe("todo")
  })

  it("falls back to the first visible status", () => {
    expect(defaultNewTicketStatus(["in_progress", "done"])).toBe("in_progress")
  })
})
