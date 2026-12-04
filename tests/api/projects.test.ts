import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { PATCH as projectPATCH } from "@/app/api/v1/projects/[id]/route"
import { POST as projectsPOST } from "@/app/api/v1/projects/route"

import { client } from "./client"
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
  type TestUser,
} from "./helpers"

describe("projects", () => {
  let user: TestUser
  let api: ReturnType<typeof client>

  beforeAll(async () => {
    user = await createTestUser()
    api = client(user.key)
  })
  afterAll(cleanupUsers)

  it("creates a project with an upper-cased key", async () => {
    const { status, json } = await api.createProject({ key: "zb", name: "Zed B" })
    expect(status).toBe(201)
    expect(json.project).toMatchObject({ key: "ZB", name: "Zed B" })
    expect(typeof json.project.id).toBe("string")
    expect(new Date(json.project.created_at).toISOString()).toBe(json.project.created_at)
    expect(await dbProject(user.userId, "ZB")).not.toBeNull()
  })

  it("409 on a duplicate key, matched without regard to case", async () => {
    const { res, json } = await api.createProject({ key: "zb", name: "Again" })
    expectError(res, json, 409, "conflict")
    const lower = await api.createProject({ key: "ZB", name: "Again" })
    expect(lower.status).toBe(409)
  })

  it("lists projects sorted by key", async () => {
    await api.createProject({ key: "AA", name: "Alpha" })
    await api.createProject({ key: "MM", name: "Mid" })
    const { status, json } = await api.listProjects()
    expect(status).toBe(200)
    expect(json.projects.map((p) => p.key)).toEqual(["AA", "MM", "ZB"])
    expect(Object.keys(json.projects[0]).sort()).toEqual(["created_at", "id", "key", "name"])
  })

  it("422 on an invalid key or missing name", async () => {
    for (const body of [
      { key: "C", name: "x" },
      { key: "TOOLONGKEY", name: "x" },
      { key: "A1", name: "x" },
      { key: "OK" },
      { key: "OK", name: "   " },
      {},
    ]) {
      const { res, json } = await api.createProject(body)
      expectError(res, json, 422, "validation_failed")
    }
  })

  it("400 on a body that is not JSON", async () => {
    const res = await projectsPOST(request("POST", "/api/v1/projects", user.key, "{not json"))
    expectError(res, await readJson(res), 400, "bad_request")
  })
})

describe("project rename and delete", () => {
  let user: TestUser
  let api: ReturnType<typeof client>

  beforeAll(async () => {
    user = await createTestUser()
    api = client(user.key)
    expect((await api.createProject({ key: "RN", name: "Rename me" })).status).toBe(201)
  })
  afterAll(cleanupUsers)

  it("renames a project, matching the key without regard to case, and keeps the key", async () => {
    const before = await dbProject(user.userId, "RN")
    const { status, json } = await api.renameProject("rn", { name: "  Renamed  " })
    expect(status).toBe(200)
    expect(json.project).toMatchObject({ id: before!.id, key: "RN", name: "Renamed" })
    const after = await dbProject(user.userId, "RN")
    expect(after).toMatchObject({ id: before!.id, key: "RN", name: "Renamed" })
  })

  it("keeps ticket ids working after a rename", async () => {
    const t = await api.createTicket({ project: "RN", title: "Still RN" })
    expect(t.json.ticket.key).toBe("RN-1")
    await api.renameProject("RN", { name: "Renamed again" })
    expect((await api.getTicket("RN-1")).status).toBe(200)
  })

  it("422 on an invalid name or an attempt to change the key", async () => {
    for (const body of [{}, { name: "" }, { name: "   " }, { name: "x".repeat(81) }, { name: "Ok", key: "ZZ" }]) {
      const { res, json } = await api.renameProject("RN", body)
      expectError(res, json, 422, "validation_failed")
    }
    expect(await dbProject(user.userId, "RN")).toMatchObject({ key: "RN", name: "Renamed again" })
    expect(await dbProject(user.userId, "ZZ")).toBeNull()
  })

  it("400 on a rename body that is not JSON", async () => {
    const res = await projectPATCH(
      request("PATCH", "/api/v1/projects/RN", user.key, "{not json"),
      ctx("RN")
    )
    expectError(res, await readJson(res), 400, "bad_request")
  })

  it("404 when renaming or deleting a project that does not exist", async () => {
    for (const key of ["NOPE", "zz"]) {
      const rename = await api.renameProject(key, { name: "x" })
      expectError(rename.res, rename.json, 404, "not_found")
      const del = await api.deleteProject(key)
      expectError(del.res, del.json, 404, "not_found")
    }
  })

  it("422 when renaming or deleting with an invalid key", async () => {
    for (const key of ["x1", "%%", "A", "TOOLONGKEY"]) {
      const rename = await api.renameProject(key, { name: "x" })
      expectError(rename.res, rename.json, 422, "validation_failed")
      const del = await api.deleteProject(key)
      expectError(del.res, del.json, 422, "validation_failed")
    }
  })

  it("428 when deleting without a matching X-Confirm-Project header, and nothing is deleted", async () => {
    expect((await api.createProject({ key: "CF", name: "Confirm me" })).status).toBe(201)
    expect((await api.createTicket({ project: "CF", title: "Keep me" })).status).toBe(201)
    for (const confirm of [null, "", "RN", "CFX"]) {
      const del = await api.deleteProject("CF", confirm)
      expectError(del.res, del.json, 428, "confirmation_required")
      expect(del.json.error.message).toContain("X-Confirm-Project")
    }
    expect(await dbProject(user.userId, "CF")).not.toBeNull()
    expect((await api.getTicket("CF-1")).status).toBe(200)

    const del = await api.deleteProject("cf", " cf ")
    expect(del.status).toBe(200)
    expect(del.json).toEqual({ deleted: "CF", tickets: 1 })
    expect(await dbProject(user.userId, "CF")).toBeNull()
  })

  it("401 without a key", async () => {
    const anon = client(null)
    const rename = await anon.renameProject("RN", { name: "x" })
    expectError(rename.res, rename.json, 401, "unauthorized")
    const del = await anon.deleteProject("RN")
    expectError(del.res, del.json, 401, "unauthorized")
    expect(await dbProject(user.userId, "RN")).not.toBeNull()
  })

  it("deletes a project and cascades to its tickets and notes", async () => {
    expect((await api.createProject({ key: "DL", name: "Doomed" })).status).toBe(201)
    const project = (await dbProject(user.userId, "DL"))!
    const parent = await api.createTicket({ project: "DL", title: "Parent" })
    const child = await api.createTicket({ project: "DL", title: "Child", parent: parent.json.ticket.key })
    await api.addNote(parent.json.ticket.key, { text: "a note" })
    await api.addNote(child.json.ticket.key, { text: "another" })
    expect(await dbTickets(project.id)).toHaveLength(2)
    expect(await dbNotes(parent.json.ticket.id)).toHaveLength(1)

    const { status, json } = await api.deleteProject("dl")
    expect(status).toBe(200)
    expect(json).toEqual({ deleted: "DL", tickets: 2 })

    expect(await dbProject(user.userId, "DL")).toBeNull()
    expect(await dbTickets(project.id)).toEqual([])
    expect(await dbTicketById(parent.json.ticket.id)).toBeNull()
    expect(await dbNotes(parent.json.ticket.id)).toEqual([])
    expect(await dbNotes(child.json.ticket.id)).toEqual([])
    expect((await api.getTicket("DL-1")).status).toBe(404)
    expect((await api.listProjects()).json.projects.map((p) => p.key)).toEqual(["RN"])

    const again = await api.deleteProject("DL")
    expectError(again.res, again.json, 404, "not_found")
  })

  it("reports zero tickets for an empty project, and the key can be reused", async () => {
    expect((await api.createProject({ key: "EM", name: "Empty" })).status).toBe(201)
    expect((await api.deleteProject("EM")).json).toEqual({ deleted: "EM", tickets: 0 })
    const again = await api.createProject({ key: "EM", name: "Empty again" })
    expect(again.status).toBe(201)
    expect((await api.createTicket({ project: "EM", title: "First" })).json.ticket.key).toBe("EM-1")
  })
})
