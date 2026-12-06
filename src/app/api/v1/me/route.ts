import { and, eq, isNull } from "drizzle-orm"

import { apiHandler, json } from "@/app/api/v1/_lib/handler"
import { getDb } from "@/db"
import { apiKeys, authUsers } from "@/db/schema"
import { TicketError } from "@/lib/tickets/server/errors"

/*
 * GET /api/v1/me: who the calling key belongs to, and which key it is, so the
 * `mt` CLI can show "Logged in to <server> as <email> (<key name>)".
 * A key whose user has no account row (the local dev sign-in skip) is still a
 * valid key everywhere else, so it gets `null` name and email, not a 401.
 */
export const GET = apiHandler(async ({ principal }) => {
  const [row] = await getDb()
    .select({
      name: authUsers.name,
      email: authUsers.email,
      keyName: apiKeys.name,
      keyCreatedAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .leftJoin(authUsers, eq(authUsers.id, apiKeys.userId))
    .where(and(eq(apiKeys.id, principal.keyId), isNull(apiKeys.revokedAt)))
    .limit(1)
  // Revoked since it was checked.
  if (!row) {
    throw new TicketError("unauthorized", 401, "Missing, unknown or revoked API key")
  }
  return json({
    user: { name: row.name ?? null, email: row.email ?? null },
    key: { name: row.keyName, created_at: row.keyCreatedAt.toISOString() },
  })
})
