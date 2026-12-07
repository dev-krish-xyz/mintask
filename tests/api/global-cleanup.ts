import { randomBytes } from "node:crypto"

import { neon, neonConfig } from "@neondatabase/serverless"
import type { TestProject } from "vitest/node"

import { retryingFetch } from "../../src/db/retrying-fetch"
import { TEST_USER_PREFIX } from "../test-user-id"

// Same network-blip retry as the app's shared client (src/db/index.ts).
neonConfig.fetchFunction = retryingFetch

/*
 * Vitest globalSetup safety net for the API and CLI suites. Per-file
 * `cleanupUsers` covers the normal path; this covers runs that were killed,
 * timed out, or failed in a hook so rows never survive.
 *
 * Test users are never real accounts: their ids start with `test_`, which no
 * real user id (Clerk `user_...` or Better Auth ids) starts with. Every
 * statement matches on a `test_` prefix, nothing else.
 *
 * - setup: picks a run id, handed to tests through `inject("testRunId")`, so
 *   `testUserId()` makes ids like `test_<run id>_<uuid>`. Then sweeps rows
 *   left by earlier crashed runs (older than 10 minutes, so a suite running
 *   in parallel in another terminal is not disturbed).
 * - teardown: sweeps every row whose user id carries this run's id, and only
 *   those, so a parallel run's rows are never touched.
 */

async function sweep(prefix: string, before?: Date) {
  const url = process.env.DATABASE_URL
  if (!url) return
  const sql = neon(url)
  const cutoff = before ?? new Date(8.64e15)
  // Projects cascade to tickets and ticket_notes; workspaces cascade to
  // tasks/subtasks; auth_users cascades to auth_sessions/auth_accounts.
  // api_keys, cli_logins, the per-user limit counters and the user_id text
  // columns have no FK, so they are explicit. Pending cli_logins and per-IP
  // counters have no user; the start endpoint deletes them once expired.
  await sql.transaction([
    sql`delete from cli_logins where starts_with(user_id, ${prefix}) and created_at < ${cutoff}`,
    sql`delete from limit_counters where starts_with(key, ${`code-miss:${prefix}`}) and window_start < ${cutoff}`,
    sql`delete from api_keys where starts_with(user_id, ${prefix}) and created_at < ${cutoff}`,
    sql`delete from tickets where starts_with(user_id, ${prefix}) and created_at < ${cutoff}`,
    sql`delete from projects where starts_with(user_id, ${prefix}) and created_at < ${cutoff}`,
    sql`delete from workspaces where starts_with(user_id, ${prefix}) and created_at < ${cutoff}`,
    sql`delete from auth_users where starts_with(id, ${prefix}) and created_at < ${cutoff}`,
  ])
}

/** Removes test rows older than 10 minutes (left by crashed runs). */
export async function sweepStale() {
  const url = process.env.DATABASE_URL
  if (!url) return false
  // Use the database clock so local clock skew cannot matter.
  const [row] = await neon(url)`select now() as now`
  const now = new Date(row.now as string)
  await sweep(TEST_USER_PREFIX, new Date(now.getTime() - 10 * 60_000))
  return true
}

export default async function setup(project: TestProject) {
  const runId = randomBytes(6).toString("hex")
  project.provide("testRunId", runId)
  if (!(await sweepStale())) return
  return async () => {
    await sweep(`${TEST_USER_PREFIX}${runId}_`)
  }
}
