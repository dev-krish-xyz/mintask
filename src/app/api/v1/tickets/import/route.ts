import {
  apiHandler,
  IMPORT_MAX_BODY_BYTES,
  json,
  readBody,
  readModel,
} from "@/app/api/v1/_lib/handler"
import { validationFailed } from "@/lib/tickets/server/errors"
import { importTickets } from "@/lib/tickets/server/import"
import { importSchema } from "@/lib/tickets/validation"

/** `?dry_run=1` or `?dry_run=true`; absent, `0` or `false` writes for real. */
function parseDryRun(value: string | null) {
  if (value === null || value === "" || value === "0" || value === "false") return false
  if (value === "1" || value === "true") return true
  throw validationFailed("dry_run: use 1, true, 0 or false")
}

export const POST = apiHandler(async ({ request, principal }) => {
  const dryRun = parseDryRun(new URL(request.url).searchParams.get("dry_run"))
  const model = readModel(request)
  const input = await readBody(request, importSchema, {
    maxBytes: IMPORT_MAX_BODY_BYTES,
  })
  return json(await importTickets(principal.userId, input, { dryRun, model }))
})
