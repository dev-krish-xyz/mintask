import { apiIdHandler, json, readBody, readModel } from "@/app/api/v1/_lib/handler"
import { deleteTicket, getTicketDetail, updateTicket } from "@/lib/tickets/server/tickets"
import { ticketPatchSchema } from "@/lib/tickets/validation"

export const GET = apiIdHandler(async ({ principal, params }) =>
  json(await getTicketDetail(principal.userId, params.id))
)

export const PATCH = apiIdHandler(async ({ request, principal, params }) => {
  const model = readModel(request)
  const patch = await readBody(request, ticketPatchSchema)
  return json({
    ticket: await updateTicket(principal.userId, params.id, patch, { model }),
  })
})

export const DELETE = apiIdHandler(async ({ principal, params }) =>
  json({ deleted: await deleteTicket(principal.userId, params.id) })
)
