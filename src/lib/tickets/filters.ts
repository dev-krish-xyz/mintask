import type {
  TicketKind,
  TicketPriority,
  TicketStatus,
} from "@/lib/tickets/status"
import { isReady } from "@/lib/tickets/blockers"
import { compareMilestoneOrder } from "@/lib/tickets/milestone-order"
import { modelShortName } from "@/lib/tickets/model-provider"
import type { TicketDTO } from "@/lib/tickets/types"

/*
 * Board filters and table sort as they live in the URL (spec section 2).
 * Values inside one facet are OR, facets are AND, search is AND with all.
 */

/** `milestone=none` filters to tickets without a milestone. */
export const NO_MILESTONE = "none"

/** `priority=none` filters to tickets without a priority. */
export const NO_PRIORITY = "none"

export type PriorityFilter = TicketPriority | typeof NO_PRIORITY

/** Filter and menu order: most urgent first, then no priority. */
export const PRIORITY_FILTERS: readonly PriorityFilter[] = [
  "high",
  "medium",
  "low",
  NO_PRIORITY,
]

export type TicketFilters = {
  statuses: readonly TicketStatus[]
  priorities: readonly PriorityFilter[]
  kinds: readonly TicketKind[]
  /**
   * Model short names ("Opus 5.5"); a ticket matches when any model that
   * touched it has one of these short names.
   */
  models: readonly string[]
  milestone: string | null
  /** Blocked or Ready (glossary); null means any. */
  blockers: BlockerFilter | null
  /** Trimmed, lower-cased search text; empty means no search. */
  query: string
}

/** `blockers=blocked|ready`, single choice; missing means any. */
export const BLOCKER_FILTERS = ["blocked", "ready"] as const

export type BlockerFilter = (typeof BLOCKER_FILTERS)[number]

export function parseBlockerParam(value: string | null): BlockerFilter | null {
  const trimmed = value?.trim()
  return (BLOCKER_FILTERS as readonly string[]).includes(trimmed ?? "")
    ? (trimmed as BlockerFilter)
    : null
}

/** The URL value, or null to drop the param (any). */
export function blockerParam(blockers: BlockerFilter | null): string | null {
  return blockers
}

export function matchesTicketFilters(
  ticket: TicketDTO,
  { statuses, priorities, kinds, models, milestone, blockers, query }: TicketFilters
) {
  if (blockers === "blocked" && !ticket.blocked) return false
  if (blockers === "ready" && !isReady(ticket)) return false
  if (statuses.length > 0 && !statuses.includes(ticket.status)) return false
  if (
    priorities.length > 0 &&
    !priorities.includes(ticket.priority ?? NO_PRIORITY)
  ) {
    return false
  }
  if (kinds.length > 0 && !kinds.includes(ticket.kind)) return false
  if (
    models.length > 0 &&
    !ticket.models.some((model) => models.includes(modelShortName(model)))
  ) {
    return false
  }
  if (
    milestone === NO_MILESTONE &&
    (ticket.milestone !== null || ticket.kind === "milestone")
  ) {
    return false
  }
  if (
    milestone &&
    milestone !== NO_MILESTONE &&
    ticket.milestone !== milestone &&
    milestoneName(ticket) !== milestone
  ) {
    return false
  }
  if (query) {
    return (
      ticket.key.toLowerCase().includes(query) ||
      ticket.title.toLowerCase().includes(query) ||
      (ticket.body?.toLowerCase().includes(query) ?? false)
    )
  }
  return true
}

/**
 * Status a new ticket starts in, so it lands where the user can see it: the
 * only visible status, else the open phone lane, else To do when shown, else
 * the first visible status.
 */
export function defaultNewTicketStatus(
  visibleStatuses: readonly TicketStatus[],
  lane: TicketStatus | null = null
): TicketStatus {
  if (visibleStatuses.length === 1) return visibleStatuses[0]
  if (lane && visibleStatuses.includes(lane)) return lane
  if (visibleStatuses.length === 0 || visibleStatuses.includes("todo")) {
    return "todo"
  }
  return visibleStatuses[0]
}

/** Parses a comma list, keeping known values only, deduped, in `allowed` order. */
export function parseListParam<T extends string>(
  value: string | null,
  allowed: readonly T[]
): T[] {
  if (!value) return []
  const parts = new Set(value.split(",").map((part) => part.trim()))
  return allowed.filter((item) => parts.has(item))
}

/** Parses a comma list of free-text values: trimmed, no empties, deduped. */
export function parseFreeListParam(value: string | null): string[] {
  if (!value) return []
  return [
    ...new Set(value.split(",").map((part) => part.trim()).filter(Boolean)),
  ]
}

/** A milestone ticket's name (its ref, else its label); null for other kinds. */
function milestoneName(ticket: TicketDTO) {
  return ticket.kind === "milestone" ? (ticket.ref ?? ticket.milestone) : null
}

export type MilestoneOption = {
  /** The milestone's name, the value the filter holds. */
  name: string
  title: string
  done: boolean
  /** Done and total children; both 0 when it has none. */
  progress: { done: number; total: number }
}

/**
 * Milestone filter choices: the project's milestone tickets in milestone
 * order, open and done alike. A milestone with no name is left out.
 */
export function milestoneOptions(tickets: readonly TicketDTO[]): MilestoneOption[] {
  return tickets
    .filter((ticket) => milestoneName(ticket) !== null)
    .sort(compareMilestoneOrder)
    .map((ticket) => ({
      name: milestoneName(ticket) as string,
      title: ticket.title,
      done: ticket.status === "done",
      progress: ticket.progress ?? { done: 0, total: 0 },
    }))
}

export type ModelFilterOption = {
  /** Short name, the value the filter holds ("Opus 5.5"). */
  name: string
  /** A raw model id with this short name, for the provider logo. */
  model: string
  /** How many tickets this model touched. */
  count: number
}

/**
 * Model filter choices: each short name across `tickets`, most tickets
 * first, then by name. A `selected` name no ticket has still shows, so it
 * can be cleared.
 */
export function modelFilterOptions(
  tickets: readonly TicketDTO[],
  selected: readonly string[]
): ModelFilterOption[] {
  const options = new Map<string, ModelFilterOption>()
  for (const ticket of tickets) {
    const seen = new Set<string>()
    for (const model of ticket.models) {
      const name = modelShortName(model)
      if (seen.has(name)) continue
      seen.add(name)
      const option = options.get(name)
      if (option) option.count += 1
      else options.set(name, { name, model, count: 1 })
    }
  }
  for (const name of selected) {
    if (!options.has(name)) options.set(name, { name, model: name, count: 0 })
  }
  return [...options.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name)
  )
}

/** Adds or removes `value`, keeping `order`. */
export function toggleListValue<T>(
  list: readonly T[],
  value: T,
  order: readonly T[]
): T[] {
  const next = list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value]
  return order.filter((item) => next.includes(item))
}

/** Comma list for the URL, or null to drop the param. */
export function listParam(list: readonly string[]): string | null {
  return list.length > 0 ? list.join(",") : null
}

export const SORT_KEYS = ["key", "status", "priority", "due", "progress"] as const

export type TicketSortKey = (typeof SORT_KEYS)[number]

export type TicketSort = { key: TicketSortKey; desc: boolean }

/** `due` is ascending, `-due` descending; anything else means board order. */
export function parseSortParam(value: string | null): TicketSort | null {
  if (!value) return null
  const desc = value.startsWith("-")
  const key = desc ? value.slice(1) : value
  return (SORT_KEYS as readonly string[]).includes(key)
    ? { key: key as TicketSortKey, desc }
    : null
}

export function sortParam(sort: TicketSort | null): string | null {
  return sort ? `${sort.desc ? "-" : ""}${sort.key}` : null
}
