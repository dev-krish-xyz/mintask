import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { POST as importPOST } from "@/app/api/v1/tickets/import/route"

import { client, type Client } from "./client"
import {
  cleanupUsers,
  createTestUser,
  dbProject,
  dbTickets,
  expectError,
  readJson,
  request,
  type TestUser,
} from "./helpers"

// Every test uses its own project, so the tests run concurrently: each
// database round trip is slow and they never touch the same rows.
describe.concurrent("import", () => {
  let user: TestUser
  let api: Client
  let counter = 0

  /** A fresh project per test keeps tests independent. */
  async function newProject() {
    const key = `I${String.fromCharCode(65 + counter)}`
    counter += 1
    const r = await api.createProject({ key, name: `Import ${key}` })
    expect(r.status).toBe(201)
    return key
  }

  async function state(key: string) {
    const project = (await dbProject(user.userId, key))!
    const rows = await dbTickets(project.id)
    return { seq: project.ticketSeq, rows }
  }

  beforeAll(async () => {
    user = await createTestUser("importer")
    api = client(user.key)
  })
  afterAll(cleanupUsers)

  it("a dry run reports counts and writes nothing", async () => {
    const key = await newProject()
    const before = await state(key)
    const { status, json } = await api.importTickets(
      {
        project: key,
        tickets: [
          { ref: "M0", kind: "milestone", title: "Foundation", milestone: "M0" },
          { ref: "M0-1", kind: "brief", title: "workspace", milestone: "M0", parent: "M0", sort_order: 1 },
        ],
      },
      true
    )
    expect(status).toBe(200)
    expect(json).toMatchObject({ dry_run: true, created: 2, updated: 0, unchanged: 0 })
    expect(json.results).toEqual([
      { ref: "M0", key: null, action: "created" },
      { ref: "M0-1", key: null, action: "created" },
    ])
    const after = await state(key)
    expect(after.rows).toHaveLength(0)
    expect(after.seq).toBe(before.seq)
  })

  it("a real run creates tickets with keys in payload order", async () => {
    const key = await newProject()
    const { status, json } = await api.importTickets({
      project: key,
      tickets: [
        { ref: "M0", kind: "milestone", title: "Foundation", milestone: "M0", body: "Goal" },
        { ref: "M0-1", kind: "brief", title: "workspace", milestone: "M0", parent: "M0", sort_order: 1 },
      ],
    })
    expect(status).toBe(200)
    expect(json).toMatchObject({ dry_run: false, created: 2, updated: 0, unchanged: 0 })
    expect(json.results).toEqual([
      { ref: "M0", key: `${key}-1`, action: "created" },
      { ref: "M0-1", key: `${key}-2`, action: "created" },
    ])

    const child = await api.getTicket(`${key}:M0-1`)
    expect(child.json.ticket).toMatchObject({
      kind: "brief",
      status: "backlog",
      milestone: "M0",
      sort_order: 1,
      parent: `${key}-1`,
    })
    const root = await api.getTicket(`${key}:M0`)
    expect(root.json.ticket.progress).toEqual({ done: 0, total: 1 })
  })

  it("re-running is all unchanged; one new title is one update", async () => {
    const key = await newProject()
    const payload = {
      project: key,
      tickets: [
        { ref: "A", title: "alpha", kind: "task", milestone: "M1" },
        { ref: "B", title: "beta", kind: "task", milestone: "M1", parent: "A" },
        { ref: "C", title: "gamma" },
      ],
    }
    expect((await api.importTickets(payload)).json.created).toBe(3)
    const before = await state(key)

    const again = await api.importTickets(payload)
    expect(again.json).toMatchObject({ created: 0, updated: 0, unchanged: 3 })
    expect(again.json.results.map((r) => r.action)).toEqual(["unchanged", "unchanged", "unchanged"])
    const afterAgain = await state(key)
    expect(afterAgain.seq).toBe(before.seq)
    expect(afterAgain.rows).toHaveLength(3)

    const changed = {
      ...payload,
      tickets: payload.tickets.map((t) => (t.ref === "B" ? { ...t, title: "beta renamed" } : t)),
    }
    const dry = await api.importTickets(changed, true)
    expect(dry.json).toMatchObject({ created: 0, updated: 1, unchanged: 2 })
    expect((await api.getTicket(`${key}:B`)).json.ticket.title).toBe("beta")

    const real = await api.importTickets(changed)
    expect(real.json).toMatchObject({ created: 0, updated: 1, unchanged: 2 })
    expect(real.json.results.find((r) => r.ref === "B")).toEqual({
      ref: "B", key: `${key}-2`, action: "updated",
    })
    expect((await api.getTicket(`${key}:B`)).json.ticket.title).toBe("beta renamed")
  })

  it("never moves an existing ticket's status, even when the payload says otherwise", async () => {
    const key = await newProject()
    await api.importTickets({ project: key, tickets: [{ ref: "S", title: "status", status: "todo" }] })
    await api.patchTicket(`${key}:S`, { status: "done" })

    const again = await api.importTickets({
      project: key,
      tickets: [{ ref: "S", title: "status", status: "backlog" }],
    })
    expect(again.json).toMatchObject({ created: 0, updated: 0, unchanged: 1 })
    const read = await api.getTicket(`${key}:S`)
    expect(read.json.ticket.status).toBe("done")
    expect(read.json.ticket.done_at).not.toBeNull()

    const withTitle = await api.importTickets({
      project: key,
      tickets: [{ ref: "S", title: "status v2", status: "backlog" }],
    })
    expect(withTitle.json.updated).toBe(1)
    expect((await api.getTicket(`${key}:S`)).json.ticket.status).toBe("done")
  })

  it("applies status on create, and accepts dashed spellings", async () => {
    const key = await newProject()
    await api.importTickets({
      project: key,
      tickets: [{ ref: "P", title: "progress", status: "in-progress" }],
    })
    expect((await api.getTicket(`${key}:P`)).json.ticket.status).toBe("in_progress")
  })

  it("leaves fields out of an item alone on an existing ticket", async () => {
    const key = await newProject()
    await api.importTickets({
      project: key,
      tickets: [{ ref: "K", title: "keep", kind: "bug", milestone: "M4", body: "keep body", brief_path: "k.md" }],
    })
    await api.patchTicket(`${key}:K`, { pr_url: "https://example.com/pr/1", sort_order: 9 })
    const again = await api.importTickets({ project: key, tickets: [{ ref: "K", title: "keep" }] })
    expect(again.json.unchanged).toBe(1)
    const read = (await api.getTicket(`${key}:K`)).json.ticket
    expect(read).toMatchObject({
      kind: "bug", milestone: "M4", body: "keep body", brief_path: "k.md",
      pr_url: "https://example.com/pr/1", sort_order: 9,
    })
  })

  it("sets priority and due_date on create, updates them when they differ, leaves them alone when absent", async () => {
    const key = await newProject()
    const first = await api.importTickets({
      project: key,
      tickets: [
        { ref: "P", title: "prio", priority: "High", due_date: "2026-12-31" },
        { ref: "Q", title: "plain" },
      ],
    })
    expect(first.status).toBe(200)
    expect((await api.getTicket(`${key}:P`)).json.ticket).toMatchObject({ priority: "high", due_date: "2026-12-31" })
    expect((await api.getTicket(`${key}:Q`)).json.ticket).toMatchObject({ priority: null, due_date: null })

    const same = await api.importTickets({
      project: key,
      tickets: [{ ref: "P", title: "prio", priority: "high", due_date: "2026-12-31" }, { ref: "Q", title: "plain" }],
    })
    expect(same.json.unchanged).toBe(2)

    const absent = await api.importTickets({ project: key, tickets: [{ ref: "P", title: "prio" }] })
    expect(absent.json.unchanged).toBe(1)

    const changed = await api.importTickets({
      project: key,
      tickets: [{ ref: "P", title: "prio", priority: null, due_date: "2027-01-15" }],
    })
    expect(changed.json.updated).toBe(1)
    expect((await api.getTicket(`${key}:P`)).json.ticket).toMatchObject({ priority: null, due_date: "2027-01-15" })

    const bad = await api.importTickets({ project: key, tickets: [{ ref: "R", title: "r", due_date: "2026-02-30" }] })
    expectError(bad.res, bad.json, 422, "validation_failed")
  })

  it("new tickets default kind to task and status to backlog", async () => {
    const key = await newProject()
    await api.importTickets({ project: key, tickets: [{ ref: "D", title: "defaults" }] })
    expect((await api.getTicket(`${key}:D`)).json.ticket).toMatchObject({ kind: "task", status: "backlog" })
  })

  it("links a parent by ref within the payload, in any order", async () => {
    const key = await newProject()
    const { status } = await api.importTickets({
      project: key,
      tickets: [
        { ref: "KID", title: "kid", parent: "PAR" },
        { ref: "PAR", title: "parent", kind: "milestone" },
      ],
    })
    expect(status).toBe(200)
    const kid = (await api.getTicket(`${key}:KID`)).json.ticket
    const par = (await api.getTicket(`${key}:PAR`)).json.ticket
    expect(kid.parent_id).toBe(par.id)
  })

  it("links a parent to a ref that already exists in the project", async () => {
    const key = await newProject()
    await api.importTickets({ project: key, tickets: [{ ref: "OLD", title: "old", kind: "milestone" }] })
    const { status, json } = await api.importTickets({
      project: key,
      tickets: [{ ref: "NEW", title: "new", parent: "OLD" }],
    })
    expect(status).toBe(200)
    expect(json.created).toBe(1)
    const kid = (await api.getTicket(`${key}:NEW`)).json
    expect(kid.ticket.parent).toBe(`${key}-1`)
    expect(kid.parent?.ref).toBe("OLD")
  })

  it("an unknown parent ref gives 422 and writes nothing (all or none)", async () => {
    const key = await newProject()
    const before = await state(key)
    const { res, json } = await api.importTickets({
      project: key,
      tickets: [
        { ref: "OK1", title: "fine" },
        { ref: "BAD", title: "orphan", parent: "NOPE" },
      ],
    })
    expectError(res, json, 422, "validation_failed")
    const dry = await api.importTickets(
      { project: key, tickets: [{ ref: "BAD", title: "orphan", parent: "NOPE" }] },
      true
    )
    expectError(dry.res, dry.json, 422, "validation_failed")
    const after = await state(key)
    expect(after.rows).toHaveLength(0)
    expect(after.seq).toBe(before.seq)
  })

  it("422 for duplicate refs, a self parent and bad items", async () => {
    const key = await newProject()
    const dup = await api.importTickets({
      project: key,
      tickets: [{ ref: "X", title: "a" }, { ref: "X", title: "b" }],
    })
    expectError(dup.res, dup.json, 422, "validation_failed")
    const self = await api.importTickets({ project: key, tickets: [{ ref: "X", title: "a", parent: "X" }] })
    expectError(self.res, self.json, 422, "validation_failed")
    for (const body of [
      { project: key, tickets: [] },
      { project: key },
      { tickets: [{ ref: "X", title: "a" }] },
      { project: key, tickets: [{ title: "no ref" }] },
      { project: key, tickets: [{ ref: "X" }] },
      { project: key, tickets: [{ ref: "X", title: "a", pr_url: "javascript:alert(1)" }] },
    ]) {
      const r = await api.importTickets(body)
      expectError(r.res, r.json, 422, "validation_failed")
    }
    expect((await state(key)).rows).toHaveLength(0)
  })

  it("404 for an unknown project, 400 for a body that is not JSON", async () => {
    const unknown = await api.importTickets({ project: "ZZ", tickets: [{ ref: "X", title: "a" }] })
    expectError(unknown.res, unknown.json, 404, "not_found")
    const res = await importPOST(request("POST", "/api/v1/tickets/import", user.key, "{bad"))
    expectError(res, await readJson(res), 400, "bad_request")
  })

  it("imports a CitedBy-shaped plan", async () => {
    const key = await newProject()
    const payload = {
      project: key,
      tickets: [
        { ref: "M0", kind: "milestone", title: "Foundation and contracts", milestone: "M0", body: "Goal: ..." },
        { ref: "M1a", kind: "milestone", title: "Ingest", milestone: "M1a" },
        { ref: "M1b", kind: "milestone", title: "Query", milestone: "M1b" },
        { ref: "M10", kind: "milestone", title: "Launch", milestone: "M10" },
        { ref: "M0-1", kind: "brief", title: "workspace, tsconfig, oxlint, CI", milestone: "M0", parent: "M0", sort_order: 1, brief_path: "briefs/M0-1.md" },
        { ref: "M0-2", kind: "brief", title: "db roles and RLS", milestone: "M0", parent: "M0", sort_order: 2, brief_path: "briefs/M0-2.md" },
        { ref: "M1a-1", kind: "brief", title: "crawler", milestone: "M1a", parent: "M1a", sort_order: 1 },
      ],
    }
    const first = await api.importTickets(payload)
    expect(first.status).toBe(200)
    expect(first.json).toMatchObject({ created: 7, updated: 0, unchanged: 0 })

    const list = await api.listTickets(`project=${key}`)
    expect(list.json.tickets.map((t) => t.ref)).toEqual([
      "M0", "M0-1", "M0-2", "M1a", "M1a-1", "M1b", "M10",
    ])
    const m0 = list.json.tickets.find((t) => t.ref === "M0")
    expect(m0?.progress).toEqual({ done: 0, total: 2 })

    await api.patchTicket(`${key}:M0-1`, { status: "done" })
    const m0After = (await api.getTicket(`${key}:M0`)).json
    expect(m0After.ticket.progress).toEqual({ done: 1, total: 2 })
    expect(m0After.children.map((c) => c.ref)).toEqual(["M0-1", "M0-2"])

    const second = await api.importTickets(payload)
    expect(second.json).toMatchObject({ created: 0, updated: 0, unchanged: 7 })
    expect((await api.getTicket(`${key}:M0-1`)).json.ticket.status).toBe("done")
  })

  it("X-Mintask-Model is set on created and updated tickets, not on unchanged ones", async () => {
    const key = await newProject()
    const first = client(user.key, { "x-mintask-model": "claude-opus-5-5" })
    const created = await first.importTickets({
      project: key,
      tickets: [
        { ref: "A", title: "Alpha" },
        { ref: "B", title: "Beta" },
      ],
    })
    expect(created.json).toMatchObject({ created: 2 })
    expect((await state(key)).rows.map((row) => row.model)).toEqual([
      "claude-opus-5-5",
      "claude-opus-5-5",
    ])

    const second = client(user.key, { "x-mintask-model": "gpt-5.1" })
    const updated = await second.importTickets({
      project: key,
      tickets: [
        { ref: "A", title: "Alpha 2" },
        { ref: "B", title: "Beta" },
      ],
    })
    expect(updated.json).toMatchObject({ updated: 1, unchanged: 1 })
    const byRef = new Map((await state(key)).rows.map((row) => [row.ref, row.model]))
    expect(byRef.get("A")).toBe("gpt-5.1")
    expect(byRef.get("B")).toBe("claude-opus-5-5")

    // Without the header, created tickets get no model and updates keep theirs.
    await api.importTickets({
      project: key,
      tickets: [
        { ref: "A", title: "Alpha 3" },
        { ref: "C", title: "Gamma" },
      ],
    })
    const after = new Map((await state(key)).rows.map((row) => [row.ref, row.model]))
    expect(after.get("A")).toBe("gpt-5.1")
    expect(after.get("C")).toBeNull()

    // models collects every model in first-seen order; writes without one keep it.
    const models = new Map((await state(key)).rows.map((row) => [row.ref, row.models]))
    expect(models.get("A")).toEqual(["claude-opus-5-5", "gpt-5.1"])
    expect(models.get("B")).toEqual(["claude-opus-5-5"])
    expect(models.get("C")).toEqual([])

    // A repeated model is not added twice.
    await second.importTickets({ project: key, tickets: [{ ref: "A", title: "Alpha 4" }] })
    const repeated = (await state(key)).rows.find((row) => row.ref === "A")
    expect(repeated?.models).toEqual(["claude-opus-5-5", "gpt-5.1"])
  })

  describe("blocked_by", () => {
    const blockedBy = async (key: string, ref: string) =>
      (await api.getTicket(`${key}:${ref}`)).json.ticket.blocked_by

    it("links blockers by ref, from the payload in any order and from the project", async () => {
      const key = await newProject()
      await api.importTickets({ project: key, tickets: [{ ref: "OLD", title: "old" }] })
      const { status, json } = await api.importTickets({
        project: key,
        tickets: [
          { ref: "A", title: "a", blocked_by: ["B", "OLD", "B"] },
          { ref: "B", title: "b" },
        ],
      })
      expect(status).toBe(200)
      expect(json).toMatchObject({ created: 2, updated: 0, unchanged: 0 })
      expect(json.results.map((r) => r.key)).toEqual([`${key}-2`, `${key}-3`])
      expect((await blockedBy(key, "A")).sort()).toEqual([`${key}-1`, `${key}-3`])
      expect(await blockedBy(key, "B")).toEqual([])
    })

    it("same list in any order is unchanged, a new list is updated, left out keeps, [] clears", async () => {
      const key = await newProject()
      const base = [
        { ref: "X", title: "x" },
        { ref: "Y", title: "y" },
      ]
      await api.importTickets({
        project: key,
        tickets: [...base, { ref: "A", title: "a", blocked_by: ["X", "Y"] }],
      })

      const same = await api.importTickets({
        project: key,
        tickets: [{ ref: "A", title: "a", blocked_by: ["Y", "X"] }],
      })
      expect(same.json).toMatchObject({ created: 0, updated: 0, unchanged: 1 })

      const kept = await api.importTickets({ project: key, tickets: [{ ref: "A", title: "a" }] })
      expect(kept.json).toMatchObject({ updated: 0, unchanged: 1 })
      expect((await blockedBy(key, "A")).sort()).toEqual([`${key}-1`, `${key}-2`])

      const changed = await api.importTickets({
        project: key,
        tickets: [{ ref: "A", title: "a", blocked_by: ["X"] }],
      })
      expect(changed.json).toMatchObject({ updated: 1, unchanged: 0 })
      expect(await blockedBy(key, "A")).toEqual([`${key}-1`])

      const cleared = await api.importTickets({
        project: key,
        tickets: [{ ref: "A", title: "a", blocked_by: [] }],
      })
      expect(cleared.json).toMatchObject({ updated: 1 })
      const a = (await api.getTicket(`${key}:A`)).json.ticket
      expect(a.blocked_by).toEqual([])
      expect(a.blocked).toBe(false)
    })

    it("a dry run reports a changed list as updated and writes nothing", async () => {
      const key = await newProject()
      await api.importTickets({
        project: key,
        tickets: [
          { ref: "X", title: "x" },
          { ref: "A", title: "a", blocked_by: ["X"] },
        ],
      })
      const before = await state(key)
      const dry = await api.importTickets(
        {
          project: key,
          tickets: [
            { ref: "A", title: "a", blocked_by: ["X", "NEW"] },
            { ref: "NEW", title: "new" },
          ],
        },
        true
      )
      expect(dry.json).toMatchObject({ dry_run: true, created: 1, updated: 1, unchanged: 0 })
      const after = await state(key)
      expect(after.rows).toHaveLength(before.rows.length)
      expect(after.seq).toBe(before.seq)
      expect(await blockedBy(key, "A")).toEqual([`${key}-1`])
    })

    it("422 for an unknown or self blocker, and nothing is written", async () => {
      const key = await newProject()
      const unknown = await api.importTickets({
        project: key,
        tickets: [
          { ref: "OK", title: "fine" },
          { ref: "A", title: "a", blocked_by: ["NOPE"] },
        ],
      })
      expectError(unknown.res, unknown.json, 422, "validation_failed")
      expect(unknown.json.error.message).toBe(
        `tickets[1].blocked_by: NOPE is not in the payload or in ${key}`
      )
      const self = await api.importTickets({
        project: key,
        tickets: [{ ref: "A", title: "a", blocked_by: ["A"] }],
      })
      expectError(self.res, self.json, 422, "validation_failed")
      expect(self.json.error.message).toMatch(/blocked_by: A ticket cannot block itself/)
      const tooMany = await api.importTickets({
        project: key,
        tickets: [{ ref: "A", title: "a", blocked_by: Array.from({ length: 51 }, (_, i) => `R${i}`) }],
      })
      expectError(tooMany.res, tooMany.json, 422, "validation_failed")
      expect((await state(key)).rows).toHaveLength(0)
    })

    it("refuses a loop within the payload or through existing links, naming it", async () => {
      const key = await newProject()
      const inPayload = await api.importTickets({
        project: key,
        tickets: [
          { ref: "C", title: "c", blocked_by: ["D"] },
          { ref: "D", title: "d", blocked_by: ["C"] },
        ],
      })
      expectError(inPayload.res, inPayload.json, 422, "validation_failed")
      expect(inPayload.json.error.message).toBe("tickets[0].blocked_by: would create a loop: C → D → C")
      expect((await state(key)).rows).toHaveLength(0)

      await api.importTickets({
        project: key,
        tickets: [
          { ref: "A", title: "a", blocked_by: ["B"] },
          { ref: "B", title: "b" },
        ],
      })
      const before = await state(key)
      const merged = await api.importTickets({
        project: key,
        tickets: [{ ref: "B", title: "b", blocked_by: ["A"] }],
      })
      expectError(merged.res, merged.json, 422, "validation_failed")
      expect(merged.json.error.message).toBe("tickets[0].blocked_by: would create a loop: B → A → B")
      expect(await blockedBy(key, "B")).toEqual([])

      expect((await state(key)).seq).toBe(before.seq)

      // A ticket without a ref on the loop is named by its key: A waits on
      // the plain ticket, which waits on B.
      const plain = (await api.createTicket({ project: key, title: "plain", blocked_by: [`${key}:B`] })).json.ticket
      expect((await api.patchTicket(`${key}:A`, { blocked_by: [plain.key] })).status).toBe(200)
      const viaKey = await api.importTickets({
        project: key,
        tickets: [{ ref: "B", title: "b", blocked_by: ["A"] }],
      })
      expectError(viaKey.res, viaKey.json, 422, "validation_failed")
      expect(viaKey.json.error.message).toBe(
        `tickets[0].blocked_by: would create a loop: B → A → ${plain.key} → B`
      )

      // Replacing A's list in the same payload breaks the loop.
      const fixed = await api.importTickets({
        project: key,
        tickets: [
          { ref: "B", title: "b", blocked_by: ["A"] },
          { ref: "A", title: "a", blocked_by: [] },
        ],
      })
      expect(fixed.json).toMatchObject({ updated: 2 })
      expect(await blockedBy(key, "B")).toEqual([`${key}-1`])
    })
  })

  it("keeps a ticket's milestone label and milestone parent in sync", async () => {
    const key = await newProject()
    const payload = {
      project: key,
      tickets: [
        { ref: "M0", kind: "milestone", title: "Foundation" },
        { ref: "BR", kind: "brief", title: "brief", parent: "M0" },
        { ref: "BY-LABEL", title: "by label", milestone: "M0" },
        { ref: "UNDER-BRIEF", title: "under brief", milestone: "M0", parent: "BR" },
      ],
    }
    const first = await api.importTickets(payload)
    expect(first.json).toMatchObject({ created: 4 })
    const { rows } = await state(key)
    const byRef = new Map(rows.map((row) => [row.ref, row]))
    const m0 = byRef.get("M0")!.id
    expect(byRef.get("BR")).toMatchObject({ parentId: m0, milestone: "M0" })
    expect(byRef.get("BY-LABEL")).toMatchObject({ parentId: m0, milestone: "M0" })
    expect(byRef.get("UNDER-BRIEF")).toMatchObject({
      parentId: byRef.get("BR")!.id,
      milestone: "M0",
    })

    const again = await api.importTickets(payload)
    expect(again.json).toMatchObject({ created: 0, updated: 0, unchanged: 4 })

    const conflicting = await api.importTickets({
      project: key,
      tickets: [{ ref: "X", title: "x", parent: "M0", milestone: "M1" }],
    })
    expectError(conflicting.res, conflicting.json, 422, "validation_failed")
    expect(conflicting.json.error.message).toMatch(/^tickets\[0\]\.milestone/)
  })

  it("taking a ticket out of its brief keeps it in the milestone its label names", async () => {
    const key = await newProject()
    await api.importTickets({
      project: key,
      tickets: [
        { ref: "M0", kind: "milestone", title: "m" },
        { ref: "BR", kind: "brief", title: "brief", parent: "M0" },
        { ref: "T", title: "t", parent: "BR", milestone: "M0" },
        { ref: "FREE", title: "free", parent: "BR", milestone: "later" },
      ],
    })
    const r = await api.importTickets({
      project: key,
      tickets: [
        { ref: "T", title: "t", parent: null },
        { ref: "FREE", title: "free", parent: null },
      ],
    })
    expect(r.json).toMatchObject({ updated: 2 })
    const byRef = new Map((await state(key)).rows.map((row) => [row.ref, row]))
    expect(byRef.get("T")).toMatchObject({ parentId: byRef.get("M0")!.id, milestone: "M0" })
    expect(byRef.get("FREE")).toMatchObject({ parentId: null, milestone: "later" })
  })

  it("a null parent with a label naming a milestone moves a brief's child there, and is a 422 otherwise", async () => {
    const key = await newProject()
    await api.importTickets({
      project: key,
      tickets: [
        { ref: "M0", kind: "milestone", title: "m0" },
        { ref: "M1", kind: "milestone", title: "m1" },
        { ref: "BR", kind: "brief", title: "brief", parent: "M0" },
        { ref: "T", title: "t", parent: "BR", milestone: "M0" },
        { ref: "IN-M0", title: "in m0", parent: "M0" },
        { ref: "LOOSE", title: "loose" },
      ],
    })
    const r = await api.importTickets({
      project: key,
      tickets: [{ ref: "T", title: "t", parent: null, milestone: "M1" }],
    })
    expect(r.json).toMatchObject({ updated: 1 })
    const byRef = new Map((await state(key)).rows.map((row) => [row.ref, row]))
    expect(byRef.get("T")).toMatchObject({ parentId: byRef.get("M1")!.id, milestone: "M1" })

    for (const ref of ["IN-M0", "LOOSE", "NEW"]) {
      const bad = await api.importTickets({
        project: key,
        tickets: [{ ref, title: ref, parent: null, milestone: "M1" }],
      })
      expectError(bad.res, bad.json, 422, "validation_failed")
      expect(bad.json.error.message).toMatch(/^tickets\[0\]\.parent/)
    }
  })

  it("a milestone turned into a task clears its label from every ticket carrying it", async () => {
    // An import matches tickets by ref, so it can change a milestone's kind
    // but never its name.
    const key = await newProject()
    await api.importTickets({
      project: key,
      tickets: [
        { ref: "M0", kind: "milestone", title: "m0" },
        { ref: "M1", kind: "milestone", title: "m1" },
        { ref: "BR", kind: "brief", title: "brief", parent: "M0" },
        { ref: "T", title: "t", parent: "BR", milestone: "M0" },
        { ref: "OTHER", title: "other", parent: "BR", milestone: "M1" },
      ],
    })
    const r = await api.importTickets({
      project: key,
      tickets: [{ ref: "M0", kind: "task", title: "m0" }],
    })
    expect(r.json).toMatchObject({ updated: 1 })
    const byRef = new Map((await state(key)).rows.map((row) => [row.ref, row]))
    const brief = byRef.get("BR")!
    expect(brief).toMatchObject({ parentId: byRef.get("M0")!.id, milestone: null })
    expect(byRef.get("T")).toMatchObject({ parentId: brief.id, milestone: null })
    expect(byRef.get("OTHER")).toMatchObject({ parentId: brief.id, milestone: "M1" })
  })

  it("refuses a milestone whose name another milestone has, and writes nothing", async () => {
    const key = await newProject()
    for (const milestone of ["Plain", "Other"]) {
      const r = await api.createTicket({ project: key, title: milestone, kind: "milestone", milestone })
      expect(r.status).toBe(201)
    }
    const task = await api.importTickets({ project: key, tickets: [{ ref: "Other", title: "a task" }] })
    expect(task.json).toMatchObject({ created: 1 })
    const before = await state(key)

    for (const tickets of [
      // A new milestone named like an existing one.
      [{ ref: "Plain", kind: "milestone", title: "p" }],
      // An existing ticket turned into a milestone.
      [{ ref: "Other", kind: "milestone", title: "a task" }],
    ]) {
      const r = await api.importTickets({ project: key, tickets })
      expectError(r.res, r.json, 422, "validation_failed")
      expect(r.json.error.message).toMatch(/^tickets\[0\]\..*"(Plain|Other)"/)
    }
    // Two milestones in one import with the same name.
    const twice = await api.importTickets({
      project: key,
      tickets: [
        { ref: "N", kind: "milestone", title: "n" },
        { ref: "N", kind: "milestone", title: "n again" },
      ],
    })
    expectError(twice.res, twice.json, 422, "validation_failed")
    // The rows come back in no set order.
    const sorted = ({ seq, rows }: typeof before) => ({
      seq,
      rows: [...rows].sort((a, b) => a.number - b.number),
    })
    expect(sorted(await state(key))).toEqual(sorted(before))
  })
})
