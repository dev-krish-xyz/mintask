import { afterAll, beforeAll, describe, expect, it as baseIt } from "vitest"

import { client, type Client } from "./client"
import { cleanupUsers, createTestUser, expectError } from "./helpers"

/*
 * Ticket blockers through the v1 API. Each group has its own user and
 * projects; tests inside a group share state, so they run in order.
 */
const it = baseIt.sequential

async function setupGroup(keys: string[]) {
  const user = await createTestUser("claude-agent")
  const api = client(user.key)
  for (const key of keys) {
    expect((await api.createProject({ key, name: `Project ${key}` })).status).toBe(201)
  }
  return api
}

async function add(api: Client, body: Record<string, unknown>) {
  const { status, json } = await api.createTicket(body)
  if (status !== 201) throw new Error(`create failed ${status}: ${JSON.stringify(json)}`)
  return json.ticket
}

describe.concurrent("ticket blockers API", () => {
  afterAll(cleanupUsers)

  describe("create", () => {
    let api: Client
    beforeAll(async () => {
      api = await setupGroup(["BC", "BX"])
    })

    it("has no blockers by default", async () => {
      const ticket = await add(api, { project: "BC", title: "Free" })
      expect(ticket.blocked_by).toEqual([])
      expect(ticket.blocked).toBe(false)
    })

    it("resolves blockers by address, by ref and by bare ref, collapsing duplicates", async () => {
      const a = await add(api, { project: "BC", title: "A", ref: "RA", status: "todo" })
      const b = await add(api, { project: "BC", title: "B", ref: "RB", status: "done" })
      const c = await add(api, { project: "BC", title: "C", ref: "RC", status: "in_review" })
      const ticket = await add(api, {
        project: "BC",
        title: "Waits",
        blocked_by: ["BC:RC", "RB", a.key, "RA", a.key.toLowerCase()],
      })
      // Sorted by number, each ticket once.
      expect(ticket.blocked_by).toEqual([a.key, b.key, c.key])
      expect(ticket.blocked).toBe(true)
    })

    it("is not blocked when every blocker is in review or done", async () => {
      const ticket = await add(api, { project: "BC", title: "Clear", blocked_by: ["RB", "RC"] })
      expect(ticket.blocked).toBe(false)
    })

    it("422 for an unknown, a cross-project or a junk blocker, writing nothing", async () => {
      await add(api, { project: "BX", title: "Other", ref: "XR" })
      const before = (await api.listTickets("project=BC")).json.tickets.length

      const unknown = await api.createTicket({ project: "BC", title: "x", blocked_by: ["NOPE"] })
      expectError(unknown.res, unknown.json, 422, "validation_failed")
      expect(unknown.json.error.message).toBe("blocked_by: NOPE not found in BC")

      for (const value of ["BX-1", "BX:XR"]) {
        const cross = await api.createTicket({ project: "BC", title: "x", blocked_by: [value] })
        expectError(cross.res, cross.json, 422, "validation_failed")
        expect(cross.json.error.message).toBe("blocked_by: must be in the same project")
      }

      const junk = await api.createTicket({ project: "BC", title: "x", blocked_by: ["not a ref!"] })
      expectError(junk.res, junk.json, 422, "validation_failed")
      expect(junk.json.error.message).toMatch(/^blocked_by: .* is not a ticket id or ref$/)

      expect((await api.listTickets("project=BC")).json.tickets.length).toBe(before)
    })

    it("422 for more than 50 blockers", async () => {
      const many = Array.from({ length: 51 }, (_, i) => `BC-${i + 1}`)
      const { res, json } = await api.createTicket({ project: "BC", title: "x", blocked_by: many })
      expectError(res, json, 422, "validation_failed")
    })
  })

  describe("update", () => {
    let api: Client
    let a: { key: string }
    let b: { key: string }
    let c: { key: string }
    beforeAll(async () => {
      api = await setupGroup(["BU"])
      a = await add(api, { project: "BU", title: "A", status: "todo" })
      b = await add(api, { project: "BU", title: "B", status: "todo" })
      c = await add(api, { project: "BU", title: "C", status: "todo" })
    })

    it("replaces the list, keeps it when left out and clears it with []", async () => {
      const set = await api.patchTicket(a.key, { blocked_by: [b.key] })
      expect(set.status).toBe(200)
      expect(set.json.ticket.blocked_by).toEqual([b.key])
      expect(set.json.ticket.blocked).toBe(true)

      const replaced = await api.patchTicket(a.key, { blocked_by: [c.key] })
      expect(replaced.json.ticket.blocked_by).toEqual([c.key])

      const kept = await api.patchTicket(a.key, { title: "A renamed" })
      expect(kept.json.ticket.blocked_by).toEqual([c.key])

      const cleared = await api.patchTicket(a.key, { blocked_by: [] })
      expect(cleared.json.ticket.blocked_by).toEqual([])
      expect(cleared.json.ticket.blocked).toBe(false)
    })

    it("422 when a ticket blocks itself", async () => {
      const { res, json } = await api.patchTicket(a.key, { blocked_by: [a.key] })
      expectError(res, json, 422, "validation_failed")
      expect(json.error.message).toBe("blocked_by: a ticket cannot block itself")
    })

    it("422 naming the loop, and writes nothing", async () => {
      // B waits on A, C waits on B; A waiting on C closes A → C → B → A.
      expect((await api.patchTicket(b.key, { blocked_by: [a.key] })).status).toBe(200)
      expect((await api.patchTicket(c.key, { blocked_by: [b.key] })).status).toBe(200)

      const two = await api.patchTicket(a.key, { blocked_by: [b.key] })
      expectError(two.res, two.json, 422, "validation_failed")
      expect(two.json.error.message).toBe(
        `blocked_by: would create a loop: ${a.key} → ${b.key} → ${a.key}`
      )

      const three = await api.patchTicket(a.key, { title: "Changed", blocked_by: [c.key] })
      expectError(three.res, three.json, 422, "validation_failed")
      expect(three.json.error.message).toBe(
        `blocked_by: would create a loop: ${a.key} → ${c.key} → ${b.key} → ${a.key}`
      )

      const after = await api.getTicket(a.key)
      expect(after.json.ticket.blocked_by).toEqual([])
      expect(after.json.ticket.title).toBe("A renamed")
    })
  })

  describe("blocked state, detail lists, ready filter and delete", () => {
    let api: Client
    let blocker: { key: string }
    let other: { key: string }
    let waiting: { key: string }
    beforeAll(async () => {
      api = await setupGroup(["BR"])
      blocker = await add(api, { project: "BR", title: "Blocker", status: "todo", milestone: "M1" })
      other = await add(api, { project: "BR", title: "Other blocker", status: "done" })
      waiting = await add(api, {
        project: "BR",
        title: "Waiting",
        status: "todo",
        milestone: "M1",
        blocked_by: [blocker.key, other.key],
      })
      // Never ready: wrong status or a milestone.
      await add(api, { project: "BR", title: "Backlog", status: "backlog" })
      await add(api, { project: "BR", title: "Doing", status: "in_progress" })
      await add(api, { project: "BR", title: "Reviewing", status: "in_review" })
      await add(api, { project: "BR", title: "Finished", status: "done" })
      await add(api, { project: "BR", title: "Milestone", kind: "milestone", status: "todo" })
    })

    const readyKeys = async (query = "") =>
      (await api.listTickets(`project=BR&ready=true${query}`)).json.tickets.map((t) => t.key)

    it("follows the blocker's status: open blocks, in review or done clears", async () => {
      const cases: [string, boolean][] = [
        ["todo", true],
        ["in_progress", true],
        ["in_review", false],
        ["done", false],
        ["todo", true],
      ]
      for (const [status, blocked] of cases) {
        expect((await api.patchTicket(blocker.key, { status })).status).toBe(200)
        expect((await api.getTicket(waiting.key)).json.ticket.blocked).toBe(blocked)
        expect((await readyKeys()).includes(waiting.key)).toBe(!blocked)
      }
    })

    it("lists blockers and the tickets each one blocks on the detail", async () => {
      const detail = await api.getTicket(waiting.key)
      expect(detail.json.blockers.map((t) => t.key)).toEqual([blocker.key, other.key])
      expect(detail.json.blockers[0]).toMatchObject({ status: "todo", title: "Blocker" })
      expect(detail.json.blocks).toEqual([])

      const up = await api.getTicket(blocker.key)
      expect(up.json.blockers).toEqual([])
      expect(up.json.blocks.map((t) => t.key)).toEqual([waiting.key])
      expect(up.json.blocks[0].blocked_by).toEqual([blocker.key, other.key])
    })

    it("ready lists only unblocked todo tickets that are not milestones", async () => {
      const ready = await readyKeys()
      expect(ready).toEqual([blocker.key])
      expect(await readyKeys("&milestone=M1")).toEqual([blocker.key])
      expect(await readyKeys("&milestone=M9")).toEqual([])
      const bad = await api.listTickets("ready=maybe")
      expectError(bad.res, bad.json, 422, "validation_failed")
    })

    it("deleting a blocker removes the link and frees its dependent", async () => {
      expect((await api.deleteTicket(blocker.key)).status).toBe(200)
      const after = await api.getTicket(waiting.key)
      expect(after.json.ticket.blocked_by).toEqual([other.key])
      expect(after.json.ticket.blocked).toBe(false)
      expect(await readyKeys()).toEqual([waiting.key])
      expect(await readyKeys("&milestone=M1")).toEqual([waiting.key])
    })
  })
})
