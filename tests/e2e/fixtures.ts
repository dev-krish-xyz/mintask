import { createHash, randomBytes, randomInt } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { neon, neonConfig } from "@neondatabase/serverless"
import { test as base, expect, type APIRequestContext } from "@playwright/test"
import { retryingFetch } from "../../src/db/retrying-fetch"

// Same network-blip retry as the app's shared client (src/db/index.ts).
neonConfig.fetchFunction = retryingFetch

/*
 * Browser tests run as the local dev user (DEV_AUTH_USER_ID), a real account.
 * To stay isolated and parallel-safe:
 * - each worker adds a temporary API key for that user and removes it after;
 * - each test gets its own project with a random key, named with the
 *   E2E_PREFIX marker, created through the public API and deleted after.
 * Rows left by a killed run are swept by `global-setup.ts`.
 * Every test also fails if any page logged a console error or threw.
 */

export const E2E_PREFIX = "[e2e]"

export type TicketStatus = "backlog" | "todo" | "in_progress" | "in_review" | "done"

export type SeedTicket = {
  ref: string
  title: string
  kind?: "task" | "bug" | "milestone" | "brief"
  status?: TicketStatus
  priority?: "low" | "medium" | "high"
  /** YYYY-MM-DD. */
  due_date?: string
  body?: string
  milestone?: string
  parent?: string
  sort_order?: number
  blocked_by?: string[]
  /**
   * AI models recorded on the ticket, in order (the last is its current
   * model), as if each wrote it through the API's `X-Mintask-Model` header.
   */
  models?: string[]
}

export type TestProject = { key: string; name: string }

type WorkerFixtures = { api: APIRequestContext }
type TestFixtures = {
  /** Creates a fresh project (optionally with tickets) that is deleted after the test. */
  makeProject: (tickets?: SeedTicket[]) => Promise<TestProject>
  /** Changes a seeded ticket's status through the API, as `mt move` does. */
  moveTicket: (project: TestProject, ref: string, status: TicketStatus) => Promise<void>
  /**
   * Starts a browser login as `mt login` does, for a machine named with the
   * E2E_PREFIX marker. The login and any key issued for it are deleted after.
   */
  startLogin: (options?: { replacesKey?: string }) => Promise<StartedLogin>
  /** Auto: fails the test if any page logged a console error or threw. */
  failOnConsoleErrors: void
}

export type StartedLogin = {
  device_secret: string
  /** `ABCD-EFGH`. */
  login_code: string
  machineName: string
}

export function sql() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set; run through `npm run test:e2e`.")
  return neon(url)
}

export function devUserId() {
  const id = process.env.DEV_AUTH_USER_ID?.trim()
  if (!id) throw new Error("DEV_AUTH_USER_ID is not set; run through `npm run test:e2e`.")
  return id
}

// One lock for this machine, so runs on other ports (worktrees) wait too:
// they all share the one dev user.
const LIMITS_LOCK = path.join(os.tmpdir(), "mintask-e2e-dev-user-limits.lock")

/** True when the lock's holder is gone: its process died, or it never wrote its pid. */
function limitsLockIsStale() {
  try {
    const pid = Number(fs.readFileSync(path.join(LIMITS_LOCK, "pid"), "utf8"))
    process.kill(pid, 0)
    return false
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === "ESRCH") return true
    if (code === "ENOENT") {
      // Between mkdir and the pid write, or a holder killed right there.
      const made = fs.statSync(LIMITS_LOCK, { throwIfNoEntry: false })
      return made !== undefined && Date.now() - made.mtimeMs > 30_000
    }
    return false
  }
}

/**
 * Holds the dev user's per-user limits (wrong-code tries, the 20-key cap) for
 * one test file at a time, across workers and runs. `--repeat-each` and
 * parallel workers would otherwise run two such files at once, and one
 * file's filler keys or wrong codes would trip the other. Call it in
 * `beforeAll` and call the returned release in `afterAll`.
 */
export async function lockDevUserLimits(waitMs: number): Promise<() => void> {
  const deadline = Date.now() + waitMs
  for (;;) {
    try {
      fs.mkdirSync(LIMITS_LOCK)
      fs.writeFileSync(path.join(LIMITS_LOCK, "pid"), String(process.pid))
      return () => fs.rmSync(LIMITS_LOCK, { recursive: true, force: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    }
    if (limitsLockIsStale()) {
      fs.rmSync(LIMITS_LOCK, { recursive: true, force: true })
      continue
    }
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${LIMITS_LOCK}`)
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
}

function randomKey() {
  return Array.from({ length: 6 }, () => String.fromCharCode(65 + randomInt(26))).join("")
}

/** The API path of a ticket addressed by ref (`KEY:ref`). */
function ticketPath(projectKey: string, ref: string) {
  return `/api/v1/tickets/${encodeURIComponent(`${projectKey}:${ref}`)}`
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

  failOnConsoleErrors: [
    async ({ context }, provide) => {
      const errors: string[] = []
      context.on("console", (message) => {
        if (message.type() !== "error") return
        const { url, lineNumber } = message.location()
        errors.push(`console.error: ${message.text()}${url ? ` (${url}:${lineNumber})` : ""}`)
      })
      context.on("weberror", (error) => errors.push(`page error: ${error.error().message}`))
      await provide()
      expect(errors, "console errors or uncaught page errors").toEqual([])
    },
    { auto: true },
  ],

  makeProject: async ({ api, context }, provide, testInfo) => {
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
        // The import API takes no models; they are recorded below.
        const payload = tickets.map((ticket) => {
          const fields: Omit<SeedTicket, "models"> & { models?: string[] } = { ...ticket }
          delete fields.models
          return fields
        })
        const res = await api.post("/api/v1/tickets/import", { data: { project: key, tickets: payload } })
        expect(res.ok(), `import: ${await res.text()}`).toBe(true)
        // The API records a model per write, so each one is a no-op title write under its header.
        for (const ticket of tickets) {
          for (const model of ticket.models ?? []) {
            const write = await api.patch(ticketPath(key, ticket.ref), {
              data: { title: ticket.title },
              headers: { "x-mintask-model": model },
            })
            expect(write.ok(), `record model ${model} on ${ticket.ref}: ${await write.text()}`).toBe(true)
          }
        }
      }
      return { key, name }
    })
    // Close the pages first: an open project page keeps polling its live
    // updates and would log a 404 once its project is gone.
    for (const page of context.pages()) await page.close()
    for (const key of made) {
      await api.delete(`/api/v1/projects/${key}`, { headers: { "x-confirm-project": key } })
    }
  },

  startLogin: async ({ request }, provide) => {
    const started: StartedLogin[] = []
    await provide(async ({ replacesKey } = {}) => {
      const machineName = `${E2E_PREFIX} ${randomKey()}`
      const res = await request.post("/api/v1/cli-login", {
        data: { machine_name: machineName, ...(replacesKey ? { replaces_key: replacesKey } : {}) },
      })
      expect(res.ok(), `start login: ${await res.text()}`).toBe(true)
      const login = { ...((await res.json()) as Omit<StartedLogin, "machineName">), machineName }
      started.push(login)
      return login
    })
    const db = sql()
    for (const login of started) {
      const hash = createHash("sha256").update(login.device_secret).digest("hex")
      await db.transaction([
        db`delete from cli_logins where device_secret_hash = ${hash}`,
        db`delete from api_keys where user_id = ${devUserId()}
           and name = ${`mt on ${login.machineName}`}`,
      ])
    }
  },

  moveTicket: async ({ api }, provide) => {
    await provide(async (project, ref, status) => {
      const res = await api.patch(ticketPath(project.key, ref), { data: { status } })
      expect(res.ok(), `move ${ref} to ${status}: ${await res.text()}`).toBe(true)
    })
  },
})

export { expect }
