import { apiHandler } from "@/app/api/v1/_lib/handler"
import { revokeApiKey } from "@/lib/tickets/server/keys"

/*
 * DELETE /api/v1/me/key: revokes the key that makes the call (`mt logout`).
 * Any later request with it gets 401.
 */
export const DELETE = apiHandler(async ({ principal }) => {
  await revokeApiKey(principal.userId, principal.keyId)
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } })
})
