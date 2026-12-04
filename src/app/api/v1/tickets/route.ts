import { apiHandler, json, readBody, validate } from "@/app/api/v1/_lib/handler"
import { createTicket, listTickets } from "@/lib/tickets/server/tickets"
import { ticketCreateSchema, ticketListQuerySchema } from "@/lib/tickets/validation"

export const GET = apiHandler(async ({ request, principal }) => {
  const params = new URL(request.url).searchParams
  const query = validate(ticketListQuerySchema, Object.fromEntries(params))
  return json({ tickets: await listTickets(principal.userId, query) })
})

export const POST = apiHandler(async ({ request, principal }) => {
  const input = await readBody(request, ticketCreateSchema)
  return json({ ticket: await createTicket(principal.userId, input) }, 201)
})
