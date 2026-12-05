import type { apiKeys, projects, ticketNotes, tickets } from "@/db/schema"
import { isBlocked } from "@/lib/tickets/blockers"
import { formatTicketId } from "@/lib/tickets/ids"
import type { TicketStatus } from "@/lib/tickets/status"
import type {
  ApiKeyDTO,
  ProjectDTO,
  TicketDTO,
  TicketNoteDTO,
} from "@/lib/tickets/types"

export type ProjectRow = typeof projects.$inferSelect
export type TicketRow = typeof tickets.$inferSelect
export type TicketNoteRow = typeof ticketNotes.$inferSelect
export type ApiKeyRow = typeof apiKeys.$inferSelect

/** A ticket row plus what its DTO needs from other rows. */
export type TicketRecord = {
  ticket: TicketRow
  projectKey: string
  /** Number of the parent ticket (always in the same project), or null. */
  parentNumber: number | null
  /** Direct children, and how many of them are done. */
  childCount: number
  childDoneCount: number
  noteCount: number
  /** Tickets this one waits on (always in the same project), by number. */
  blockers: { number: number; status: TicketStatus }[]
}

const iso = (value: Date) => value.toISOString()
const isoOrNull = (value: Date | null) => (value ? value.toISOString() : null)

export function toProjectDTO(row: ProjectRow): ProjectDTO {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    created_at: iso(row.createdAt),
  }
}

/** `progress` is set on milestones only; `child_count` on every ticket. */
export function toTicketDTO(record: TicketRecord): TicketDTO {
  const { ticket, projectKey, parentNumber } = record
  return {
    id: ticket.id,
    key: formatTicketId(projectKey, ticket.number),
    project: projectKey,
    number: ticket.number,
    ref: ticket.ref,
    kind: ticket.kind,
    title: ticket.title,
    body: ticket.body,
    status: ticket.status,
    priority: ticket.priority,
    due_date: ticket.dueDate,
    milestone: ticket.milestone,
    parent_id: ticket.parentId,
    parent:
      parentNumber === null ? null : formatTicketId(projectKey, parentNumber),
    blocked_by: record.blockers.map((b) => formatTicketId(projectKey, b.number)),
    blocked: isBlocked(record.blockers.map((b) => b.status)),
    brief_path: ticket.briefPath,
    pr_url: ticket.prUrl,
    model: ticket.model,
    models: ticket.models ?? [],
    sort_order: ticket.sortOrder,
    created_at: iso(ticket.createdAt),
    updated_at: iso(ticket.updatedAt),
    done_at: isoOrNull(ticket.doneAt),
    progress:
      ticket.kind === "milestone"
        ? { done: record.childDoneCount, total: record.childCount }
        : null,
    child_count: record.childCount,
    note_count: record.noteCount,
  }
}

export function toTicketNoteDTO(row: TicketNoteRow): TicketNoteDTO {
  return {
    id: row.id,
    author: row.author,
    text: row.text,
    model: row.model,
    created_at: iso(row.createdAt),
  }
}

/** Never includes the hash. */
export function toApiKeyDTO(row: ApiKeyRow): ApiKeyDTO {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    last_used_at: isoOrNull(row.lastUsedAt),
    revoked_at: isoOrNull(row.revokedAt),
    created_at: iso(row.createdAt),
  }
}
