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

/** Work order: work in flight first, finished work last. */
export const STATUS_RANK: Record<TicketStatus, number> = {
  in_progress: 0,
  in_review: 1,
  todo: 2,
  backlog: 3,
  done: 4,
}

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

/** Ordered lowest first. A ticket with no priority stores null. */
export const TICKET_PRIORITIES = ["low", "medium", "high"] as const

export type TicketPriority = (typeof TICKET_PRIORITIES)[number]

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
}

/** Accepts any case and surrounding spaces. Null when not a known priority. */
export function normalizePriority(value: string): TicketPriority | null {
  const normalized = value.trim().toLowerCase()
  return (TICKET_PRIORITIES as readonly string[]).includes(normalized)
    ? (normalized as TicketPriority)
    : null
}

export function isTicketPriority(value: unknown): value is TicketPriority {
  return (
    typeof value === "string" &&
    (TICKET_PRIORITIES as readonly string[]).includes(value)
  )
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
