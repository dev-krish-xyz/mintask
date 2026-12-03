import type { TicketSort, TicketSortKey } from "@/lib/tickets/filters"
import {
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"

/*
 * Table sorting (board redesign spec section 10). Each key has a natural
 * direction (`desc: false`); `desc: true` reverses it. Empty values always
 * sort last, and ties keep the input order, which callers pass as board order.
 */

type AriaSort = "ascending" | "descending" | "none"

const STATUS_RANK = Object.fromEntries(
  TICKET_STATUSES.map((status, index) => [status, index])
) as Record<TicketStatus, number>

const PRIORITY_RANK: Record<TicketPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
}

/** What the natural direction means for `aria-sort`. */
const NATURAL_ARIA: Record<TicketSortKey, Exclude<AriaSort, "none">> = {
  key: "ascending",
  status: "ascending",
  // High first.
  priority: "descending",
  // Earliest first.
  due: "ascending",
  // Most done first.
  progress: "descending",
}

/** Smaller sorts first in the natural direction; null means empty. */
function sortValue(ticket: TicketDTO, key: TicketSortKey): number | string | null {
  switch (key) {
    case "key":
      return ticket.number
    case "status":
      return STATUS_RANK[ticket.status]
    case "priority":
      return ticket.priority ? PRIORITY_RANK[ticket.priority] : null
    case "due":
      return ticket.due_date
    case "progress": {
      const progress = ticket.kind === "milestone" ? ticket.progress : null
      return progress && progress.total > 0 ? -progress.done / progress.total : null
    }
  }
}

/** Returns a new array; `null` keeps the input (board) order. */
export function sortTickets(
  tickets: readonly TicketDTO[],
  sort: TicketSort | null
): TicketDTO[] {
  if (!sort) return [...tickets]
  return tickets
    .map((ticket, index) => ({
      ticket,
      index,
      value: sortValue(ticket, sort.key),
    }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        if (a.value !== null) return -1
        if (b.value !== null) return 1
        return a.index - b.index
      }
      const order = a.value < b.value ? -1 : a.value > b.value ? 1 : 0
      if (order !== 0) return sort.desc ? -order : order
      return a.index - b.index
    })
    .map((entry) => entry.ticket)
}

/** Header click: natural direction, then reversed, then board order. */
export function nextTableSort(
  current: TicketSort | null,
  key: TicketSortKey
): TicketSort | null {
  if (!current || current.key !== key) return { key, desc: false }
  if (!current.desc) return { key, desc: true }
  return null
}

/** `aria-sort` for a sortable column header. */
export function tableAriaSort(
  sort: TicketSort | null,
  key: TicketSortKey
): AriaSort {
  if (!sort || sort.key !== key) return "none"
  const natural = NATURAL_ARIA[key]
  if (!sort.desc) return natural
  return natural === "ascending" ? "descending" : "ascending"
}
