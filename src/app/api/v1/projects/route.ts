import { apiHandler, json, readBody } from "@/app/api/v1/_lib/handler"
import {
  createProject,
  listProjectSummaries,
} from "@/lib/tickets/server/projects"
import { projectCreateSchema } from "@/lib/tickets/validation"

export const GET = apiHandler(async ({ principal }) =>
  json({ projects: await listProjectSummaries(principal.userId) })
)

export const POST = apiHandler(async ({ request, principal }) => {
  const input = await readBody(request, projectCreateSchema)
  return json({ project: await createProject(principal.userId, input) }, 201)
})
