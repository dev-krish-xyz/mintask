import { eq, sql } from "drizzle-orm"

import { getDb } from "@/db"
import { projects } from "@/db/schema"

/*
 * Per-project version for live board updates (AGI-18). Every write that
 * changes what a project's board shows bumps it by 1 in the same atomic unit
 * as the write: neon-http has no interactive transactions, so the bump goes
 * into the same `db.batch` (which runs as one transaction) or, for raw SQL
 * writes, into the same statement via `VERSION_BUMP`. A failed write rolls
 * the bump back with it.
 */

/** The bump as a query, for the same `db.batch` as the write. */
export function bumpProjectVersion(projectId: string) {
  return getDb()
    .update(projects)
    .set({ version: sql`${projects.version} + 1` })
    .where(eq(projects.id, projectId))
}

/**
 * The bump as a SET assignment, for a statement that already updates the
 * project row (`update projects set ..., ${VERSION_BUMP}`).
 */
export const VERSION_BUMP = sql`version = version + 1`
