import { apiIdHandler, json, readBody } from "@/app/api/v1/_lib/handler"
import { addNote } from "@/lib/tickets/server/tickets"
import { noteCreateSchema } from "@/lib/tickets/validation"

export const POST = apiIdHandler(async ({ request, principal, params }) => {
  const { text } = await readBody(request, noteCreateSchema)
  const note = await addNote(principal.userId, params.id, text, principal.keyName)
  return json({ note }, 201)
})
