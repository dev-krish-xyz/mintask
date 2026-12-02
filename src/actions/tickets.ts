"use server"

import { auth } from "@clerk/nextjs/server"
import { z } from "zod"

import { isTicketError } from "@/lib/tickets/server/errors"
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from "@/lib/tickets/server/keys"
import { createProject, listProjects } from "@/lib/tickets/server/projects"
import {
  addNote,
  createTicket,
  deleteTicket,
  getTicketDetail,
  listTickets,
  moveTicket,
  updateTicket,
} from "@/lib/tickets/server/tickets"
import type {
  ApiErrorCode,
  ApiKeyDTO,
  ProjectDTO,
  TicketDTO,
  TicketDetailDTO,
  TicketNoteDTO,
} from "@/lib/tickets/types"
import {
  apiKeyCreateSchema,
  noteCreateSchema,
  projectCreateSchema,
  statusSchema,
  ticketCreateSchema,
  ticketListQuerySchema,
  ticketPatchSchema,
} from "@/lib/tickets/validation"

/*
 * Thin server actions over the tickets data layer for the board UI.
 * Every action authenticates with Clerk, validates its input with the shared
 * Zod schemas and returns a result union instead of throwing, so the client
 * can show the spec's copy. Unexpected errors become a generic `internal`.
 */

export type TicketActionError = { code: ApiErrorCode; message: string }

export type TicketActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: TicketActionError }

const addressSchema = z.string().trim().min(1).max(80)
const idSchema = z.string().trim().min(1).max(64)

const moveSchema = z.object({
  ticketId: idSchema,
  status: statusSchema,
  orderedIds: z.array(idSchema).min(1).max(5_000),
})

class Unauthorized extends Error {}

async function requireUserId() {
  const { userId } = await auth()
  if (!userId) throw new Unauthorized()
  return userId
}

function fail<T>(code: ApiErrorCode, message: string): TicketActionResult<T> {
  return { ok: false, error: { code, message } }
}

/**
 * Runs one action body and maps failures. `quiet` skips logging the error
 * object, for actions whose inputs or outputs must never reach the logs.
 */
async function run<T>(
  name: string,
  body: (userId: string) => Promise<T>,
  options: { quiet?: boolean } = {}
): Promise<TicketActionResult<T>> {
  try {
    const userId = await requireUserId()
    return { ok: true, data: await body(userId) }
  } catch (error) {
    if (error instanceof Unauthorized) {
      return fail("unauthorized", "Sign in to continue")
    }
    if (error instanceof z.ZodError) {
      const issue = error.issues[0]
      const path = issue?.path.join(".")
      const message = issue
        ? path
          ? `${path}: ${issue.message}`
          : issue.message
        : "Invalid input"
      return fail("validation_failed", message)
    }
    if (isTicketError(error)) return fail(error.code, error.message)

    if (options.quiet) {
      console.error(`tickets action ${name} failed`)
    } else {
      console.error(`tickets action ${name} failed`, error)
    }
    return fail("internal", "Something went wrong")
  }
}

export async function listProjectsAction(): Promise<
  TicketActionResult<ProjectDTO[]>
> {
  return run("listProjects", (userId) => listProjects(userId))
}

export async function createProjectAction(
  input: z.input<typeof projectCreateSchema>
): Promise<TicketActionResult<ProjectDTO>> {
  return run("createProject", (userId) =>
    createProject(userId, projectCreateSchema.parse(input))
  )
}

export async function listTicketsAction(
  query: z.input<typeof ticketListQuerySchema>
): Promise<TicketActionResult<TicketDTO[]>> {
  return run("listTickets", (userId) =>
    listTickets(userId, ticketListQuerySchema.parse(query))
  )
}

export async function getTicketDetailAction(
  address: string
): Promise<TicketActionResult<TicketDetailDTO>> {
  return run("getTicketDetail", (userId) =>
    getTicketDetail(userId, addressSchema.parse(address))
  )
}

export async function createTicketAction(
  input: z.input<typeof ticketCreateSchema>
): Promise<TicketActionResult<TicketDTO>> {
  return run("createTicket", (userId) =>
    createTicket(userId, ticketCreateSchema.parse(input))
  )
}

export async function updateTicketAction(
  address: string,
  patch: z.input<typeof ticketPatchSchema>
): Promise<TicketActionResult<TicketDTO>> {
  return run("updateTicket", (userId) =>
    updateTicket(
      userId,
      addressSchema.parse(address),
      ticketPatchSchema.parse(patch)
    )
  )
}

/** Returns the deleted ticket's display id, for example `CB-12`. */
export async function deleteTicketAction(
  address: string
): Promise<TicketActionResult<string>> {
  return run("deleteTicket", (userId) =>
    deleteTicket(userId, addressSchema.parse(address))
  )
}

/** Adds a note written in the app, so its author is always `me`. */
export async function addNoteAction(
  address: string,
  input: z.input<typeof noteCreateSchema>
): Promise<TicketActionResult<TicketNoteDTO>> {
  return run("addNote", (userId) => {
    const { text } = noteCreateSchema.parse(input)
    return addNote(userId, addressSchema.parse(address), text, "me")
  })
}

/**
 * Board drag. `orderedIds` is the destination column's full new order in the
 * ticket's project, including the moved ticket.
 */
export async function moveTicketAction(
  ticketId: string,
  status: string,
  orderedIds: string[]
): Promise<TicketActionResult<TicketDTO>> {
  return run("moveTicket", (userId) => {
    const input = moveSchema.parse({ ticketId, status, orderedIds })
    return moveTicket(userId, input.ticketId, input.status, input.orderedIds)
  })
}

/** The full `key` is only in this return value; it is never logged. */
export async function createApiKeyAction(
  input: z.input<typeof apiKeyCreateSchema>
): Promise<TicketActionResult<{ key: string; apiKey: ApiKeyDTO }>> {
  return run(
    "createApiKey",
    (userId) => createApiKey(userId, apiKeyCreateSchema.parse(input)),
    { quiet: true }
  )
}

export async function listApiKeysAction(): Promise<
  TicketActionResult<ApiKeyDTO[]>
> {
  return run("listApiKeys", (userId) => listApiKeys(userId))
}

export async function revokeApiKeyAction(
  id: string
): Promise<TicketActionResult<ApiKeyDTO>> {
  return run("revokeApiKey", (userId) => revokeApiKey(userId, idSchema.parse(id)))
}
