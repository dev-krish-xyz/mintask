import { afterAll, beforeAll, describe, expect, it } from "vitest"

import type { TicketDTO } from "@/lib/tickets/types"

import { client, type Client } from "./client"
import {
  cleanupUsers,
  createTestUser,
  dbNotes,
  dbProject,
  dbTicketById,
  dbTickets,
  expectError,
  type TestUser,
} from "./helpers"

describe("ownership isolation", () => {
  let a: TestUser
  let b: TestUser
  let apiA: Client
  let apiB: Client
  let bTicket: TicketDTO
  let bProjectId: string

  beforeAll(async () => {
    a = await createTestUser("key-a")
    b = await createTestUser("key-b")
    apiA = client(a.key)
    apiB = client(b.key)

    expect((await apiB.createProject({ key: "BX", name: "B project" })).status).toBe(201)
    const t = await apiB.createTicket({ project: "BX", title: "B secret", ref: "BREF", body: "private" })
    expect(t.status).toBe(201)
    bTicket = t.json.ticket
    await apiB.addNote(bTicket.key, { text: "b note" })
    bProjectId = (await dbProject(b.userId, "BX"))!.id
  })
  afterAll(cleanupUsers)

  it("A's project list does not include B's project", async () => {
    const { json } = await apiA.listProjects()
    expect(json.projects).toEqual([])
  })

  it("A cannot list B's tickets", async () => {
    const byProject = await apiA.listTickets("project=BX")
    if (byProject.status === 404) expectError(byProject.res, byProject.json, 404, "not_found")
    else expect(byProject.json.tickets).toEqual([])
    const all = await apiA.listTickets()
    expect(all.status).toBe(200)
    expect(all.json.tickets).toEqual([])
    const search = await apiA.listTickets("q=secret")
    expect(search.json.tickets).toEqual([])
  })

  it("A cannot read B's ticket by number or by ref", async () => {
    for (const id of [bTicket.key, "BX:BREF", "bx-1"]) {
      const r = await apiA.getTicket(id)
      expectError(r.res, r.json, 404, "not_found")
    }
  })

  it("A cannot patch, delete or annotate B's ticket", async () => {
    for (const id of [bTicket.key, "BX:BREF"]) {
      const p = await apiA.patchTicket(id, { title: "hacked", status: "done" })
      expectError(p.res, p.json, 404, "not_found")
      const n = await apiA.addNote(id, { text: "intruder" })
      expectError(n.res, n.json, 404, "not_found")
      const d = await apiA.deleteTicket(id)
      expectError(d.res, d.json, 404, "not_found")
    }
  })

  it("A cannot create a ticket in B's project", async () => {
    const r = await apiA.createTicket({ project: "BX", title: "intruder" })
    expectError(r.res, r.json, 404, "not_found")
  })

  it("A cannot import into B's project", async () => {
    const real = await apiA.importTickets({
      project: "BX",
      tickets: [{ ref: "BREF", title: "overwritten" }, { ref: "EVIL", title: "new" }],
    })
    expectError(real.res, real.json, 404, "not_found")
    const dry = await apiA.importTickets(
      { project: "BX", tickets: [{ ref: "EVIL", title: "new" }] },
      true
    )
    expectError(dry.res, dry.json, 404, "not_found")
  })

  it("A's parent reference cannot point at B's ticket", async () => {
    await apiA.createProject({ key: "AX", name: "A project" })
    const r = await apiA.createTicket({ project: "AX", title: "child", parent: bTicket.key })
    expect([404, 422]).toContain(r.status)
    const viaRef = await apiA.createTicket({ project: "AX", title: "child", parent: "BX:BREF" })
    expect([404, 422]).toContain(viaRef.status)
  })

  it("B's data is unchanged in the database afterwards", async () => {
    const row = await dbTicketById(bTicket.id)
    expect(row).toMatchObject({
      title: "B secret",
      body: "private",
      status: "backlog",
      ref: "BREF",
      userId: b.userId,
    })
    expect(await dbNotes(bTicket.id)).toHaveLength(1)
    expect(await dbTickets(bProjectId)).toHaveLength(1)
    const project = await dbProject(b.userId, "BX")
    expect(project?.ticketSeq).toBe(1)
  })

  it("A cannot rename or delete B's project: 404, and B's data is untouched", async () => {
    for (const key of ["BX", "bx"]) {
      const rename = await apiA.renameProject(key, { name: "Hijacked" })
      expectError(rename.res, rename.json, 404, "not_found")
      const del = await apiA.deleteProject(key)
      expectError(del.res, del.json, 404, "not_found")
    }
    expect(await dbProject(b.userId, "BX")).toMatchObject({ id: bProjectId, name: "B project" })
    expect(await dbTickets(bProjectId)).toHaveLength(1)
    expect(await dbNotes(bTicket.id)).toHaveLength(1)
  })

  it("both users can own a project with the same key, with independent numbering", async () => {
    const created = await apiA.createProject({ key: "bx", name: "A's BX" })
    expect(created.status).toBe(201)
    const aTicket = await apiA.createTicket({ project: "BX", title: "A ticket", ref: "BREF" })
    expect(aTicket.status).toBe(201)
    expect(aTicket.json.ticket.key).toBe("BX-1")

    const readA = await apiA.getTicket("BX-1")
    expect(readA.json.ticket.title).toBe("A ticket")
    const readB = await apiB.getTicket("BX-1")
    expect(readB.json.ticket.title).toBe("B secret")
    expect(readA.json.ticket.id).not.toBe(readB.json.ticket.id)

    const listA = await apiA.listTickets("project=BX")
    expect(listA.json.tickets.map((t) => t.title)).toEqual(["A ticket"])
  })

  it("renaming and deleting A's BX leaves B's BX alone", async () => {
    expect((await apiA.renameProject("BX", { name: "A renamed" })).status).toBe(200)
    expect(await dbProject(b.userId, "BX")).toMatchObject({ name: "B project" })

    const del = await apiA.deleteProject("BX")
    expect(del.json).toEqual({ deleted: "BX", tickets: 1 })
    expect(await dbProject(a.userId, "BX")).toBeNull()
    expect(await dbProject(b.userId, "BX")).toMatchObject({ id: bProjectId })
    expect(await dbTickets(bProjectId)).toHaveLength(1)
    expect(await dbNotes(bTicket.id)).toHaveLength(1)
    expect((await apiB.getTicket("BX-1")).json.ticket.title).toBe("B secret")
  })
})
