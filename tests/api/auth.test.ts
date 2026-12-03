import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { GET as projectsGET } from "@/app/api/v1/projects/route"
import { POST as importPOST } from "@/app/api/v1/tickets/import/route"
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

  it("413 for a streamed body over 1 MB with no content-length", async () => {
    const chunk = new TextEncoder().encode("a".repeat(256 * 1024))
    let sent = 0
    // An endless stream: the handler must stop reading once it passes 1 MB,
    // or this test would never finish.
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++
        controller.enqueue(chunk)
      },
    })
    const res = await ticketsPOST(
      new Request("http://test/api/v1/tickets", {
        method: "POST",
        headers: { authorization: `Bearer ${user.key}`, "content-type": "application/json" },
        body,
        duplex: "half",
      } as RequestInit)
    )
    expectError(res, await readJson(res), 413, "payload_too_large")
    // 1 MB is 4 chunks; allow for the stream reading ahead a little.
    expect(sent).toBeLessThan(10)
  })

  it("import accepts a body between 1 MB and 4 MB", async () => {
    const project = "BIG"
    await client(user.key).createProject({ key: project, name: "Big import" })
    const res = await importPOST(
      request("POST", "/api/v1/tickets/import?dry_run=1", user.key, {
        project,
        tickets: Array.from({ length: 80 }, (_, i) => ({
          ref: `B${i}`,
          title: `Brief ${i}`,
          body: "b".repeat(18_000),
        })),
      })
    )
    expect(res.status).toBe(200)
    const json = (await readJson(res)) as { created: number }
    expect(json.created).toBe(80)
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
