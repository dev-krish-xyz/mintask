import { sql } from "drizzle-orm"

import { json } from "@/app/api/v1/_lib/handler"
import { getDb } from "@/db"
import { safeErrorSummary } from "@/lib/tickets/server/errors"

/*
 * GET /api/health (public): whether the server and its database answer, for
 * `mt status` and signed-out smoke checks. The body is only `{"ok":true}` or
 * `{"ok":false}`: the reason goes to the server log, never to the caller.
 */

// Never prerendered or cached by Next.js: each server instance answers from
// its own database check, kept in memory for CACHE_MS (see below).
export const dynamic = "force-dynamic"

/** Long enough for a database waking from scale-to-zero, short for a probe. */
const TIMEOUT_MS = 5_000

/**
 * How long one instance reuses a database check's result, success or failure,
 * so a burst of probes costs one query per instance rather than one each.
 */
const CACHE_MS = 10_000

let cached: { ok: boolean; at: number } | null = null
/** The check now running; concurrent requests wait on it instead of starting their own. */
let inFlight: Promise<boolean> | null = null

async function checkDatabase() {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      getDb().execute(sql`select 1`),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`no answer within ${TIMEOUT_MS} ms`)),
          TIMEOUT_MS
        )
      }),
    ])
    return true
  } catch (error) {
    console.error(`[api/health] database check failed: ${safeErrorSummary(error)}`)
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** The cached result while fresh, else the running check, else a new one. */
function databaseOk() {
  if (cached && Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.ok)
  inFlight ??= checkDatabase().then((ok) => {
    cached = { ok, at: Date.now() }
    inFlight = null
    return ok
  })
  return inFlight
}

export async function GET() {
  return (await databaseOk()) ? json({ ok: true }) : json({ ok: false }, 503)
}
