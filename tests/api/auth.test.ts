import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { GET as projectsGET } from "@/app/api/v1/projects/route"
import { POST as ticketsPOST, GET as ticketsGET } from "@/app/api/v1/tickets/route"
import { getDb } from "@/db"
import { apiKeys } from "@/db/schema"
import { createApiKey } from "@/lib/tickets/server/keys"

import { client } from "./client"
import {
  cleanupUsers,
  createTestUser,
  dbApiKey,
  expectError,
  readJson,
  request,
  type TestUser,
} from "./helpers"

describe("authentication", () => {
  let user: TestUser

  beforeAll(async () => {
    user = await createTestUser("auth-key")
  })
  afterAll(cleanupUsers)

  it("401 without an Authorization header", async () => {
    const res = await projectsGET(request("GET", "/api/v1/projects", null))
    expectError(res, await readJson(res), 401, "unauthorized")
  })

  it.each([
    ["wrong scheme", (k: string) => `Basic ${k}`],
    ["no token", () => "Bearer"],
    ["empty token", () => "Bearer "],
    ["bare key", (k: string) => k],
  ])("401 for a malformed header (%s)", async (_name, build) => {
    const res = await projectsGET(
      request("GET", "/api/v1/projects", null, undefined, { authorization: build(user.key) })
    )
    expectError(res, await readJson(res), 401, "unauthorized")
  })

  it("401 for an unknown key", async () => {
    const res = await projectsGET(request("GET", "/api/v1/projects", "mt_notarealkey"))
    expectError(res, await readJson(res), 401, "unauthorized")
  })

  it("401 on every endpoint family without a key", async () => {
    const list = await ticketsGET(request("GET", "/api/v1/tickets", null))
    expectError(list, await readJson(list), 401, "unauthorized")
    const create = await ticketsPOST(
      request("POST", "/api/v1/tickets", null, { project: "ZZ", title: "x" })
    )
    expectError(create, await readJson(create), 401, "unauthorized")
  })

  it("accepts a valid key and sets last_used_at", async () => {
    const before = await dbApiKey(user.keyId)
    expect(before?.lastUsedAt).toBeNull()

    const { status, json } = await client(user.key).listProjects()
    expect(status).toBe(200)
    expect(Array.isArray(json.projects)).toBe(true)

    const after = await dbApiKey(user.keyId)
    expect(after?.lastUsedAt).toBeInstanceOf(Date)
  })

  it("413 payload_too_large for a body over 1 MB", async () => {
    const res = await ticketsPOST(
      request("POST", "/api/v1/tickets", user.key, {
        project: "ZZ",
        title: "x",
        body: "a".repeat(1024 * 1024 + 1),
      })
    )
    expectError(res, await readJson(res), 413, "payload_too_large")
  })

  it("409 conflict when creating a 21st active key", async () => {
    const other = await createTestUser("cap-key")
    // createTestUser made one key; add 19 more (plus one revoked) in one insert.
    await getDb()
      .insert(apiKeys)
      .values(
        Array.from({ length: 20 }, (_, i) => ({
          userId: other.userId,
          name: `cap-${i}`,
          prefix: "mt_cap00",
          hash: `cap-${other.userId}-${i}`,
          revokedAt: i === 0 ? new Date() : null,
        }))
      )
    await expect(createApiKey(other.userId, { name: "one too many" })).rejects.toMatchObject({
      code: "conflict",
      status: 409,
      message: "You have 20 active keys. Revoke one first.",
    })
  })

  it("401 for a revoked key", async () => {
    await getDb().update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, user.keyId))
    const { res, json } = await client(user.key).listProjects()
    expectError(res, json, 401, "unauthorized")
  })
})
