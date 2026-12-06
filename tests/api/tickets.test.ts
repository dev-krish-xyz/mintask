import { randomUUID } from "node:crypto"

import { afterAll, beforeAll, describe, expect, it as baseIt } from "vitest"

import { POST as notesPOST } from "@/app/api/v1/tickets/[id]/notes/route"
import { PATCH as ticketPATCH } from "@/app/api/v1/tickets/[id]/route"
import { POST as ticketsPOST } from "@/app/api/v1/tickets/route"
import { moveTicket } from "@/lib/tickets/server/tickets"

import { client, type Client } from "./client"
import {
  cleanupUsers,
  createTestUser,
  ctx,
  dbNotes,
  dbProject,
  dbTicketById,
  dbTickets,
  expectError,
  readJson,
  request,
  type ApiBody,
  type TestUser,
} from "./helpers"

/*
 * Each group below has its own user and projects. Tests inside a group share
 * state, so they stay sequential (`it`). The groups run concurrently with each
 * other, because every round trip to the database is slow and they never touch
 * the same rows.
 */
const it = baseIt.sequential

async function setupGroup(keys: string[]) {
  const user = await createTestUser("claude-agent")
  const api = client(user.key)
  const created = await Promise.all(
    keys.map((key) => api.createProject({ key, name: `Project ${key}` }))
  )
  for (const r of created) expect(r.status).toBe(201)
  return { user, api }
}

describe.concurrent("tickets API", () => {
  afterAll(cleanupUsers)

  describe("create", () => {
    let user: TestUser
    let api: Client
    beforeAll(async () => {
      ;({ user, api } = await setupGroup(["TK", "OT", "PR", "NT"]))
    })
    it("creates with defaults and the documented shape", async () => {
      const { status, json } = await api.createTicket({ project: "tk", title: "First" })
      expect(status).toBe(201)
      expect(json.ticket).toMatchObject({
        key: "TK-1",
        project: "TK",
        number: 1,
        ref: null,
        kind: "task",
        status: "backlog",
        title: "First",
        body: null,
        milestone: null,
        parent_id: null,
        parent: null,
        brief_path: null,
        pr_url: null,
        models: [],
        done_at: null,
        progress: null,
        priority: null,
        due_date: null,
        child_count: 0,
        note_count: 0,
      })
      expect(Object.keys(json.ticket).sort()).toEqual(
        [
          "id", "key", "project", "number", "ref", "kind", "title", "body", "status",
          "priority", "due_date",
          "milestone", "parent_id", "parent", "blocked_by", "blocked",
          "brief_path", "pr_url", "model", "models",
          "sort_order",
          "created_at", "updated_at", "done_at", "progress", "child_count", "note_count",
        ].sort()
      )
      expect(new Date(json.ticket.created_at).toISOString()).toBe(json.ticket.created_at)
    })

    it("takes every optional field and normalises the status", async () => {
      const { status, json } = await api.createTicket({
        project: "TK",
        title: "Full",
        kind: "brief",
        status: "In-Progress",
        ref: "M0-2",
        milestone: "M0",
        brief_path: "briefs/M0-2.md",
        pr_url: "https://github.com/acme/x/pull/4",
        body: "# Heading\n\nSome **markdown**.",
        priority: "Medium",
        due_date: "2026-12-31",
      })
      expect(status).toBe(201)
      expect(json.ticket).toMatchObject({
        kind: "brief",
        status: "in_progress",
        priority: "medium",
        due_date: "2026-12-31",
        ref: "M0-2",
        milestone: "M0",
        brief_path: "briefs/M0-2.md",
        pr_url: "https://github.com/acme/x/pull/4",
        body: "# Heading\n\nSome **markdown**.",
      })
    })

    it("puts a new ticket at the end of its status column", async () => {
      const a = await api.createTicket({ project: "PR", title: "a", status: "todo" })
      const b = await api.createTicket({ project: "PR", title: "b", status: "todo" })
      const c = await api.createTicket({ project: "PR", title: "c", status: "todo" })
      expect(b.json.ticket.sort_order).toBeGreaterThan(a.json.ticket.sort_order)
      expect(c.json.ticket.sort_order).toBeGreaterThan(b.json.ticket.sort_order)
    })

    it("resolves parent by address, by ref and by bare ref", async () => {
      await api.createTicket({ project: "PR", title: "Root", ref: "ROOT", kind: "milestone" })
      const byRef = await api.createTicket({ project: "PR", title: "c1", parent: "ROOT" })
      expect(byRef.status).toBe(201)
      expect(byRef.json.ticket.parent).toMatch(/^PR-\d+$/)
      const byAddr = await api.createTicket({ project: "PR", title: "c2", parent: "PR:ROOT" })
      expect(byAddr.json.ticket.parent_id).toBe(byRef.json.ticket.parent_id)
      const byNum = await api.createTicket({
        project: "PR",
        title: "c3",
        parent: byRef.json.ticket.parent,
      })
      expect(byNum.json.ticket.parent_id).toBe(byRef.json.ticket.parent_id)
    })

    it("422 when the parent is unknown", async () => {
      const { res, json } = await api.createTicket({ project: "TK", title: "x", parent: "NOPE" })
      expectError(res, json, 422, "validation_failed")
    })

    it("422 when the parent is in another project", async () => {
      const other = await api.createTicket({ project: "OT", title: "other", ref: "OREF" })
      const viaNumber = await api.createTicket({ project: "TK", title: "x", parent: other.json.ticket.key })
      expectError(viaNumber.res, viaNumber.json, 422, "validation_failed")
      const viaRef = await api.createTicket({ project: "TK", title: "x", parent: "OT:OREF" })
      expectError(viaRef.res, viaRef.json, 422, "validation_failed")
    })

    it("404 for an unknown project", async () => {
      const { res, json } = await api.createTicket({ project: "ZZ", title: "x" })
      expectError(res, json, 404, "not_found")
    })

    it("409 for a duplicate ref in the same project, allowed across projects", async () => {
      await api.createTicket({ project: "TK", title: "one", ref: "DUP" })
      const dup = await api.createTicket({ project: "TK", title: "two", ref: "DUP" })
      expectError(dup.res, dup.json, 409, "conflict")
      const other = await api.createTicket({ project: "OT", title: "two", ref: "DUP" })
      expect(other.status).toBe(201)
    })

    it("422 for validation failures", async () => {
      const bad: unknown[] = [
        { project: "TK" },
        { project: "TK", title: "  " },
        { title: "no project" },
        { project: "TK", title: "x", kind: "epic" },
        { project: "TK", title: "x", status: "nope" },
        { project: "TK", title: "x", ref: "has space" },
        { project: "TK", title: "x", pr_url: "javascript:alert(1)" },
        { project: "TK", title: "x", pr_url: "ftp://example.com/a" },
        { project: "TK", title: "x", priority: "urgent" },
        { project: "TK", title: "x", due_date: "2026-02-30" },
        { project: "TK", title: "x", due_date: "tomorrow" },
      ]
      for (const body of bad) {
        const { res, json } = await api.createTicket(body)
        expectError(res, json, 422, "validation_failed")
      }
    })

    it("400 when the body is not JSON", async () => {
      const res = await ticketsPOST(request("POST", "/api/v1/tickets", user.key, "nope{"))
      expectError(res, await readJson(res), 400, "bad_request")
    })

    it("a failed create never reuses numbers for later tickets", async () => {
      await api.createTicket({ project: "NT", title: "a", ref: "X" })
      await api.createTicket({ project: "NT", title: "dup", ref: "X" }) // 409, may leave a gap
      const next = await api.createTicket({ project: "NT", title: "b" })
      expect(next.json.ticket.number).toBeGreaterThanOrEqual(2)
    })

    it("numbers 20 concurrent creates exactly 1..20", async () => {
      await api.createProject({ key: "CC", name: "Concurrent" })
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) => api.createTicket({ project: "CC", title: `t${i}` }))
      )
      expect(results.map((r) => r.status)).toEqual(Array(20).fill(201))
      const numbers = results.map((r) => r.json.ticket.number).sort((a: number, b: number) => a - b)
      expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
      const project = await dbProject(user.userId, "CC")
      expect(await dbTickets(project!.id)).toHaveLength(20)
    })
  })

  describe("detail", () => {
    let api: Client
    beforeAll(async () => {
      ;({ api } = await setupGroup(["TK"]))
    })

    it("addresses by number and by ref, case-insensitively", async () => {
      const created = await api.createTicket({ project: "TK", title: "Addr", ref: "ADDR" })
      const key: string = created.json.ticket.key
      for (const id of [key, key.toLowerCase(), "TK:ADDR", "tk:ADDR"]) {
        const { status, json } = await api.getTicket(id)
        expect(status).toBe(200)
        expect(json.ticket.id).toBe(created.json.ticket.id)
        expect(json.parent).toBeNull()
        expect(json.children).toEqual([])
        expect(json.notes).toEqual([])
      }
    })

    it("returns parent, children in list order and notes oldest first", async () => {
      const parent = await api.createTicket({ project: "TK", title: "P", ref: "DP", milestone: "M1" })
      const c2 = await api.createTicket({ project: "TK", title: "c2", parent: "DP", milestone: "M1" })
      const c1 = await api.createTicket({ project: "TK", title: "c1", parent: "DP", milestone: "M1" })
      await api.patchTicket(c1.json.ticket.key, { sort_order: 0 })
      await api.patchTicket(c2.json.ticket.key, { sort_order: 5 })
      await api.addNote(c1.json.ticket.key, { text: "first" })
      await api.addNote(c1.json.ticket.key, { text: "second" })
      await api.addNote(c1.json.ticket.key, { text: "third" })

      const asChild = await api.getTicket(c1.json.ticket.key)
      expect(asChild.json.parent?.key).toBe(parent.json.ticket.key)
      expect(asChild.json.ticket.parent).toBe(parent.json.ticket.key)
      expect(asChild.json.notes.map((n) => n.text)).toEqual(["first", "second", "third"])
      expect(Object.keys(asChild.json.notes[0]).sort()).toEqual(["author", "created_at", "id", "model", "text"])

      const asParent = await api.getTicket(parent.json.ticket.key)
      expect(asParent.json.children.map((c) => c.title)).toEqual(["c1", "c2"])
    })

    it("404 for a missing number or ref, 400 for an unparseable id", async () => {
      const missing = await api.getTicket("TK-99999")
      expectError(missing.res, missing.json, 404, "not_found")
      const missingRef = await api.getTicket("TK:NOREF")
      expectError(missingRef.res, missingRef.json, 404, "not_found")
      const noProject = await api.getTicket("ZZ-1")
      expectError(noProject.res, noProject.json, 404, "not_found")
      const bad = await api.getTicket("nonsense")
      expectError(bad.res, bad.json, 400, "bad_request")
      const zero = await api.getTicket("TK-0")
      expectError(zero.res, zero.json, 400, "bad_request")
    })
  })

  describe("list", () => {
    let api: Client
    beforeAll(async () => {
      ;({ api } = await setupGroup(["LS"]))
    })

    let seeded = false
    async function seed() {
      if (seeded) return
      seeded = true
      const rows = [
        { title: "Second milestone brief", kind: "brief", status: "todo", milestone: "M2", ref: "L-A" },
        { title: "Tenth milestone", kind: "milestone", status: "backlog", milestone: "M10", ref: "L-B" },
        { title: "RLS policy work", kind: "task", status: "in_progress", milestone: "M1a", ref: "L-C" },
        { title: "Later split", kind: "task", status: "in_progress", milestone: "M1b", ref: "L-D" },
        { title: "No milestone bug", kind: "bug", status: "done", ref: "L-E", body: "mentions Needle here" },
        { title: "Zero", kind: "brief", status: "in_review", milestone: "M0", ref: "L-F" },
      ]
      for (const row of rows) {
        const r = await api.createTicket({ project: "LS", ...row })
        expect(r.status).toBe(201)
      }
    }
    const titles = (json: ApiBody) => json.tickets.map((t) => t.title)

    it("orders by natural milestone, with no milestone last", async () => {
      await seed()
      const { status, json } = await api.listTickets("project=LS")
      expect(status).toBe(200)
      expect(json.tickets.map((t) => t.milestone)).toEqual(["M0", "M1a", "M1b", "M2", "M10", null])
    })

    it("orders by sort_order then number within a milestone", async () => {
      await api.createProject({ key: "SO", name: "Sort" })
      const a = await api.createTicket({ project: "SO", title: "a", milestone: "M1" })
      const b = await api.createTicket({ project: "SO", title: "b", milestone: "M1" })
      const c = await api.createTicket({ project: "SO", title: "c", milestone: "M1" })
      await api.patchTicket(a.json.ticket.key, { sort_order: 7 })
      await api.patchTicket(b.json.ticket.key, { sort_order: 3 })
      await api.patchTicket(c.json.ticket.key, { sort_order: 3 })
      const { json } = await api.listTickets("project=SO")
      expect(titles(json)).toEqual(["b", "c", "a"])
    })

    it("filters by status csv, including dashed spellings", async () => {
      await seed()
      const one = await api.listTickets("project=LS&status=in-progress")
      expect(titles(one.json).sort()).toEqual(["Later split", "RLS policy work"])
      const two = await api.listTickets("project=LS&status=todo,in-progress")
      expect(two.json.tickets).toHaveLength(3)
      const spaced = await api.listTickets("project=LS&status=In%20Review")
      expect(titles(spaced.json)).toEqual(["Zero"])
    })

    it("filters by kind, milestone, project and q", async () => {
      await seed()
      const kind = await api.listTickets("project=LS&kind=brief,bug")
      expect(titles(kind.json).sort()).toEqual(["No milestone bug", "Second milestone brief", "Zero"])
      const milestone = await api.listTickets("project=LS&milestone=M10")
      expect(titles(milestone.json)).toEqual(["Tenth milestone"])
      const byTitle = await api.listTickets("project=LS&q=RLS")
      expect(titles(byTitle.json)).toEqual(["RLS policy work"])
      const byBody = await api.listTickets("project=LS&q=needle")
      expect(titles(byBody.json)).toEqual(["No milestone bug"])
      const byRef = await api.listTickets("project=LS&q=l-f")
      expect(titles(byRef.json)).toEqual(["Zero"])
      const lowerProject = await api.listTickets("project=ls")
      expect(lowerProject.json.tickets).toHaveLength(6)
      const none = await api.listTickets("project=LS&q=zzzznothing")
      expect(none.json.tickets).toEqual([])
    })

    it("without a project spans all of the user's projects", async () => {
      await seed()
      const { json } = await api.listTickets()
      const projects = new Set(json.tickets.map((t) => t.project))
      expect(projects.has("LS")).toBe(true)
      expect(projects.size).toBeGreaterThan(1)
    })

    it("422 for bad filters, 404 for an unknown project", async () => {
      const status = await api.listTickets("status=bogus")
      expectError(status.res, status.json, 422, "validation_failed")
      const kind = await api.listTickets("kind=epic")
      expectError(kind.res, kind.json, 422, "validation_failed")
      const project = await api.listTickets("project=ZZ")
      expect([404, 200]).toContain(project.status)
      if (project.status === 404) expectError(project.res, project.json, 404, "not_found")
      else expect(project.json.tickets).toEqual([])
    })
  })

  describe("update", () => {
    let user: TestUser
    let api: Client
    beforeAll(async () => {
      ;({ user, api } = await setupGroup(["TK", "OT"]))
    })

    it("changes fields, bumps updated_at, leaves absent fields alone", async () => {
      const created = await api.createTicket({
        project: "TK", title: "Before", body: "keep me", milestone: "M3",
      })
      const key = created.json.ticket.key
      const { status, json } = await api.patchTicket(key, { title: "After" })
      expect(status).toBe(200)
      expect(json.ticket).toMatchObject({ title: "After", body: "keep me", milestone: "M3" })
      expect(Date.parse(json.ticket.updated_at)).toBeGreaterThanOrEqual(
        Date.parse(created.json.ticket.updated_at)
      )
    })

    it("null and empty string clear optional fields", async () => {
      const created = await api.createTicket({
        project: "TK", title: "Clear", body: "b", milestone: "M3", pr_url: "https://example.com/1",
        brief_path: "x.md",
      })
      const { json } = await api.patchTicket(created.json.ticket.key, {
        body: null, milestone: "", pr_url: null, brief_path: "",
      })
      expect(json.ticket).toMatchObject({ body: null, milestone: null, pr_url: null, brief_path: null })
    })

    it("sets done_at when done and clears it when leaving done", async () => {
      const created = await api.createTicket({ project: "TK", title: "Finish me" })
      const key = created.json.ticket.key
      const done = await api.patchTicket(key, { status: "done" })
      expect(done.json.ticket.status).toBe("done")
      expect(typeof done.json.ticket.done_at).toBe("string")
      expect(Number.isNaN(Date.parse(done.json.ticket.done_at ?? ""))).toBe(false)
      const back = await api.patchTicket(key, { status: "in-review" })
      expect(back.json.ticket.status).toBe("in_review")
      expect(back.json.ticket.done_at).toBeNull()
    })

    it("sets and clears parent; rejects self and cross-project parents", async () => {
      const p = await api.createTicket({ project: "TK", title: "P" })
      const c = await api.createTicket({ project: "TK", title: "C" })
      const ck = c.json.ticket.key
      const set = await api.patchTicket(ck, { parent: p.json.ticket.key })
      expect(set.json.ticket.parent).toBe(p.json.ticket.key)
      const cleared = await api.patchTicket(ck, { parent: null })
      expect(cleared.json.ticket.parent).toBeNull()
      expect(cleared.json.ticket.parent_id).toBeNull()

      const self = await api.patchTicket(ck, { parent: ck })
      expectError(self.res, self.json, 422, "validation_failed")

      const other = await api.createTicket({ project: "OT", title: "elsewhere" })
      const cross = await api.patchTicket(ck, { parent: other.json.ticket.key })
      expectError(cross.res, cross.json, 422, "validation_failed")
      const unknown = await api.patchTicket(ck, { parent: "TK-99999" })
      expect([404, 422]).toContain(unknown.status)
    })

    it("a ref change is allowed, and conflicts give 409", async () => {
      const a = await api.createTicket({ project: "TK", title: "a", ref: "RA" })
      await api.createTicket({ project: "TK", title: "b", ref: "RB" })
      const ok = await api.patchTicket(a.json.ticket.key, { ref: "RA2" })
      expect(ok.json.ticket.ref).toBe("RA2")
      const clash = await api.patchTicket(a.json.ticket.key, { ref: "RB" })
      expectError(clash.res, clash.json, 409, "conflict")
    })

    it("422 for an empty patch or bad values, 404 for a missing ticket, 400 for bad json", async () => {
      const created = await api.createTicket({ project: "TK", title: "v" })
      const key = created.json.ticket.key
      for (const body of [{}, { title: " " }, { status: "nope" }, { kind: "epic" }, { sort_order: -1 }, { pr_url: "javascript:alert(1)" }]) {
        const r = await api.patchTicket(key, body)
        expectError(r.res, r.json, 422, "validation_failed")
      }
      const missing = await api.patchTicket("TK-99999", { title: "x" })
      expectError(missing.res, missing.json, 404, "not_found")
      const res = await ticketPATCH(request("PATCH", `/api/v1/tickets/${key}`, user.key, "{bad"), ctx(key))
      expectError(res, await readJson(res), 400, "bad_request")
    })
  })

  describe("milestone progress", () => {
    let api: Client
    beforeAll(async () => {
      ;({ api } = await setupGroup(["TK"]))
    })

    it("counts done children out of all children on milestone tickets only", async () => {
      const m = await api.createTicket({ project: "TK", title: "Milestone", kind: "milestone", ref: "PM" })
      const mk = m.json.ticket.key
      const kids = []
      for (let i = 0; i < 3; i++) {
        kids.push(await api.createTicket({ project: "TK", title: `kid${i}`, parent: "PM" }))
      }
      await api.patchTicket(kids[0].json.ticket.key, { status: "done" })
      await api.patchTicket(kids[1].json.ticket.key, { status: "done" })

      const detail = await api.getTicket(mk)
      expect(detail.json.ticket.progress).toEqual({ done: 2, total: 3 })
      const listed = await api.listTickets("project=TK&kind=milestone")
      const found = listed.json.tickets.find((t) => t.key === mk)
      expect(found?.progress).toEqual({ done: 2, total: 3 })
      const kid = await api.getTicket(kids[0].json.ticket.key)
      expect(kid.json.ticket.progress).toBeNull()

      const empty = await api.createTicket({ project: "TK", title: "Empty", kind: "milestone" })
      expect(empty.json.ticket.progress).toEqual({ done: 0, total: 0 })
    })
  })

  describe("milestone label and parent stay in sync", () => {
    let api: Client
    let m0: ApiBody["ticket"]
    let m1: ApiBody["ticket"]
    let brief: ApiBody["ticket"]
    beforeAll(async () => {
      ;({ api } = await setupGroup(["MS"]))
      m0 = (await api.createTicket({ project: "MS", title: "M0", kind: "milestone", ref: "M0" })).json.ticket
      m1 = (await api.createTicket({ project: "MS", title: "M1", kind: "milestone", ref: "M1" })).json.ticket
      brief = (
        await api.createTicket({ project: "MS", title: "Brief", kind: "brief", ref: "B1", parent: "M0" })
      ).json.ticket
    })

    const create = async (body: Record<string, unknown>) => {
      const r = await api.createTicket({ project: "MS", title: "t", ...body })
      expect(r.status).toBe(201)
      return r.json.ticket
    }
    const patch = async (key: string, body: Record<string, unknown>) => {
      const r = await api.patchTicket(key, body)
      expect(r.status).toBe(200)
      return r.json.ticket
    }

    it("a milestone parent sets the label", async () => {
      expect(brief).toMatchObject({ parent_id: m0.id, milestone: "M0" })
      const t = await create({ parent: "M0" })
      expect(t).toMatchObject({ parent_id: m0.id, milestone: "M0" })
    })

    it("a label naming a milestone puts the ticket in it and counts in progress", async () => {
      const before = (await api.getTicket(m1.key)).json.ticket.progress!.total
      const t = await create({ milestone: "M1" })
      expect(t).toMatchObject({ parent_id: m1.id, milestone: "M1" })
      const after = (await api.getTicket(m1.key)).json.ticket.progress!.total
      expect(after).toBe(before + 1)
    })

    it("a parent milestone and a different label in one write is a 422", async () => {
      const bad = await api.createTicket({ project: "MS", title: "t", parent: "M0", milestone: "M1" })
      expectError(bad.res, bad.json, 422, "validation_failed")
      expect(bad.json.error.message).toMatch(/milestone/)
      const t = await create({})
      const badPatch = await api.patchTicket(t.key, { parent: "M1", milestone: "M0" })
      expectError(badPatch.res, badPatch.json, 422, "validation_failed")
    })

    it("an empty label with a milestone parent takes the parent's label", async () => {
      expect(await create({ parent: "M0", milestone: null })).toMatchObject({
        parent_id: m0.id,
        milestone: "M0",
      })
      expect(await create({ parent: "M0", milestone: "" })).toMatchObject({
        parent_id: m0.id,
        milestone: "M0",
      })
      const t = await create({ parent: "M0" })
      expect(await patch(t.key, { parent: "M1", milestone: null })).toMatchObject({
        parent_id: m1.id,
        milestone: "M1",
      })
    })

    it("a label matching no milestone stays and leaves the ticket outside", async () => {
      const t = await create({ milestone: "later" })
      expect(t).toMatchObject({ parent_id: null, milestone: "later" })
    })

    it("changing the label moves the ticket to that milestone", async () => {
      const t = await create({ parent: "M0" })
      expect(await patch(t.key, { milestone: "M1" })).toMatchObject({ parent_id: m1.id, milestone: "M1" })
    })

    it("a label matching no milestone takes the ticket out of its milestone", async () => {
      const t = await create({ parent: "M0" })
      expect(await patch(t.key, { milestone: "later" })).toMatchObject({
        parent_id: null,
        milestone: "later",
      })
    })

    it("clearing the label clears a milestone parent", async () => {
      const t = await create({ parent: "M0" })
      expect(await patch(t.key, { milestone: null })).toMatchObject({ parent_id: null, milestone: null })
    })

    it("clearing a milestone parent clears its label", async () => {
      const t = await create({ milestone: "M0" })
      expect(await patch(t.key, { parent: null })).toMatchObject({ parent_id: null, milestone: null })
    })

    it("never replaces a non-milestone parent, and such a parent leaves the label alone", async () => {
      const t = await create({ parent: "B1", milestone: "M1" })
      expect(t).toMatchObject({ parent_id: brief.id, milestone: "M1" })
      expect(await patch(t.key, { milestone: "M0" })).toMatchObject({
        parent_id: brief.id,
        milestone: "M0",
      })
      const u = await create({ milestone: "later" })
      expect(await patch(u.key, { parent: "B1" })).toMatchObject({
        parent_id: brief.id,
        milestone: "later",
      })
    })

    it("clearing a brief parent while the label names a milestone puts the ticket in that milestone", async () => {
      const t = await create({ parent: "B1", milestone: "M0" })
      expect(t).toMatchObject({ parent_id: brief.id, milestone: "M0" })
      expect(await patch(t.key, { parent: null })).toMatchObject({ parent_id: m0.id, milestone: "M0" })
      const u = await create({ parent: "B1", milestone: "later" })
      expect(await patch(u.key, { parent: null })).toMatchObject({ parent_id: null, milestone: "later" })
    })

    it("clearing a brief parent with a label naming a milestone puts the ticket in that milestone", async () => {
      const t = await create({ parent: "B1", milestone: "later" })
      expect(await patch(t.key, { parent: null, milestone: "M1" })).toMatchObject({
        parent_id: m1.id,
        milestone: "M1",
      })
    })

    it("leaves milestone tickets alone", async () => {
      const m = await create({ kind: "milestone", ref: "M9" })
      expect(await patch(m.key, { milestone: "M0" })).toMatchObject({ parent_id: null, milestone: "M0" })
    })

    it("an explicit null parent with a label naming a milestone is a 422 without a brief parent", async () => {
      const bad = await api.createTicket({ project: "MS", title: "t", parent: null, milestone: "M0" })
      expectError(bad.res, bad.json, 422, "validation_failed")
      expect(bad.json.error.message).toMatch(/parent/)
      const loose = await create({ milestone: "later" })
      const badLoose = await api.patchTicket(loose.key, { parent: null, milestone: "M0" })
      expectError(badLoose.res, badLoose.json, 422, "validation_failed")
      const t = await create({ parent: "M0" })
      const badPatch = await api.patchTicket(t.key, { parent: null, milestone: "M1" })
      expectError(badPatch.res, badPatch.json, 422, "validation_failed")
      expect(await patch(t.key, { parent: null, milestone: "later" })).toMatchObject({
        parent_id: null,
        milestone: "later",
      })
    })

    /** A milestone `ref`, a brief under it, and a ticket under the brief. */
    const briefChain = async (ref: string) => {
      const m = await create({ kind: "milestone", ref })
      const b = await create({ kind: "brief", parent: ref })
      const underBrief = await create({ parent: b.key, milestone: ref })
      expect(underBrief).toMatchObject({ parent_id: b.id, milestone: ref })
      // Under the same brief, but labelled with another milestone.
      const other = await create({ parent: b.key, milestone: "M1" })
      expect(other).toMatchObject({ parent_id: b.id, milestone: "M1" })
      return { m, b, underBrief, other }
    }
    const get = async (key: string) => (await api.getTicket(key)).json.ticket

    it("renaming a milestone relabels its children and every ticket carrying its name", async () => {
      const m = await create({ kind: "milestone", ref: "R1" })
      const child = await create({ parent: "R1" })
      const inner = await create({ kind: "milestone", parent: "R1", milestone: "own" })
      await patch(m.key, { ref: "R2" })
      expect(await get(child.key)).toMatchObject({ parent_id: m.id, milestone: "R2" })
      expect(await get(inner.key)).toMatchObject({ milestone: "own" })

      const plain = await create({ kind: "milestone", milestone: "Plain" })
      const plainChild = await create({ milestone: "Plain" })
      expect(plainChild).toMatchObject({ parent_id: plain.id })
      await patch(plain.key, { milestone: "Plainer" })
      expect(await get(plainChild.key)).toMatchObject({
        parent_id: plain.id,
        milestone: "Plainer",
      })

      const chain = await briefChain("R3")
      await patch(chain.m.key, { ref: "R4" })
      expect(await get(chain.b.key)).toMatchObject({ parent_id: chain.m.id, milestone: "R4" })
      expect(await get(chain.underBrief.key)).toMatchObject({ parent_id: chain.b.id, milestone: "R4" })
      expect(await get(chain.other.key)).toMatchObject({ parent_id: chain.b.id, milestone: "M1" })
    })

    it("a milestone that stops being one clears its label from its children and every ticket carrying it", async () => {
      const m = await create({ kind: "milestone", ref: "K1" })
      const child = await create({ parent: "K1" })
      await patch(m.key, { kind: "brief" })
      expect(await get(child.key)).toMatchObject({ parent_id: m.id, milestone: null })

      const chain = await briefChain("K2")
      await patch(chain.m.key, { kind: "task" })
      expect(await get(chain.b.key)).toMatchObject({ parent_id: chain.m.id, milestone: null })
      expect(await get(chain.underBrief.key)).toMatchObject({ parent_id: chain.b.id, milestone: null })
      expect(await get(chain.other.key)).toMatchObject({ parent_id: chain.b.id, milestone: "M1" })
    })

    it("deleting a milestone clears its children and every ticket carrying its name", async () => {
      const m = await create({ kind: "milestone", ref: "D1" })
      const child = await create({ parent: "D1" })
      expect((await api.deleteTicket(m.key)).status).toBe(200)
      expect(await get(child.key)).toMatchObject({ parent_id: null, milestone: null })

      const chain = await briefChain("D2")
      expect((await api.deleteTicket(chain.m.key)).status).toBe(200)
      expect(await get(chain.b.key)).toMatchObject({ parent_id: null, milestone: null })
      expect(await get(chain.underBrief.key)).toMatchObject({ parent_id: chain.b.id, milestone: null })
      expect(await get(chain.other.key)).toMatchObject({ parent_id: chain.b.id, milestone: "M1" })
    })

    it("creating a milestone whose name another milestone has is a 422; unnamed ones never clash", async () => {
      const byRef = await api.createTicket({ project: "MS", title: "t", kind: "milestone", milestone: "M0" })
      expectError(byRef.res, byRef.json, 422, "validation_failed")
      expect(byRef.json.error.message).toMatch(/"M0"/)
      await create({ kind: "milestone", milestone: "Named" })
      const byLabel = await api.createTicket({ project: "MS", title: "t", kind: "milestone", milestone: "Named" })
      expectError(byLabel.res, byLabel.json, 422, "validation_failed")
      expect(byLabel.json.error.message).toMatch(/"Named"/)
      await create({ kind: "milestone" })
      await create({ kind: "milestone" })
    })

    it("renaming a milestone to another milestone's name is a 422; keeping its own name is fine", async () => {
      const alpha = await create({ kind: "milestone", milestone: "Alpha" })
      await create({ kind: "milestone", milestone: "Beta" })
      for (const body of [{ milestone: "M1" }, { milestone: "Beta" }, { ref: "Beta" }]) {
        const bad = await api.patchTicket(alpha.key, body)
        expectError(bad.res, bad.json, 422, "validation_failed")
        expect(bad.json.error.message).toMatch(/"(M1|Beta)"/)
      }
      expect(await patch(alpha.key, { milestone: "Alpha", title: "Alpha 2" })).toMatchObject({ milestone: "Alpha" })
      expect(await patch(m1.key, { ref: "M1", title: "M1 again" })).toMatchObject({ ref: "M1" })
      expect(await patch(alpha.key, { ref: "Alpha" })).toMatchObject({ ref: "Alpha", milestone: "Alpha" })
    })

    it("turning a ticket into a milestone whose name another milestone has is a 422", async () => {
      await create({ kind: "milestone", milestone: "Gamma" })
      const t = await create({ milestone: "Gamma" })
      const bad = await api.patchTicket(t.key, { kind: "milestone" })
      expectError(bad.res, bad.json, 422, "validation_failed")
      expect(bad.json.error.message).toMatch(/"Gamma"/)
      const u = await create({ ref: "M0-task" })
      expect(await patch(u.key, { kind: "milestone" })).toMatchObject({ kind: "milestone" })
    })

    it("two clashing renames at once: one wins, the other is a 422", async () => {
      const a = await create({ kind: "milestone", milestone: "Race A" })
      const b = await create({ kind: "milestone", milestone: "Race B" })
      const results = await Promise.all(
        [a, b].map((m) => api.patchTicket(m.key, { milestone: "Race" }))
      )
      expect(results.map((r) => r.status).sort()).toEqual([200, 422])
      const loser = results.find((r) => r.status === 422)!
      expectError(loser.res, loser.json, 422, "validation_failed")
      expect(loser.json.error.message).toMatch(/"Race"/)
    })

    it("an import that turns a milestone into a task clears its children's labels", async () => {
      const m = await create({ kind: "milestone", ref: "I1" })
      const child = await create({ parent: "I1" })
      const r = await api.importTickets({ project: "MS", tickets: [{ ref: "I1", title: "I1", kind: "task" }] })
      expect(r.status).toBe(200)
      expect((await api.getTicket(child.key)).json.ticket).toMatchObject({ parent_id: m.id, milestone: null })
    })
  })

  describe("priority, due date and counts", () => {
    let api: Client
    beforeAll(async () => {
      ;({ api } = await setupGroup(["PD"]))
    })

    it("patch sets, keeps and clears priority and due_date", async () => {
      const created = await api.createTicket({ project: "PD", title: "Dated", priority: "low" })
      const key = created.json.ticket.key
      expect(created.json.ticket).toMatchObject({ priority: "low", due_date: null })

      const set = await api.patchTicket(key, { priority: "HIGH", due_date: "2028-02-29" })
      expect(set.status).toBe(200)
      expect(set.json.ticket).toMatchObject({ priority: "high", due_date: "2028-02-29" })

      const kept = await api.patchTicket(key, { title: "Still dated" })
      expect(kept.json.ticket).toMatchObject({ priority: "high", due_date: "2028-02-29" })

      const cleared = await api.patchTicket(key, { priority: null, due_date: "" })
      expect(cleared.json.ticket).toMatchObject({ priority: null, due_date: null })

      for (const body of [{ priority: "urgent" }, { due_date: "2027-02-29" }, { due_date: "2026-13-01" }]) {
        const r = await api.patchTicket(key, body)
        expectError(r.res, r.json, 422, "validation_failed")
      }
      expect((await api.getTicket(key)).json.ticket).toMatchObject({ priority: null, due_date: null })
    })

    it("filters the list by priority csv, and rejects an unknown priority", async () => {
      await api.createTicket({ project: "PD", title: "p-high", priority: "high" })
      await api.createTicket({ project: "PD", title: "p-medium", priority: "medium" })
      await api.createTicket({ project: "PD", title: "p-none" })
      const high = await api.listTickets("project=PD&priority=high")
      expect(high.json.tickets.map((t) => t.title)).toEqual(["p-high"])
      const two = await api.listTickets("project=PD&priority=High,medium")
      expect(two.json.tickets.map((t) => t.title).sort()).toEqual(["p-high", "p-medium"])
      const bad = await api.listTickets("priority=urgent")
      expectError(bad.res, bad.json, 422, "validation_failed")
    })

    it("counts children on every kind and notes on every ticket, in list and detail", async () => {
      const parent = await api.createTicket({ project: "PD", title: "Parent task", ref: "CNT" })
      const pk = parent.json.ticket.key
      const kid = await api.createTicket({ project: "PD", title: "kid a", parent: "CNT" })
      await api.createTicket({ project: "PD", title: "kid b", parent: "CNT", status: "done" })
      await api.addNote(pk, { text: "one" })
      await api.addNote(pk, { text: "two" })
      await api.addNote(kid.json.ticket.key, { text: "kid note" })

      const detail = await api.getTicket(pk)
      expect(detail.json.ticket).toMatchObject({ child_count: 2, note_count: 2, progress: null })
      expect(detail.json.children.map((c) => c.note_count).sort()).toEqual([0, 1])

      const listed = await api.listTickets("project=PD")
      const byKey = new Map(listed.json.tickets.map((t) => [t.key, t]))
      expect(byKey.get(pk)).toMatchObject({ child_count: 2, note_count: 2 })
      expect(byKey.get(kid.json.ticket.key)).toMatchObject({ child_count: 0, note_count: 1 })

      const m = await api.createTicket({ project: "PD", title: "M", kind: "milestone", ref: "CNTM" })
      await api.createTicket({ project: "PD", title: "m kid", parent: "CNTM", status: "done" })
      const milestone = await api.getTicket(m.json.ticket.key)
      expect(milestone.json.ticket).toMatchObject({ child_count: 1, progress: { done: 1, total: 1 } })
    })
  })

  describe("notes", () => {
    let user: TestUser
    let api: Client
    beforeAll(async () => {
      ;({ user, api } = await setupGroup(["TK"]))
    })

    it("201 with the key name as author, stored in the database", async () => {
      const t = await api.createTicket({ project: "TK", title: "Noted" })
      const { status, json } = await api.addNote(t.json.ticket.key, { text: "Opened PR." })
      expect(status).toBe(201)
      expect(json.note).toMatchObject({ author: "claude-agent", text: "Opened PR." })
      expect(typeof json.note.id).toBe("string")
      expect(new Date(json.note.created_at).toISOString()).toBe(json.note.created_at)
      const rows = await dbNotes(t.json.ticket.id)
      expect(rows).toHaveLength(1)
      expect(rows[0].author).toBe("claude-agent")
    })

    it("addresses by ref and rejects bad input", async () => {
      const t = await api.createTicket({ project: "TK", title: "Noted2", ref: "NREF" })
      const ok = await api.addNote("TK:NREF", { text: "via ref" })
      expect(ok.status).toBe(201)
      for (const body of [{}, { text: "" }, { text: "   " }]) {
        const r = await api.addNote(t.json.ticket.key, body)
        expectError(r.res, r.json, 422, "validation_failed")
      }
      const missing = await api.addNote("TK-99999", { text: "x" })
      expectError(missing.res, missing.json, 404, "not_found")
      const bad = await api.addNote("nonsense", { text: "x" })
      expectError(bad.res, bad.json, 400, "bad_request")
      const res = await notesPOST(
        request("POST", `/api/v1/tickets/${t.json.ticket.key}/notes`, user.key, "{bad"),
        ctx(t.json.ticket.key)
      )
      expectError(res, await readJson(res), 400, "bad_request")
    })
  })

  describe("model (X-Mintask-Model)", () => {
    const MODEL = "claude-opus-5-5"
    let user: TestUser
    let api: Client
    let ai: Client
    beforeAll(async () => {
      ;({ user, api } = await setupGroup(["MD"]))
      ai = client(user.key, { "x-mintask-model": MODEL })
    })

    it("create with the header records the model; without it, null", async () => {
      const withModel = await ai.createTicket({ project: "MD", title: "By AI" })
      expect(withModel.status).toBe(201)
      expect(withModel.json.ticket.model).toBe(MODEL)
      expect((await dbTicketById(withModel.json.ticket.id))?.model).toBe(MODEL)
      const without = await api.createTicket({ project: "MD", title: "By hand" })
      expect(without.json.ticket.model).toBeNull()
    })

    it("patch with the header sets the model; without it, leaves it alone", async () => {
      const t = await api.createTicket({ project: "MD", title: "Patched" })
      const key = t.json.ticket.key
      const first = await ai.patchTicket(key, { status: "in_progress" })
      expect(first.status).toBe(200)
      expect(first.json.ticket.model).toBe(MODEL)
      const other = client(user.key, { "x-mintask-model": "gpt-5.1" })
      expect((await other.patchTicket(key, { title: "Again" })).json.ticket.model).toBe("gpt-5.1")
      const plain = await api.patchTicket(key, { title: "By hand" })
      expect(plain.json.ticket.model).toBe("gpt-5.1")
    })

    it("a note with the header stores it and updates the ticket, not updated_at", async () => {
      const t = await api.createTicket({ project: "MD", title: "Noted" })
      const key = t.json.ticket.key
      const note = await ai.addNote(key, { text: "Started." })
      expect(note.status).toBe(201)
      expect(note.json.note.model).toBe(MODEL)
      expect((await dbNotes(t.json.ticket.id))[0].model).toBe(MODEL)
      const row = await dbTicketById(t.json.ticket.id)
      expect(row?.model).toBe(MODEL)
      expect(row?.updatedAt.toISOString()).toBe(t.json.ticket.updated_at)

      const plain = await api.addNote(key, { text: "By hand." })
      expect(plain.json.note.model).toBeNull()
      expect((await dbTicketById(t.json.ticket.id))?.model).toBe(MODEL)
    })

    it("GET detail returns the model on the ticket and on each note", async () => {
      const t = await ai.createTicket({ project: "MD", title: "Detail" })
      const key = t.json.ticket.key
      await ai.addNote(key, { text: "one" })
      await api.addNote(key, { text: "two" })
      const { status, json } = await api.getTicket(key)
      expect(status).toBe(200)
      expect(json.ticket.model).toBe(MODEL)
      expect(json.notes.map((n: { model: string | null }) => n.model)).toEqual([MODEL, null])
    })

    it("422 for a malformed header on every write, and nothing is written", async () => {
      const t = await api.createTicket({ project: "MD", title: "Guarded" })
      const key = t.json.ticket.key
      const project = (await dbProject(user.userId, "MD"))!
      const before = await dbTickets(project.id)
      for (const value of ["", "a".repeat(65), "bad model", "-x"]) {
        const bad = client(user.key, { "x-mintask-model": value })
        const results = [
          await bad.createTicket({ project: "MD", title: "Nope" }),
          await bad.patchTicket(key, { title: "Nope" }),
          await bad.addNote(key, { text: "Nope" }),
          await bad.importTickets({ project: "MD", tickets: [{ ref: "NOPE", title: "Nope" }] }),
        ]
        for (const r of results) {
          expectError(r.res, r.json, 422, "validation_failed")
          expect(r.json.error.message).toContain("X-Mintask-Model")
        }
      }
      const after = await dbTickets(project.id)
      expect(after).toHaveLength(before.length)
      expect((await dbTicketById(t.json.ticket.id))?.title).toBe("Guarded")
      expect(await dbNotes(t.json.ticket.id)).toHaveLength(0)
      expect((await dbProject(user.userId, "MD"))!.ticketSeq).toBe(project.ticketSeq)
    })

    it("models collects every model in first-seen order, without duplicates", async () => {
      const created = await ai.createTicket({ project: "MD", title: "Many models" })
      expect(created.json.ticket.models).toEqual([MODEL])
      expect((await dbTicketById(created.json.ticket.id))?.models).toEqual([MODEL])
      const key = created.json.ticket.key

      const other = client(user.key, { "x-mintask-model": "gpt-5.1" })
      const second = await other.patchTicket(key, { title: "Second model" })
      expect(second.json.ticket.models).toEqual([MODEL, "gpt-5.1"])

      // A model already in the list is not added again, and keeps its place.
      const again = await ai.patchTicket(key, { status: "in_progress" })
      expect(again.json.ticket.model).toBe(MODEL)
      expect(again.json.ticket.models).toEqual([MODEL, "gpt-5.1"])

      // A write without a model leaves models as they were.
      const plain = await api.patchTicket(key, { title: "By hand" })
      expect(plain.json.ticket.models).toEqual([MODEL, "gpt-5.1"])
      await api.addNote(key, { text: "By hand." })
      expect((await dbTicketById(created.json.ticket.id))?.models).toEqual([MODEL, "gpt-5.1"])
    })

    it("a note's model joins its ticket's models; app tickets start empty", async () => {
      const t = await api.createTicket({ project: "MD", title: "Noted models" })
      expect(t.json.ticket.models).toEqual([])
      const key = t.json.ticket.key
      await client(user.key, { "x-mintask-model": "gemini-3-pro" }).addNote(key, { text: "Hi." })
      await ai.addNote(key, { text: "Hello." })
      await ai.addNote(key, { text: "Again." })
      const { json } = await api.getTicket(key)
      expect(json.ticket.model).toBe(MODEL)
      expect(json.ticket.models).toEqual(["gemini-3-pro", MODEL])
      const row = await dbTicketById(t.json.ticket.id)
      expect(row?.models).toEqual(["gemini-3-pro", MODEL])
      expect(row?.updatedAt.toISOString()).toBe(t.json.ticket.updated_at)
    })

    it("accepts the longest valid model, 64 characters", async () => {
      const long = `a${"b".repeat(63)}`
      const r = await client(user.key, { "x-mintask-model": long }).createTicket({
        project: "MD",
        title: "Long model",
      })
      expect(r.status).toBe(201)
      expect(r.json.ticket.model).toBe(long)
    })
  })

  describe("delete", () => {
    let api: Client
    let user: TestUser
    beforeAll(async () => {
      ;({ api, user } = await setupGroup(["DL"]))
    })

    it("removes the ticket and its notes, orphans children, never reuses the number", async () => {
      const parent = await api.createTicket({ project: "DL", title: "Parent", ref: "DLP" })
      const child = await api.createTicket({ project: "DL", title: "Child", parent: "DLP" })
      await api.addNote(parent.json.ticket.key, { text: "n1" })
      await api.addNote(parent.json.ticket.key, { text: "n2" })
      const parentId = parent.json.ticket.id as string

      const del = await api.deleteTicket(parent.json.ticket.key)
      expect(del.status).toBe(200)
      expect(del.json).toEqual({ deleted: parent.json.ticket.key })

      expect(await dbTicketById(parentId)).toBeNull()
      expect(await dbNotes(parentId)).toEqual([])
      const gone = await api.getTicket(parent.json.ticket.key)
      expectError(gone.res, gone.json, 404, "not_found")

      const kept = await api.getTicket(child.json.ticket.key)
      expect(kept.status).toBe(200)
      expect(kept.json.ticket.parent_id).toBeNull()
      expect(kept.json.ticket.parent).toBeNull()

      const next = await api.createTicket({ project: "DL", title: "Next" })
      expect(next.json.ticket.number).toBeGreaterThan(child.json.ticket.number)
      expect(next.json.ticket.number).not.toBe(parent.json.ticket.number)
    })

    it("never reuses the number of the most recently created ticket", async () => {
      const last = await api.createTicket({ project: "DL", title: "Last" })
      await api.deleteTicket(last.json.ticket.key)
      const next = await api.createTicket({ project: "DL", title: "After" })
      expect(next.json.ticket.number).toBeGreaterThan(last.json.ticket.number)
    })

    it("board move ignores listed ids that left the column or are unknown", async () => {
      const a = await api.createTicket({ project: "DL", title: "Move A", status: "todo" })
      const b = await api.createTicket({ project: "DL", title: "Move B", status: "todo" })
      const gone = await api.createTicket({ project: "DL", title: "Moved away", status: "in_progress" })
      const aId = a.json.ticket.id as string
      const bId = b.json.ticket.id as string
      // The board still thinks `gone` sits in To do; another client moved it.
      const moved = await moveTicket(user.userId, bId, "todo", [
        bId,
        gone.json.ticket.id as string,
        randomUUID(),
        aId,
      ])
      expect(moved.status).toBe("todo")
      expect((await dbTicketById(bId))?.sortOrder).toBe(0)
      expect((await dbTicketById(aId))?.sortOrder).toBe(1)
      expect((await dbTicketById(gone.json.ticket.id as string))?.status).toBe("in_progress")
    })

    it("404 when missing, 400 for a bad id", async () => {
      const missing = await api.deleteTicket("DL-99999")
      expectError(missing.res, missing.json, 404, "not_found")
      const bad = await api.deleteTicket("nonsense")
      expectError(bad.res, bad.json, 400, "bad_request")
    })
  })
})
