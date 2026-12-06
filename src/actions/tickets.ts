"use server"

import { z } from "zod"

import { requireUserId, UnauthorizedError } from "@/lib/auth/session"
import { isTicketError, safeErrorSummary } from "@/lib/tickets/server/errors"
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from "@/lib/tickets/server/keys"
import {
  createProject,
  deleteProject,
  listProjects,
  listProjectSummaries,
  renameProject,
} from "@/lib/tickets/server/projects"
import {
  addNote,
  createTicket,
  deleteTicket,
  getTicketDetail,
  listBoardTickets,
  moveTicket,
  updateTicket,
} from "@/lib/tickets/server/tickets"
import type {
  ApiErrorCode,
  ApiKeyDTO,
  BoardTicketsDTO,
  ProjectDeleteResultDTO,
  ProjectDTO,
  ProjectSummaryDTO,
  TicketDTO,
  TicketDetailDTO,
  TicketNoteDTO,
} from "@/lib/tickets/types"
import {
  apiKeyCreateSchema,
  noteCreateSchema,
  projectCreateSchema,
  projectKeySchema,
  projectRenameSchema,
  statusSchema,
  ticketCreateSchema,
  ticketPatchSchema,
} from "@/lib/tickets/validation"

/*
 * Thin server actions over the tickets data layer for the board UI.
 * Every action checks the signed-in session, validates its input with the shared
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

function fail<T>(code: ApiErrorCode, message: string): TicketActionResult<T> {
  return { ok: false, error: { code, message } }
}

/**
 * Runs one action body and maps failures. Unexpected errors are logged as a
 * `safeErrorSummary` only: their messages can carry SQL params (titles,
 * bodies, key hashes), so they never reach the logs.
 */
async function run<T>(
  name: string,
  body: (userId: string) => Promise<T>
): Promise<TicketActionResult<T>> {
  try {
    const userId = await requireUserId()
    return { ok: true, data: await body(userId) }
  } catch (error) {
    if (error instanceof UnauthorizedError) {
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

    console.error(`tickets action ${name} failed: ${safeErrorSummary(error)}`)
    return fail("internal", "Something went wrong")
  }
}

export async function listProjectsAction(): Promise<
  TicketActionResult<ProjectDTO[]>
> {
  return run("listProjects", (userId) => listProjects(userId))
}

/** Projects with their summaries, most recent activity first. */
export async function listProjectSummariesAction(): Promise<
  TicketActionResult<ProjectSummaryDTO[]>
> {
  return run("listProjectSummaries", (userId) => listProjectSummaries(userId))
}

export async function createProjectAction(
  input: z.input<typeof projectCreateSchema>
): Promise<TicketActionResult<ProjectDTO>> {
  return run("createProject", (userId) =>
    createProject(userId, projectCreateSchema.parse(input))
  )
}

/** Changes the project's name; its key never changes. */
export async function renameProjectAction(
  key: string,
  input: z.input<typeof projectRenameSchema>
): Promise<TicketActionResult<ProjectDTO>> {
  return run("renameProject", (userId) =>
    renameProject(
      userId,
      projectKeySchema.parse(key),
      projectRenameSchema.parse(input)
    )
  )
}

/** Deletes the project with its tickets and notes; returns what went. */
export async function deleteProjectAction(
  key: string
): Promise<TicketActionResult<ProjectDeleteResultDTO>> {
  return run("deleteProject", (userId) =>
    deleteProject(userId, projectKeySchema.parse(key), { via: "action" })
  )
}

/** The board's load: one project's tickets and its live-updates version. */
export async function listBoardTicketsAction(
  project: string
): Promise<TicketActionResult<BoardTicketsDTO>> {
  // Returns full ticket data, so it checks the session in the database like
  // every other action. It runs only when the project's version moves.
  return run("listBoardTickets", (userId) =>
    listBoardTickets(userId, projectKeySchema.parse(project))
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
  return run("createApiKey", (userId) =>
    createApiKey(userId, apiKeyCreateSchema.parse(input))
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
