export const TICKET_STATUSES = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
] as const

export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const OPEN_STATUSES: readonly TicketStatus[] = [
  "todo",
  "in_progress",
  "in_review",
]

export const STATUS_LABELS: Record<TicketStatus, string> = {
  backlog: "Backlog",
  todo: "Todo",
  in_progress: "In progress",
  in_review: "In review",
  done: "Done",
}

export const TICKET_KINDS = ["milestone", "brief", "task", "bug"] as const

export type TicketKind = (typeof TICKET_KINDS)[number]

export const KIND_LABELS: Record<TicketKind, string> = {
  milestone: "Milestone",
  brief: "Brief",
  task: "Task",
  bug: "Bug",
}

/**
 * Accepts `in-progress`, `In Progress`, `in_progress` and similar spellings.
 * Returns null when the value is not a known status.
 */
export function normalizeStatus(value: string): TicketStatus | null {
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, "_")
  return (TICKET_STATUSES as readonly string[]).includes(normalized)
    ? (normalized as TicketStatus)
    : null
}

export function isTicketStatus(value: unknown): value is TicketStatus {
  return (
    typeof value === "string" &&
    (TICKET_STATUSES as readonly string[]).includes(value)
  )
}
