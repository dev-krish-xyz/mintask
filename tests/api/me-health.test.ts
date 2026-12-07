import { inArray } from "drizzle-orm"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { GET as HealthGET } from "@/app/api/health/route"
import { getDb } from "@/db"
import { authUsers } from "@/db/schema"

import { client } from "./client"
import {
  addApiKey,
  cleanupUsers,
  createTestUser,
  dbApiKey,
  expectError,
  type TestUser,
} from "./helpers"

// Lets a test make the health check's database call fail or hang, and counts
// getDb calls. Off by default, so every other call in this file uses the real
// dev database.
const dbFault = vi.hoisted(() => ({ mode: null as null | "reject" | "hang", calls: 0 }))

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>()
  return {
    ...actual,
    getDb: () => {
      dbFault.calls++
      if (dbFault.mode === "reject") {
        return { execute: () => Promise.reject(new Error("connection refused")) }
      }
      if (dbFault.mode === "hang") {
        return { execute: () => new Promise(() => {}) }
      }
      return actual.getDb()
    },
  }
})

const authUserIds: string[] = []

/** A test user that also has an `auth_users` row, as a real account does. */
async function createAccount(keyName: string) {
  const user = await createTestUser(keyName)
  authUserIds.push(user.userId)
  await getDb()
    .insert(authUsers)
    .values({ id: user.userId, name: "Test Person", email: `${user.userId}@example.test` })
  return user
}

afterAll(async () => {
  if (authUserIds.length > 0) {
    await getDb().delete(authUsers).where(inArray(authUsers.id, authUserIds))
  }
  await cleanupUsers()
})

describe("GET /api/v1/me", () => {
  let user: TestUser

  beforeAll(async () => {
    user = await createAccount("me-key")
  })

  it("returns the key owner and the calling key", async () => {
    // A second key, so the test proves it reports the calling one.
    await addApiKey(user.userId, "other-key")
    const { status, json, res } = await client(user.key).me()
    expect(status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    const row = await dbApiKey(user.keyId)
    expect(json).toEqual({
      user: { name: "Test Person", email: `${user.userId}@example.test` },
      key: { name: "me-key", created_at: row!.createdAt.toISOString() },
    })
  })

  it("401 without a key", async () => {
    const { res, json } = await client(null).me()
    expectError(res, json, 401, "unauthorized")
  })

  it("a key whose user has no account row (local dev sign-in skip) gets null name and email", async () => {
    const orphan = await createTestUser("orphan-key")
    const { status, json } = await client(orphan.key).me()
    expect(status).toBe(200)
    expect(json).toMatchObject({ user: { name: null, email: null } })
  })
})

describe("DELETE /api/v1/me/key", () => {
  it("revokes only the calling key, which then gets 401", async () => {
    const user = await createAccount("logout-key")
    const other = await addApiKey(user.userId, "kept-key")

    const revoked = await client(user.key).revokeOwnKey()
    expect(revoked.status).toBe(204)
    expect(await revoked.res.text()).toBe("")
    expect((await dbApiKey(user.keyId))?.revokedAt).toBeInstanceOf(Date)
    expect((await dbApiKey(other.keyId))?.revokedAt).toBeNull()

    const again = await client(user.key).me()
    expectError(again.res, again.json, 401, "unauthorized")
    const twice = await client(user.key).revokeOwnKey()
    expect(twice.status).toBe(401)

    expect((await client(other.key).me()).status).toBe(200)
  })

  it("401 without a key", async () => {
    expect((await client(null).revokeOwnKey()).status).toBe(401)
  })
})

describe("GET /api/health", () => {
  let healthGET: typeof HealthGET

  // A fresh route module per test, so its in-memory cached answer never leaks
  // from one test into the next.
  beforeEach(async () => {
    vi.resetModules()
    healthGET = (await import("@/app/api/health/route")).GET
    dbFault.calls = 0
  })

  afterEach(() => {
    dbFault.mode = null
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function check(res: Response) {
    expect(res.headers.get("cache-control")).toBe("no-store")
    return { status: res.status, body: await res.text() }
  }

  it("200 { ok: true } when the database answers", async () => {
    expect(await check(await healthGET())).toEqual({ status: 200, body: '{"ok":true}' })
  })

  it("503 { ok: false } with no error text when the query fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    dbFault.mode = "reject"
    expect(await check(await healthGET())).toEqual({ status: 503, body: '{"ok":false}' })
  })

  it("503 { ok: false } when the query does not answer in time", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.useFakeTimers()
    dbFault.mode = "hang"
    const pending = healthGET()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await check(await pending)).toEqual({ status: 503, body: '{"ok":false}' })
  })

  it("repeated calls within 10 seconds run one database check, and a later call runs a fresh one", async () => {
    // Only the clock is faked, so the real database call still answers.
    vi.useFakeTimers({ toFake: ["Date"] })
    const start = Date.now()
    for (let i = 0; i < 3; i++) {
      expect(await check(await healthGET())).toEqual({ status: 200, body: '{"ok":true}' })
    }
    vi.setSystemTime(start + 9_999)
    expect(await check(await healthGET())).toEqual({ status: 200, body: '{"ok":true}' })
    expect(dbFault.calls).toBe(1)

    vi.setSystemTime(start + 10_001)
    expect(await check(await healthGET())).toEqual({ status: 200, body: '{"ok":true}' })
    expect(dbFault.calls).toBe(2)
  })

  it("a failure is cached for 10 seconds the same way", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    vi.useFakeTimers({ toFake: ["Date"] })
    const start = Date.now()
    dbFault.mode = "reject"
    expect(await check(await healthGET())).toEqual({ status: 503, body: '{"ok":false}' })
    // The database recovered, but the failure stands until the cache expires.
    dbFault.mode = null
    vi.setSystemTime(start + 9_999)
    expect(await check(await healthGET())).toEqual({ status: 503, body: '{"ok":false}' })
    expect(dbFault.calls).toBe(1)
    expect(log).toHaveBeenCalledTimes(1)

    vi.setSystemTime(start + 10_001)
    expect(await check(await healthGET())).toEqual({ status: 200, body: '{"ok":true}' })
    expect(dbFault.calls).toBe(2)
  })

  it("concurrent calls share one in-flight database check", async () => {
    const answers = await Promise.all(Array.from({ length: 5 }, () => healthGET()))
    for (const res of answers) {
      expect(await check(res)).toEqual({ status: 200, body: '{"ok":true}' })
    }
    expect(dbFault.calls).toBe(1)
  })
})
