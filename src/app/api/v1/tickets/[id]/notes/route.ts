import { apiIdHandler, json, readBody, readModel } from "@/app/api/v1/_lib/handler"
import { addNote } from "@/lib/tickets/server/tickets"
import { noteCreateSchema } from "@/lib/tickets/validation"

export const POST = apiIdHandler(async ({ request, principal, params }) => {
  const model = readModel(request)
  const { text } = await readBody(request, noteCreateSchema)
  const note = await addNote(principal.userId, params.id, text, principal.keyName, {
    model,
  })
  return json({ note }, 201)
})
