import { apiIdHandler, json, readBody, validate } from "@/app/api/v1/_lib/handler"
import { TicketError } from "@/lib/tickets/server/errors"
import { deleteProject, renameProject } from "@/lib/tickets/server/projects"
import { projectKeySchema, projectRenameSchema } from "@/lib/tickets/validation"

// The segment is `[id]` so the shared `apiIdHandler` fits; here it holds the
// project key (for example `CB`), matched without regard to case. Keys are
// validated like the server actions do: an invalid one is `422`.

export const PATCH = apiIdHandler(async ({ request, principal, params }) => {
  const key = validate(projectKeySchema, params.id)
  const input = await readBody(request, projectRenameSchema)
  return json({ project: await renameProject(principal.userId, key, input) })
})

/**
 * Deleting fails closed: the caller must repeat the key in
 * `X-Confirm-Project` (matched without regard to case), or gets
 * `428 confirmation_required` and nothing is deleted.
 */
export const DELETE = apiIdHandler(async ({ request, principal, params }) => {
  const key = validate(projectKeySchema, params.id)
  const confirm = request.headers.get("x-confirm-project")?.trim().toUpperCase()
  if (confirm !== key) {
    throw new TicketError(
      "confirmation_required",
      428,
      `Send the header X-Confirm-Project: ${key} to delete this project`
    )
  }
  return json(
    await deleteProject(principal.userId, key, { via: "api", apiKeyId: principal.keyId })
  )
})
