import { sql } from "drizzle-orm"

import { json } from "@/app/api/v1/_lib/handler"
import { getDb } from "@/db"
import { safeErrorSummary } from "@/lib/tickets/server/errors"

/*
 * GET /api/health (public): whether the server and its database answer, for
 * `mt status` and signed-out smoke checks. The body is only `{"ok":true}` or
 * `{"ok":false}`: the reason goes to the server log, never to the caller.
 */

// Every request runs the check; a cached or prerendered answer would lie.
export const dynamic = "force-dynamic"

/** Long enough for a database waking from scale-to-zero, short for a probe. */
const TIMEOUT_MS = 5_000

export async function GET() {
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
    return json({ ok: true })
  } catch (error) {
    console.error(`[api/health] database check failed: ${safeErrorSummary(error)}`)
    return json({ ok: false }, 503)
  } finally {
    clearTimeout(timer)
  }
}
