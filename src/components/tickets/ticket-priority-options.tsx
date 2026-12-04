import { PRIORITY_META, PriorityDot } from "@/components/tickets/ticket-meta"
import {
  NO_PRIORITY,
  PRIORITY_FILTERS,
  type PriorityFilter,
} from "@/lib/tickets/filters"
import type { TicketPriority } from "@/lib/tickets/status"

/*
 * Priority choices for the new ticket dialog and the detail sheet (spec
 * section 13): High, Medium, Low, No priority, each with its dot. Menus need
 * a string value, so "no priority" is `NO_PRIORITY` here and null on tickets.
 */

export const PRIORITY_OPTIONS = PRIORITY_FILTERS.map((value) => ({
  value,
  label: PRIORITY_META[value].label,
  icon: <PriorityDot priority={value} />,
}))

export function priorityValue(priority: TicketPriority | null): PriorityFilter {
  return priority ?? NO_PRIORITY
}

export function priorityFromValue(value: PriorityFilter): TicketPriority | null {
  return value === NO_PRIORITY ? null : value
}
