import { describe, expect, it } from "vitest"

import {
  importSchema,
  noteCreateSchema,
  projectCreateSchema,
  ticketCreateSchema,
  ticketListQuerySchema,
  ticketPatchSchema,
} from "@/lib/tickets/validation"

describe("projectCreateSchema", () => {
  it("upper-cases the key", () => {
    expect(projectCreateSchema.parse({ key: "cb", name: "CitedBy" }).key).toBe("CB")
  })

  it.each(["c", "cbcdefg", "c1", "", "c b"])("rejects key %j", (key) => {
    expect(projectCreateSchema.safeParse({ key, name: "X" }).success).toBe(false)
  })

  it("requires a name", () => {
    expect(projectCreateSchema.safeParse({ key: "CB", name: "  " }).success).toBe(false)
  })
})

describe("ticketCreateSchema", () => {
  const base = { project: "cb", title: "Hello" }

  it("applies defaults", () => {
    const out = ticketCreateSchema.parse(base)
    expect(out).toMatchObject({ project: "CB", kind: "task", status: "backlog" })
  })

  it("normalises status spelling", () => {
    expect(ticketCreateSchema.parse({ ...base, status: "In Progress" }).status).toBe("in_progress")
  })

  it("rejects unknown status and kind", () => {
    expect(ticketCreateSchema.safeParse({ ...base, status: "nope" }).success).toBe(false)
    expect(ticketCreateSchema.safeParse({ ...base, kind: "epic" }).success).toBe(false)
  })

  it("requires a title", () => {
    expect(ticketCreateSchema.safeParse({ project: "CB", title: " " }).success).toBe(false)
    expect(ticketCreateSchema.safeParse({ project: "CB" }).success).toBe(false)
  })

  it("turns empty strings into null", () => {
    const out = ticketCreateSchema.parse({ ...base, milestone: "", body: "  ", ref: "", pr_url: "" })
    expect(out.milestone).toBeNull()
    expect(out.body).toBeNull()
    expect(out.ref).toBeNull()
    expect(out.pr_url).toBeNull()
  })

  it("accepts http and https pr_url only", () => {
    expect(ticketCreateSchema.safeParse({ ...base, pr_url: "https://github.com/a/b/pull/1" }).success).toBe(true)
    expect(ticketCreateSchema.safeParse({ ...base, pr_url: "http://example.com/x" }).success).toBe(true)
    expect(ticketCreateSchema.safeParse({ ...base, pr_url: "javascript:alert(1)" }).success).toBe(false)
    expect(ticketCreateSchema.safeParse({ ...base, pr_url: "ftp://example.com/x" }).success).toBe(false)
    expect(ticketCreateSchema.safeParse({ ...base, pr_url: "not a url" }).success).toBe(false)
  })

  it("rejects a bad ref", () => {
    expect(ticketCreateSchema.safeParse({ ...base, ref: "-bad" }).success).toBe(false)
    expect(ticketCreateSchema.safeParse({ ...base, ref: "has space" }).success).toBe(false)
    expect(ticketCreateSchema.safeParse({ ...base, ref: "M3b-2" }).success).toBe(true)
  })
})

describe("ticketPatchSchema", () => {
  it("requires at least one field", () => {
    expect(ticketPatchSchema.safeParse({}).success).toBe(false)
  })

  it("accepts a single field", () => {
    expect(ticketPatchSchema.safeParse({ title: "New" }).success).toBe(true)
  })

  it("keeps null as a clear and absent as undefined", () => {
    const out = ticketPatchSchema.parse({ milestone: null })
    expect(out.milestone).toBeNull()
    expect(out.title).toBeUndefined()
    expect(out.status).toBeUndefined()
  })

  it("empty string clears an optional field", () => {
    expect(ticketPatchSchema.parse({ pr_url: "" }).pr_url).toBeNull()
  })

  it("rejects javascript: pr_url", () => {
    expect(ticketPatchSchema.safeParse({ pr_url: "javascript:alert(1)" }).success).toBe(false)
  })

  it("rejects negative or fractional sort_order", () => {
    expect(ticketPatchSchema.safeParse({ sort_order: -1 }).success).toBe(false)
    expect(ticketPatchSchema.safeParse({ sort_order: 1.5 }).success).toBe(false)
    expect(ticketPatchSchema.safeParse({ sort_order: 0 }).success).toBe(true)
  })
})

describe("noteCreateSchema", () => {
  it("requires text", () => {
    expect(noteCreateSchema.safeParse({ text: "  " }).success).toBe(false)
    expect(noteCreateSchema.parse({ text: " hi " }).text).toBe("hi")
  })
})

describe("ticketListQuerySchema", () => {
  it("parses csv lists and normalises statuses", () => {
    const out = ticketListQuerySchema.parse({
      project: "cb",
      status: "todo, in-progress",
      kind: "brief,task",
      milestone: "M0",
      q: "rls",
    })
    expect(out).toEqual({
      project: "CB",
      status: ["todo", "in_progress"],
      kind: ["brief", "task"],
      milestone: "M0",
      q: "rls",
    })
  })

  it("allows an empty query", () => {
    expect(ticketListQuerySchema.parse({})).toEqual({})
  })

  it("rejects unknown status or kind values", () => {
    expect(ticketListQuerySchema.safeParse({ status: "todo,bogus" }).success).toBe(false)
    expect(ticketListQuerySchema.safeParse({ kind: "epic" }).success).toBe(false)
  })

  it("rejects an empty csv", () => {
    expect(ticketListQuerySchema.safeParse({ status: " , " }).success).toBe(false)
  })
})

describe("importSchema", () => {
  it("accepts a valid payload and leaves kind and status undefined when omitted", () => {
    const out = importSchema.parse({
      project: "cb",
      tickets: [{ ref: "M0", title: "Foundation" }],
    })
    expect(out.project).toBe("CB")
    expect(out.tickets[0].kind).toBeUndefined()
    expect(out.tickets[0].status).toBeUndefined()
    expect(out.tickets[0].sort_order).toBeUndefined()
  })

  it("rejects duplicate refs", () => {
    const res = importSchema.safeParse({
      project: "CB",
      tickets: [
        { ref: "M0", title: "A" },
        { ref: "M0", title: "B" },
      ],
    })
    expect(res.success).toBe(false)
  })

  it("rejects a self parent", () => {
    const res = importSchema.safeParse({
      project: "CB",
      tickets: [{ ref: "M0", title: "A", parent: "M0" }],
    })
    expect(res.success).toBe(false)
  })

  it("rejects empty and oversize lists", () => {
    expect(importSchema.safeParse({ project: "CB", tickets: [] }).success).toBe(false)
    const many = Array.from({ length: 1001 }, (_, i) => ({ ref: `R${i}`, title: "t" }))
    expect(importSchema.safeParse({ project: "CB", tickets: many }).success).toBe(false)
  })

  it("requires ref and title", () => {
    expect(importSchema.safeParse({ project: "CB", tickets: [{ title: "x" }] }).success).toBe(false)
    expect(importSchema.safeParse({ project: "CB", tickets: [{ ref: "A" }] }).success).toBe(false)
  })
})
