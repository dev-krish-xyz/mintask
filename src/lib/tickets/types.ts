import type {
  TicketKind,
  TicketPriority,
  TicketStatus,
} from "@/lib/tickets/status"

/*
 * Wire types shared by the JSON API, the server actions and the board UI.
 * Field names are snake_case because that is what the API and `mt` speak.
 * Timestamps are ISO 8601 strings.
 */

export type ProjectDTO = {
  id: string
  key: string
  name: string
  created_at: string
}

/** One milestone in a project summary's `milestones` list. */
export type ProjectMilestoneDTO = {
  key: string
  ref: string | null
  /** The milestone's name (its ref, else its label): the board's `?milestone=` value. */
  name: string | null
  title: string
  status: TicketStatus
  /** Its direct children: done out of all. */
  progress: { done: number; total: number }
}

/**
 * A project with its progress at a glance, as `GET /projects` lists it.
 * Counts cover every ticket in the project, milestones included.
 */
export type ProjectSummaryDTO = ProjectDTO & {
  counts: Record<TicketStatus, number>
  total: number
  done: number
  /** The earliest milestone by ref order that is not done, or null. */
  current_milestone: {
    key: string
    ref: string | null
    title: string
    /** Its direct children: done out of all. */
    progress: { done: number; total: number }
  } | null
  /** Every milestone, done ones included, in milestone order; [] when none. */
  milestones: ProjectMilestoneDTO[]
  /** Latest ticket update, or the project's creation time without tickets. */
  last_activity_at: string
  /** Distinct AI models seen on the project's tickets, sorted. */
  models: string[]
}

/**
 * The board's load of one project (app only, not the v1 API): its tickets and
 * the project's live-updates version (decimal string) they are at least as
 * new as.
 */
export type BoardTicketsDTO = {
  /** The project row the list belongs to; a re-created project has a new id. */
  projectId: string
  version: string
  tickets: TicketDTO[]
}

/** What `DELETE /projects/:key` removed: the project key and its ticket count. */
export type ProjectDeleteResultDTO = {
  deleted: string
  tickets: number
}

export type TicketDTO = {
  id: string
  /** Display id, for example `CB-12`. */
  key: string
  project: string
  number: number
  ref: string | null
  kind: TicketKind
  title: string
  body: string | null
  status: TicketStatus
  /** Null means no priority. */
  priority: TicketPriority | null
  /** Calendar date as `YYYY-MM-DD`, or null. */
  due_date: string | null
  milestone: string | null
  parent_id: string | null
  /** Display id of the parent, for example `CB-3`, or null. */
  parent: string | null
  /** Display ids of the tickets this one waits on, by number; [] when none. */
  blocked_by: string[]
  /** True while at least one blocker is not in review or done. */
  blocked: boolean
  brief_path: string | null
  pr_url: string | null
  /** AI model of the latest change that named one, for example `claude-opus-5-5`. */
  model: string | null
  /** Every AI model that changed the ticket or wrote a note on it, first seen first. */
  models: string[]
  sort_order: number
  created_at: string
  updated_at: string
  done_at: string | null
  /** Children done out of all children. Set on milestone tickets only. */
  progress: { done: number; total: number } | null
  /** Direct children of any status, on every kind of ticket. */
  child_count: number
  note_count: number
}

export type TicketNoteDTO = {
  id: string
  /** `me` for notes written in the app, otherwise the API key's name. */
  author: string
  text: string
  /** AI model that wrote the note, or null. */
  model: string | null
  created_at: string
}

export type TicketDetailDTO = {
  ticket: TicketDTO
  parent: TicketDTO | null
  children: TicketDTO[]
  /** Tickets this one waits on, in list order. */
  blockers: TicketDTO[]
  /** Tickets that wait on this one, in list order. */
  blocks: TicketDTO[]
  notes: TicketNoteDTO[]
}

export type ApiKeyDTO = {
  id: string
  name: string
  /** First 8 characters of the key, for example `mt_Ab12C`. */
  prefix: string
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

export type ImportAction = "created" | "updated" | "unchanged"

export type ImportResultDTO = {
  dry_run: boolean
  created: number
  updated: number
  unchanged: number
  /** One entry per ref in the payload, in payload order. */
  results: { ref: string; key: string | null; action: ImportAction }[]
}

export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "not_found"
  | "conflict"
  | "validation_failed"
  | "payload_too_large"
  | "confirmation_required"
  | "rate_limited"
  | "internal"

export type ApiErrorBody = {
  error: { code: ApiErrorCode; message: string }
}
