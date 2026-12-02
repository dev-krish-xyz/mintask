import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { POST as projectsPOST } from "@/app/api/v1/projects/route"

import { client } from "./client"
import {
  cleanupUsers,
  createTestUser,
  dbProject,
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
    expect(json.projects.map((p: any) => p.key)).toEqual(["AA", "MM", "ZB"])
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
