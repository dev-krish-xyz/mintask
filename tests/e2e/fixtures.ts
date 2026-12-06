import { createHash, randomBytes, randomInt } from "node:crypto"

import { neon } from "@neondatabase/serverless"
import { test as base, expect, type APIRequestContext } from "@playwright/test"

/*
 * Browser tests run as the local dev user (DEV_AUTH_USER_ID), a real account.
 * To stay isolated and parallel-safe:
 * - each worker adds a temporary API key for that user and removes it after;
 * - each test gets its own project with a random key, named with the
 *   E2E_PREFIX marker, created through the public API and deleted after.
 * Rows left by a killed run are swept by `global-setup.ts`.
 */

export const E2E_PREFIX = "[e2e]"

export type SeedTicket = {
  ref: string
  title: string
  kind?: "task" | "bug" | "milestone"
  status?: "backlog" | "todo" | "in_progress" | "in_review" | "done"
  milestone?: string
  parent?: string
  sort_order?: number
  blocked_by?: string[]
}

export type TestProject = { key: string; name: string }

type WorkerFixtures = { api: APIRequestContext }
type TestFixtures = {
  /** Creates a fresh project (optionally with tickets) that is deleted after the test. */
  makeProject: (tickets?: SeedTicket[]) => Promise<TestProject>
}

function sql() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set; run through `npm run test:e2e`.")
  return neon(url)
}

export function devUserId() {
  const id = process.env.DEV_AUTH_USER_ID?.trim()
  if (!id) throw new Error("DEV_AUTH_USER_ID is not set; run through `npm run test:e2e`.")
  return id
}

function randomKey() {
  return Array.from({ length: 6 }, () => String.fromCharCode(65 + randomInt(26))).join("")
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  api: [
    // The fixture callback is named `provide`, not `use`, so the React hooks lint rule leaves it alone.
    async ({ playwright }, provide, workerInfo) => {
      const key = `mt_${randomBytes(32).toString("base64url")}`
      const db = sql()
      const [row] = await db`
        insert into api_keys (user_id, name, prefix, hash)
        values (${devUserId()}, ${`e2e worker ${workerInfo.workerIndex}`}, ${key.slice(0, 8)},
                ${createHash("sha256").update(key).digest("hex")})
        returning id`
      const api = await playwright.request.newContext({
        baseURL: process.env.E2E_BASE_URL,
        extraHTTPHeaders: { authorization: `Bearer ${key}` },
      })
      try {
        await provide(api)
      } finally {
        await api.dispose()
        await db`delete from api_keys where id = ${row.id}`
      }
    },
    { scope: "worker" },
  ],

  makeProject: async ({ api }, provide, testInfo) => {
    const made: string[] = []
    await provide(async (tickets = []) => {
      let key = ""
      let name = ""
      for (let attempt = 0; attempt < 5 && !key; attempt++) {
        const candidate = randomKey()
        // The key makes the name unique too, so parallel runs of one test never share a card name.
        const candidateName = `${E2E_PREFIX} ${candidate} ${testInfo.title}`.slice(0, 80)
        const res = await api.post("/api/v1/projects", { data: { key: candidate, name: candidateName } })
        if (res.ok()) [key, name] = [candidate, candidateName]
        else if (res.status() !== 409) throw new Error(`create project: ${res.status()} ${await res.text()}`)
      }
      expect(key, "a free project key").not.toBe("")
      made.push(key)
      if (tickets.length > 0) {
        const res = await api.post("/api/v1/tickets/import", { data: { project: key, tickets } })
        expect(res.ok(), `import: ${await res.text()}`).toBe(true)
      }
      return { key, name }
    })
    for (const key of made) {
      await api.delete(`/api/v1/projects/${key}`, { headers: { "x-confirm-project": key } })
    }
  },
})

export { expect }
