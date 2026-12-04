import { neon } from "@neondatabase/serverless"

/*
 * Vitest globalSetup safety net for the API and CLI suites. Per-file
 * `cleanupUsers` covers the normal path; this covers runs that were killed,
 * timed out, or failed in a hook so rows never survive.
 *
 * Test users are never real accounts: their ids are `test_<uuid>`, which no
 * real user id (Clerk `user_...` or Better Auth ids) starts with. Every
 * statement matches on `starts_with(user_id, 'test_')`, nothing else.
 *
 * - setup: sweep rows left by earlier crashed runs (older than 10 minutes, so
 *   a suite running in parallel in another terminal is not disturbed).
 * - teardown: sweep everything with the prefix created since this run began.
 */

const PREFIX = "test_"

async function sweep(cutoff: { before?: Date; since?: Date }) {
  const url = process.env.DATABASE_URL
  if (!url) return
  const sql = neon(url)
  const before = cutoff.before ?? new Date(8.64e15)
  const since = cutoff.since ?? new Date(0)
  // Projects cascade to tickets and ticket_notes; workspaces cascade to
  // tasks/subtasks; auth_users cascades to auth_sessions/auth_accounts.
  // api_keys and the user_id text columns have no FK, so they are explicit.
  await sql.transaction([
    sql`delete from api_keys where starts_with(user_id, ${PREFIX}) and created_at < ${before} and created_at >= ${since}`,
    sql`delete from tickets where starts_with(user_id, ${PREFIX}) and created_at < ${before} and created_at >= ${since}`,
    sql`delete from projects where starts_with(user_id, ${PREFIX}) and created_at < ${before} and created_at >= ${since}`,
    sql`delete from workspaces where starts_with(user_id, ${PREFIX}) and created_at < ${before} and created_at >= ${since}`,
    sql`delete from auth_users where starts_with(id, ${PREFIX}) and created_at < ${before} and created_at >= ${since}`,
  ])
}

/** Removes test rows older than 10 minutes (left by crashed runs). Returns the DB clock. */
export async function sweepStale() {
  const url = process.env.DATABASE_URL
  if (!url) return null
  // Use the database clock for both cutoffs so local clock skew cannot matter.
  const [row] = await neon(url)`select now() as now`
  const start = new Date(row.now as string)
  await sweep({ before: new Date(start.getTime() - 10 * 60_000) })
  return start
}

export default async function setup() {
  const start = await sweepStale()
  if (!start) return
  return async () => {
    await sweep({ since: new Date(start.getTime() - 5_000) })
  }
}
