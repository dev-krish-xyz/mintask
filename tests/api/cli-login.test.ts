import { createHash, randomInt } from "node:crypto"

import { eq, inArray, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { POST as startPOST } from "@/app/api/v1/cli-login/route"
import { POST as tokenPOST } from "@/app/api/v1/cli-login/token/route"
import { GET as projectsGET } from "@/app/api/v1/projects/route"
import { getDb } from "@/db"
import { authUsers, cliLoginCodeMisses, cliLogins } from "@/db/schema"
import {
  approveCliLogin,
  clientIp,
  denyCliLogin,
  getCliLogin,
  keyNameFor,
} from "@/lib/tickets/server/cli-login"

import { addApiKey, cleanupUsers, createTestUser, expectError, request, type TestUser } from "./helpers"

/*
 * The browser login flow (spec: notes/plans/cli-login-spec.md), driven
 * through the two routes and the approval functions the /device page calls.
 */

type StartBody = {
  device_secret: string
  login_code: string
  verification_url: string
  expires_in: number
  interval: number
}
type TokenBody = {
  api_key: string
  key_name: string
  user: { name: string; email: string }
  replaces_key: boolean
  error: { code: string; message: string; interval?: number }
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex")
const startedSecrets: string[] = []
const userIds: string[] = []

/** A fresh documentation-range IP, so each test has its own start limit. */
const freshIp = () => `198.18.${randomInt(256)}.${randomInt(256)}`

async function json<T>(res: Response) {
  return (await res.json()) as T
}

async function startRaw(body: unknown, headers: Record<string, string> = { "x-real-ip": freshIp() }) {
  return startPOST(request("POST", "/api/v1/cli-login", null, body, headers))
}

async function start(machine = "laptop", extra: Record<string, unknown> = {}) {
  const res = await startRaw({ machine_name: machine, ...extra })
  expect(res.status).toBe(200)
  const body = await json<StartBody>(res)
  startedSecrets.push(body.device_secret)
  return body
}

async function poll(secret: string) {
  const res = await tokenPOST(request("POST", "/api/v1/cli-login/token", null, { device_secret: secret }))
  return { res, body: await json<TokenBody>(res) }
}

async function expectPollError(secret: string, code: string) {
  const { res, body } = await poll(secret)
  expectError(res, body, 400, code)
  return body
}

async function signedInUser(): Promise<TestUser & { email: string }> {
  const user = await createTestUser("existing")
  userIds.push(user.userId)
  const email = `${user.userId}@example.test`
  await getDb().insert(authUsers).values({ id: user.userId, name: "Test Person", email })
  return { ...user, email }
}

async function setExpiry(secret: string, interval: string) {
  await getDb()
    .update(cliLogins)
    .set({ expiresAt: sql`now() + ${sql.raw(`interval '${interval}'`)}` })
    .where(eq(cliLogins.deviceSecretHash, sha256(secret)))
}

async function keyWorks(key: string) {
  const res = await projectsGET(request("GET", "/api/v1/projects", key))
  return res.status === 200
}

describe("browser login (cli-login)", () => {
  let alice: Awaited<ReturnType<typeof signedInUser>>
  let bob: Awaited<ReturnType<typeof signedInUser>>

  beforeAll(async () => {
    // Forwarded IP headers count only on Vercel; each test sends its own
    // fresh IP so start limits never collide.
    vi.stubEnv("VERCEL", "1")
    alice = await signedInUser()
    bob = await signedInUser()
  })

  afterAll(async () => {
    vi.unstubAllEnvs()
    const db = getDb()
    if (startedSecrets.length > 0) {
      await db.delete(cliLogins).where(inArray(cliLogins.deviceSecretHash, startedSecrets.map(sha256)))
    }
    if (userIds.length > 0) {
      await db.delete(cliLogins).where(inArray(cliLogins.userId, userIds))
      await db.delete(cliLoginCodeMisses).where(inArray(cliLoginCodeMisses.userId, userIds))
      await db.delete(authUsers).where(inArray(authUsers.id, userIds))
    }
    await cleanupUsers()
  })

  it("start returns a secret, a login code and the approval page, never a link holding the code", async () => {
    const body = await start()
    expect(Object.keys(body).sort()).toEqual(
      ["device_secret", "expires_in", "interval", "login_code", "verification_url"]
    )
    expect(body.device_secret).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(body.login_code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/)
    expect(body.verification_url).toBe("http://test/device")
    expect(body.expires_in).toBe(600)
    expect(body.interval).toBe(5)
  })

  it("stores the secret, code and IP only as hashes", async () => {
    const ip = freshIp()
    const res = await startRaw({ machine_name: "hashes" }, { "x-real-ip": ip })
    const body = await json<StartBody>(res)
    startedSecrets.push(body.device_secret)
    const [row] = await getDb()
      .select()
      .from(cliLogins)
      .where(eq(cliLogins.deviceSecretHash, sha256(body.device_secret)))
    const stored = JSON.stringify(row)
    expect(stored).not.toContain(body.device_secret)
    expect(stored).not.toContain(body.login_code.replace("-", ""))
    expect(stored).not.toContain(ip)
    expect(row.ipHash).toBe(sha256(ip))
  })

  it.each([
    ["missing", {}],
    ["empty after trim", { machine_name: "   " }],
    ["longer than 40", { machine_name: "x".repeat(41) }],
    ["not printable", { machine_name: "lap\u0007top" }],
  ])("start refuses a machine name that is %s", async (_name, body) => {
    const res = await startRaw(body)
    expectError(res, await res.json(), 422, "validation_failed")
  })

  it("polling before approval is pending, and too fast is slow_down with a longer interval", async () => {
    const { device_secret } = await start()
    await expectPollError(device_secret, "authorization_pending")
    const body = await expectPollError(device_secret, "slow_down")
    expect(body.error.interval).toBe(10)
  })

  it("an unknown secret is invalid_grant", async () => {
    await expectPollError("not-a-real-secret", "invalid_grant")
  })

  it("approve issues a named key exactly once at the first poll", async () => {
    const { device_secret, login_code } = await start("  build box  ")
    const view = await getCliLogin(alice.userId, login_code)
    expect(view).toEqual({
      state: "pending",
      loginCode: login_code,
      machineName: "build box",
      startedSecondsAgo: expect.any(Number),
      location: null,
      replacesKeyName: null,
      atKeyCap: false,
    })
    expect(await approveCliLogin(alice.userId, login_code)).toEqual({ state: "approved" })

    const { res, body } = await poll(device_secret)
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(body.api_key).toMatch(/^mt_/)
    expect(body.key_name).toBe("mt on build box")
    expect(body.user).toEqual({ name: "Test Person", email: alice.email })
    expect(await keyWorks(body.api_key)).toBe(true)

    await expectPollError(device_secret, "invalid_grant")
    expect(await getCliLogin(alice.userId, login_code)).toEqual({ state: "used" })
  })

  it("accepts the code in lower case and without the dash", async () => {
    const { login_code } = await start()
    const typed = login_code.replace("-", "").toLowerCase()
    expect(await getCliLogin(alice.userId, typed)).toMatchObject({ state: "pending", loginCode: login_code })
  })

  it("deny makes the poll access_denied and issues nothing", async () => {
    const { device_secret, login_code } = await start()
    expect(await denyCliLogin(alice.userId, login_code)).toEqual({ state: "denied" })
    await expectPollError(device_secret, "access_denied")
    expect(await approveCliLogin(alice.userId, login_code)).toEqual({ state: "denied" })
  })

  it("an expired login is expired_token and cannot be approved", async () => {
    const { device_secret, login_code } = await start()
    await setExpiry(device_secret, "-1 second")
    expect(await getCliLogin(alice.userId, login_code)).toEqual({ state: "expired" })
    expect(await approveCliLogin(alice.userId, login_code)).toEqual({ state: "expired" })
    await expectPollError(device_secret, "expired_token")
  })

  it("an approved login that expires before its poll is expired_token", async () => {
    const { device_secret, login_code } = await start()
    await approveCliLogin(alice.userId, login_code)
    await setExpiry(device_secret, "-1 second")
    await expectPollError(device_secret, "expired_token")
  })

  it("a new start deletes logins that expired long ago", async () => {
    const { device_secret } = await start()
    await setExpiry(device_secret, "-11 minutes")
    await start()
    await expectPollError(device_secret, "invalid_grant")
  })

  it("re-login names the replaced key but leaves it active for mt to revoke", async () => {
    const old = await addApiKey(alice.userId, "old-machine-key")
    const { device_secret, login_code } = await start("laptop", { replaces_key: old.key })
    expect(await getCliLogin(alice.userId, login_code)).toMatchObject({ replacesKeyName: "old-machine-key" })
    await approveCliLogin(alice.userId, login_code)
    const { body } = await poll(device_secret)
    expect(await keyWorks(body.api_key)).toBe(true)
    expect(await keyWorks(old.key)).toBe(true)
    expect(body.replaces_key).toBe(true)
  })

  it("never revokes a replaced key that belongs to another user", async () => {
    const { device_secret, login_code } = await start("laptop", { replaces_key: bob.key })
    expect(await getCliLogin(alice.userId, login_code)).toMatchObject({ replacesKeyName: null })
    await approveCliLogin(alice.userId, login_code)
    const { body } = await poll(device_secret)
    expect(body.user.email).toBe(alice.email)
    expect(await keyWorks(bob.key)).toBe(true)
    // mt revokes the old key only when this is true.
    expect(body.replaces_key).toBe(false)
  })

  it("a login approved by one user cannot be approved, denied or seen by another", async () => {
    const { device_secret, login_code } = await start()
    await approveCliLogin(alice.userId, login_code)
    expect(await getCliLogin(bob.userId, login_code)).toEqual({ state: "used" })
    expect(await approveCliLogin(bob.userId, login_code)).toEqual({ state: "used" })
    expect(await denyCliLogin(bob.userId, login_code)).toEqual({ state: "used" })
    const { body } = await poll(device_secret)
    expect(body.user.email).toBe(alice.email)
  })

  it("cuts a long machine name at start, so the page and the key name match", async () => {
    const { device_secret, login_code } = await start(`${"m".repeat(33)} trail`)
    expect(await getCliLogin(alice.userId, login_code)).toMatchObject({ machineName: "m".repeat(33) })
    await approveCliLogin(alice.userId, login_code)
    const { body } = await poll(device_secret)
    expect(body.key_name).toBe(`mt on ${"m".repeat(33)}`)
    expect(keyNameFor("x".repeat(40))).toBe(`mt on ${"x".repeat(34)}`)
    expect(keyNameFor("x".repeat(40)).length).toBe(40)
  })

  it("shows when the login started and the coarse location from Vercel's geo headers", async () => {
    const res = await startRaw(
      { machine_name: "geo" },
      { "x-real-ip": freshIp(), "x-vercel-ip-city": "S%C3%A3o%20Paulo", "x-vercel-ip-country": "BR" }
    )
    const { device_secret, login_code } = await json<StartBody>(res)
    startedSecrets.push(device_secret)
    const [row] = await getDb()
      .select()
      .from(cliLogins)
      .where(eq(cliLogins.deviceSecretHash, sha256(device_secret)))
    expect(row).toMatchObject({ locationCity: "São Paulo", locationCountry: "BR" })
    await getDb()
      .update(cliLogins)
      .set({ createdAt: sql`now() - interval '125 seconds'` })
      .where(eq(cliLogins.id, row.id))
    const view = await getCliLogin(alice.userId, login_code)
    expect(view).toMatchObject({ state: "pending", location: "São Paulo, BR" })
    expect((view as { startedSecondsAgo: number }).startedSecondsAgo).toBeGreaterThanOrEqual(125)
  })

  it("caps the slow_down interval at 60 seconds", async () => {
    const { device_secret } = await start()
    await getDb()
      .update(cliLogins)
      .set({ pollInterval: 58, lastPolledAt: sql`now()` })
      .where(eq(cliLogins.deviceSecretHash, sha256(device_secret)))
    const body = await expectPollError(device_secret, "slow_down")
    expect(body.error.interval).toBe(60)
  })

  describe("key cap", () => {
    let carol: Awaited<ReturnType<typeof signedInUser>>
    let carolKeys: { key: string }[]

    beforeAll(async () => {
      carol = await signedInUser()
      carolKeys = [carol]
      for (let i = 1; i < 20; i++) carolKeys.push(await addApiKey(carol.userId, `key-${i}`))
    })

    it("at 20 active keys approve is refused and nothing is created", async () => {
      const { device_secret, login_code } = await start()
      expect(await getCliLogin(carol.userId, login_code)).toMatchObject({ atKeyCap: true })
      expect(await approveCliLogin(carol.userId, login_code)).toEqual({ state: "key_limit" })
      await expectPollError(device_secret, "authorization_pending")
    })

    it("counts the replaced key as gone", async () => {
      const replaced = carolKeys[5].key
      const { device_secret, login_code } = await start("laptop", { replaces_key: replaced })
      expect(await getCliLogin(carol.userId, login_code)).toMatchObject({ atKeyCap: false })
      expect(await approveCliLogin(carol.userId, login_code)).toEqual({ state: "approved" })
      const { res, body } = await poll(device_secret)
      expect(res.status).toBe(200)
      // Issuing leaves the old key active; mt revokes it once the new key
      // works, as done here, which brings carol back to 20 keys.
      expect(await keyWorks(replaced)).toBe(true)
      await getDb().execute(sql`update api_keys set revoked_at = now() where hash = ${sha256(replaced)}`)
      carolKeys[5] = { key: body.api_key }
    })

    it("issue re-checks the cap", async () => {
      const { device_secret, login_code } = await start("laptop", { replaces_key: carolKeys[6].key })
      await approveCliLogin(carol.userId, login_code)
      // A key added after approval, and the replaced key revoked elsewhere,
      // leave no room for the new key.
      await getDb().execute(sql`update api_keys set revoked_at = now() where hash = ${sha256(carolKeys[6].key)}`)
      await addApiKey(carol.userId, "late-key")
      await expectPollError(device_secret, "access_denied")
    })
  })

  it("trusts forwarded IP headers only on Vercel", () => {
    const headers = new Headers({ "x-real-ip": "198.18.0.1", "x-forwarded-for": "198.18.0.2" })
    vi.stubEnv("VERCEL", "")
    expect(clientIp(headers)).toBe("direct")
    vi.stubEnv("VERCEL", "1")
    expect(clientIp(headers)).toBe("198.18.0.1")
    expect(clientIp(new Headers({ "x-forwarded-for": "198.18.0.2, 10.0.0.1" }))).toBe("198.18.0.2")
  })

  it("limits starts to 10 per IP in 10 minutes", async () => {
    const ip = freshIp()
    for (let i = 0; i < 10; i++) {
      const res = await startRaw({ machine_name: "limit" }, { "x-real-ip": ip })
      expect(res.status).toBe(200)
      startedSecrets.push((await json<StartBody>(res)).device_secret)
    }
    // The first x-forwarded-for entry is the same client.
    const blocked = await startRaw({ machine_name: "limit" }, { "x-forwarded-for": `${ip}, 10.0.0.1` })
    expectError(blocked, await blocked.json(), 429, "rate_limited")
    const other = await startRaw({ machine_name: "limit" }, { "x-real-ip": freshIp() })
    expect(other.status).toBe(200)
    startedSecrets.push((await json<StartBody>(other)).device_secret)
  })

  it("limits wrong typed codes to 10 per user in 10 minutes", async () => {
    const dave = await signedInUser()
    const { login_code } = await start()
    for (let i = 0; i < 10; i++) {
      expect(await getCliLogin(dave.userId, i % 2 ? "ZZZZ-ZZZZ" : "nonsense")).toEqual({ state: "not_found" })
    }
    expect(await getCliLogin(dave.userId, login_code)).toEqual({ state: "too_many_tries" })
    expect(await approveCliLogin(dave.userId, login_code)).toEqual({ state: "too_many_tries" })
    // Other users are not affected.
    expect(await getCliLogin(alice.userId, login_code)).toMatchObject({ state: "pending" })
  })
})
