import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { PATCH as projectPATCH } from "@/app/api/v1/projects/[id]/route"
import { POST as projectsPOST } from "@/app/api/v1/projects/route"
import { groupByMilestone } from "@/lib/tickets/milestone-groups"
import type { ProjectSummaryDTO, TicketDTO } from "@/lib/tickets/types"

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

  it("lists projects newest first, keeping the original fields and adding the summary", async () => {
    await api.createProject({ key: "AA", name: "Alpha" })
    await api.createProject({ key: "MM", name: "Mid" })
    const { status, json } = await api.listProjects()
    expect(status).toBe(200)
    // No tickets yet, so each project's creation time is its last activity.
    expect(json.projects.map((p) => p.key)).toEqual(["MM", "AA", "ZB"])
    expect(Object.keys(json.projects[0]).sort()).toEqual([
      "counts",
      "created_at",
      "current_milestone",
      "done",
      "id",
      "key",
      "last_activity_at",
      "milestones",
      "models",
      "name",
      "total",
    ])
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

describe("project summaries", () => {
  let user: TestUser
  let api: ReturnType<typeof client>

  /** The signed-in user's summaries, in API order. */
  async function summaries() {
    const { status, json } = await api.listProjects()
    expect(status).toBe(200)
    return json.projects as unknown as ProjectSummaryDTO[]
  }
  async function summary(key: string) {
    const found = (await summaries()).find((p) => p.key === key)
    if (!found) throw new Error(`no summary for ${key}`)
    return found
  }
  async function add(body: Record<string, unknown>, extra = api) {
    const { status, json } = await extra.createTicket(body)
    if (status !== 201) throw new Error(`create failed ${status}: ${JSON.stringify(json)}`)
    return json.ticket
  }

  beforeAll(async () => {
    user = await createTestUser()
    api = client(user.key)
    for (const key of ["SC", "SE", "SD", "SN"]) {
      expect((await api.createProject({ key, name: `Project ${key}` })).status).toBe(201)
    }
  })
  afterAll(cleanupUsers)

  it("summarises a project with no tickets", async () => {
    const empty = await summary("SE")
    expect(empty).toMatchObject({
      counts: { backlog: 0, todo: 0, in_progress: 0, in_review: 0, done: 0 },
      total: 0,
      done: 0,
      current_milestone: null,
      milestones: [],
      models: [],
    })
    expect(empty.last_activity_at).toBe(empty.created_at)
  })

  it("counts tickets per status, with done of total", async () => {
    for (const status of ["backlog", "todo", "todo", "in_progress", "in_review", "done", "done", "done"]) {
      await add({ project: "SC", title: status, status })
    }
    const s = await summary("SC")
    expect(s.counts).toEqual({ backlog: 1, todo: 2, in_progress: 1, in_review: 1, done: 3 })
    expect(s.total).toBe(8)
    expect(s.done).toBe(3)
  })

  it("picks the earliest open milestone by numeric ref order, with its progress", async () => {
    await add({ project: "SC", kind: "milestone", title: "Ten", ref: "M10", status: "todo" })
    const m2 = await add({ project: "SC", kind: "milestone", title: "Two", ref: "M2", status: "in_progress" })
    await add({ project: "SC", kind: "milestone", title: "One", ref: "M1", status: "done" })
    await add({ project: "SC", title: "Child done", status: "done", parent: m2.key })
    await add({ project: "SC", title: "Child open", status: "todo", parent: m2.key })
    await add({ project: "SC", title: "Child open 2", status: "todo", parent: m2.key })

    expect((await summary("SC")).current_milestone).toEqual({
      key: m2.key,
      ref: "M2",
      title: "Two",
      progress: { done: 1, total: 3 },
    })
  })

  it("lists every milestone, open and done, in numeric ref order with progress", async () => {
    const s = await summary("SC")
    expect(s.milestones).toEqual([
      { key: "SC-11", ref: "M1", name: "M1", title: "One", status: "done", progress: { done: 0, total: 0 } },
      { key: "SC-10", ref: "M2", name: "M2", title: "Two", status: "in_progress", progress: { done: 1, total: 3 } },
      { key: "SC-9", ref: "M10", name: "M10", title: "Ten", status: "todo", progress: { done: 0, total: 0 } },
    ])
    // The current milestone is the first open one in the same list.
    expect(s.current_milestone?.key).toBe("SC-10")
  })

  it("orders refs without a number after numbered ones, and no ref last, counting done milestones' children", async () => {
    const ownApi = client((await createTestUser()).key)
    expect((await ownApi.createProject({ key: "SL", name: "Project SL" })).status).toBe(201)
    await add({ project: "SL", kind: "milestone", title: "Unnamed" }, ownApi)
    await add({ project: "SL", kind: "milestone", title: "Launch", ref: "Launch" }, ownApi)
    await add({ project: "SL", kind: "milestone", title: "Beta", ref: "Beta" }, ownApi)
    await add({ project: "SL", kind: "milestone", title: "Ten", ref: "M10" }, ownApi)
    const shipped = await add(
      { project: "SL", kind: "milestone", title: "Two", ref: "M2", status: "done" },
      ownApi
    )
    await add({ project: "SL", title: "Shipped part", status: "done", parent: shipped.key }, ownApi)
    await add({ project: "SL", title: "Shipped part 2", status: "done", parent: shipped.key }, ownApi)
    // A grandchild is not a direct child, so it does not count.
    await add({ project: "SL", title: "Nested", status: "todo", parent: "SL-6" }, ownApi)
    // No ref but a label: its name is the label (the board's ?milestone= value).
    await add({ project: "SL", kind: "milestone", title: "Someday", milestone: "Someday" }, ownApi)

    const [own] = (await ownApi.listProjects()).json.projects as unknown as ProjectSummaryDTO[]
    expect(own.milestones).toEqual([
      { key: "SL-5", ref: "M2", name: "M2", title: "Two", status: "done", progress: { done: 2, total: 2 } },
      { key: "SL-4", ref: "M10", name: "M10", title: "Ten", status: "backlog", progress: { done: 0, total: 0 } },
      { key: "SL-3", ref: "Beta", name: "Beta", title: "Beta", status: "backlog", progress: { done: 0, total: 0 } },
      { key: "SL-2", ref: "Launch", name: "Launch", title: "Launch", status: "backlog", progress: { done: 0, total: 0 } },
      { key: "SL-1", ref: null, name: null, title: "Unnamed", status: "backlog", progress: { done: 0, total: 0 } },
      { key: "SL-9", ref: null, name: "Someday", title: "Someday", status: "backlog", progress: { done: 0, total: 0 } },
    ])
    expect(own.current_milestone?.key).toBe("SL-4")
  })

  it("picks the same current milestone the board lists first", async () => {
    // Its own user, so the shared projects' activity order stays as it was.
    const ownApi = client((await createTestUser()).key)
    expect((await ownApi.createProject({ key: "SO", name: "Project SO" })).status).toBe(201)
    const created = []
    for (const ref of ["Launch", "M10", "M2", "M1"]) {
      created.push(await add({ project: "SO", kind: "milestone", title: ref, ref }, ownApi))
    }
    const boardFirst = groupByMilestone(created as unknown as TicketDTO[], null).open[0]
    expect(boardFirst.milestone?.ref).toBe("M1")
    const { json } = await ownApi.listProjects()
    const [own] = json.projects as unknown as ProjectSummaryDTO[]
    expect(own.current_milestone?.key).toBe(boardFirst.milestone?.key)
  })

  it("has no current milestone when every milestone is done, or there are none", async () => {
    await add({ project: "SD", kind: "milestone", title: "Shipped", ref: "M1", status: "done" })
    await add({ project: "SD", title: "Work", status: "done" })
    const done = await summary("SD")
    expect(done.current_milestone).toBeNull()
    expect(done).toMatchObject({ total: 2, done: 2 })

    await add({ project: "SN", title: "No milestone here", status: "todo" })
    const none = await summary("SN")
    expect(none.current_milestone).toBeNull()
    expect(none.milestones).toEqual([])
  })

  it("collects the distinct agent models seen on the project's tickets", async () => {
    const opus = client(user.key, { "x-mintask-model": "claude-opus-5-5" })
    const sonnet = client(user.key, { "x-mintask-model": "claude-sonnet-5" })
    const t = await add({ project: "SN", title: "By opus" }, opus)
    await add({ project: "SN", title: "Also opus" }, opus)
    await sonnet.addNote(t.key, { text: "checked" })
    const models = (await summary("SN")).models
    expect([...models].sort()).toEqual(["claude-opus-5-5", "claude-sonnet-5"])
    expect((await summary("SE")).models).toEqual([])
  })

  it("uses the latest ticket update as last activity and sorts by it, newest first", async () => {
    const t = await add({ project: "SE", title: "Wake up" })
    let list = await summaries()
    expect(list[0].key).toBe("SE")
    expect(list[0].last_activity_at).toBe(t.updated_at)

    const patched = await api.patchTicket("SD-2", { title: "Touched" })
    expect(patched.status).toBe(200)
    list = await summaries()
    expect(list.map((p) => p.key)).toEqual(["SD", "SE", "SN", "SC"])
    expect(list[0].last_activity_at).toBe(patched.json.ticket.updated_at)
    const times = list.map((p) => Date.parse(p.last_activity_at))
    expect(times).toEqual([...times].sort((a, b) => b - a))
  })

  it("never counts another user's tickets or lists their projects", async () => {
    const other = await createTestUser()
    const otherApi = client(other.key)
    expect((await otherApi.createProject({ key: "SC", name: "Other SC" })).status).toBe(201)
    await add({ project: "SC", title: "Theirs", status: "done" }, otherApi)

    const mine = await summary("SC")
    expect(mine.name).toBe("Project SC")
    expect(mine.total).toBe(14)
    const theirs = (await otherApi.listProjects()).json.projects as unknown as ProjectSummaryDTO[]
    expect(theirs.map((p) => p.key)).toEqual(["SC"])
    expect(theirs[0]).toMatchObject({ total: 1, done: 1, current_milestone: null, models: [] })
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
