"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { BOARD_STATUSES } from "@/components/tickets/ticket-meta"
import {
  DEFAULT_VIEW,
  menuFilterState,
  milestoneIsFilter,
  type TicketsView,
  type TicketsViewProps,
} from "@/components/tickets/tickets-view"
import type {
  TicketParams,
  TicketParamsPatch,
} from "@/components/tickets/use-ticket-params"
import { compareBoardOrder } from "@/hooks/use-tickets"
import { useToday } from "@/hooks/use-today"
import { dueState } from "@/lib/tickets/due"
import {
  blockerParam,
  listParam,
  matchesTicketFilters,
  milestoneOptions as milestoneOptionsOf,
  modelFilterOptions,
  NO_MILESTONE,
  sortParam,
  toggleListValue,
  type BlockerFilter,
  type PriorityFilter,
  type TicketFilters,
  type TicketSort,
} from "@/lib/tickets/filters"
import {
  TICKET_KINDS,
  type TicketKind,
  type TicketStatus,
} from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"

const SEARCH_DEBOUNCE_MS = 150

type FilterViewProps = Pick<
  TicketsViewProps,
  | "view"
  | "onViewChange"
  | "lanes"
  | "visibleStatuses"
  | "milestones"
  | "milestoneOptions"
  | "statuses"
  | "priorities"
  | "milestone"
  | "kinds"
  | "models"
  | "modelOptions"
  | "blockers"
  | "query"
  | "filtersActive"
  | "menuFilterCount"
  | "sort"
  | "onSortChange"
  | "onQueryChange"
  | "onStatusesChange"
  | "onPrioritiesChange"
  | "onKindsChange"
  | "onToggleKind"
  | "onModelsChange"
  | "onBlockersChange"
  | "onMilestoneChange"
  | "onClearFilters"
>

/**
 * View, filter, search and sort state for the tickets page (board redesign
 * spec section 2). The URL is the source of truth except the typed search
 * text, which filters at once and reaches the URL after 150ms.
 */
export function useTicketFilters(
  params: TicketParams,
  setParams: (patch: TicketParamsPatch, options?: { push?: boolean }) => void,
  tickets: TicketDTO[]
) {
  const [query, setQuery] = useState(params.q)
  // Browser Back and Forward change `q` from outside; follow the URL then.
  useEffect(() => {
    function onPopState() {
      setQuery(new URLSearchParams(window.location.search).get("q") ?? "")
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])
  useEffect(() => {
    if (query === params.q) return
    const timer = window.setTimeout(
      () => setParams({ q: query.trim() ? query : null }),
      SEARCH_DEBOUNCE_MS
    )
    return () => window.clearTimeout(timer)
  }, [query, params.q, setParams])

  const { kinds, models, statuses, priorities, blockers } = params

  /** Milestone choices from the project's milestone tickets, in milestone order. */
  const milestoneOptions = useMemo(() => milestoneOptionsOf(tickets), [tickets])
  const milestones = useMemo(
    () => milestoneOptions.map((option) => option.name),
    [milestoneOptions]
  )
  // A `?milestone=` naming no milestone in the project filters nothing (and
  // nothing while tickets load); the URL keeps the value.
  const milestone =
    params.milestone === NO_MILESTONE ||
    (params.milestone !== null && milestones.includes(params.milestone))
      ? params.milestone
      : null

  const normalizedQuery = query.trim().toLowerCase()
  const { menuFilterCount, filtersActive } = menuFilterState(
    { statuses, priorities, kinds, models, blockers, milestone, query: normalizedQuery },
    params.view
  )
  const milestoneFilters = milestoneIsFilter(params.view)

  const filters = useMemo<TicketFilters>(
    () => ({
      statuses,
      priorities,
      kinds,
      models,
      milestone,
      blockers,
      query: normalizedQuery,
    }),
    [statuses, priorities, kinds, models, milestone, blockers, normalizedQuery]
  )
  /** True when the ticket would show under the current filters and search. */
  const matchesFilters = useCallback(
    (ticket: TicketDTO) => matchesTicketFilters(ticket, filters),
    [filters]
  )

  const lanes = useMemo(() => {
    const grouped = Object.fromEntries(
      BOARD_STATUSES.map((status) => [status, [] as TicketDTO[]])
    ) as Record<TicketStatus, TicketDTO[]>
    for (const ticket of tickets) {
      if (matchesTicketFilters(ticket, filters)) grouped[ticket.status].push(ticket)
    }
    for (const status of BOARD_STATUSES) grouped[status].sort(compareBoardOrder)
    return grouped
  }, [tickets, filters])

  const visibleStatuses = useMemo(
    () =>
      statuses.length > 0
        ? BOARD_STATUSES.filter((status) => statuses.includes(status))
        : [...BOARD_STATUSES],
    [statuses]
  )
  // Phone lane: the URL's lane, or the first status the filter allows.
  const lane = visibleStatuses.includes(params.lane)
    ? params.lane
    : visibleStatuses[0]

  /** Model choices from the unfiltered tickets, plus any selected name. */
  const modelOptions = useMemo(
    () => modelFilterOptions(tickets, models),
    [tickets, models]
  )

  /** Unfiltered counts for the header subtitle. */
  const today = useToday()
  const counts = useMemo(() => {
    let open = 0
    let overdue = 0
    for (const ticket of tickets) {
      if (ticket.status !== "done") open += 1
      // `today` is "" until the client knows its clock: count nothing overdue.
      if (today && dueState(ticket.due_date, ticket.status, today) === "overdue") {
        overdue += 1
      }
    }
    return { open, overdue }
  }, [tickets, today])

  /** Clears every filter and the search; `extra` rides along in one URL write. */
  const clearFilters = useCallback(
    (extra: TicketParamsPatch = {}) => {
      setQuery("")
      setParams({
        status: null,
        priority: null,
        milestone: null,
        kind: null,
        model: null,
        blockers: null,
        q: null,
        ...extra,
      })
    },
    [setParams]
  )
  // On the Board the milestone is navigation (the switcher), so Clear keeps it.
  const keptMilestone = milestoneFilters ? null : params.milestone
  const onClearFilters = useCallback(
    () => clearFilters(keptMilestone === null ? {} : { milestone: keptMilestone }),
    [clearFilters, keptMilestone]
  )
  const onStatusesChange = useCallback(
    (next: TicketStatus[]) => setParams({ status: listParam(next) }),
    [setParams]
  )
  const onPrioritiesChange = useCallback(
    (next: PriorityFilter[]) => setParams({ priority: listParam(next) }),
    [setParams]
  )
  const onKindsChange = useCallback(
    (next: TicketKind[]) => setParams({ kind: listParam(next) }),
    [setParams]
  )
  const onToggleKind = useCallback(
    (kind: TicketKind) => onKindsChange(toggleListValue(kinds, kind, TICKET_KINDS)),
    [kinds, onKindsChange]
  )
  const onModelsChange = useCallback(
    (next: string[]) => setParams({ model: listParam(next) }),
    [setParams]
  )
  const onBlockersChange = useCallback(
    (value: BlockerFilter | null) => setParams({ blockers: blockerParam(value) }),
    [setParams]
  )
  // A Board switch is navigation: it gets its own history entry, so Back
  // returns to the previous milestone. Elsewhere it is a filter like the rest.
  const onMilestoneChange = useCallback(
    (value: string | null) =>
      setParams({ milestone: value }, milestoneFilters ? {} : { push: true }),
    [setParams, milestoneFilters]
  )
  const onViewChange = useCallback(
    (next: TicketsView) =>
      setParams({ view: next === DEFAULT_VIEW ? null : next }),
    [setParams]
  )
  const onSortChange = useCallback(
    (next: TicketSort | null) => setParams({ sort: sortParam(next) }),
    [setParams]
  )

  const viewProps: FilterViewProps = {
    view: params.view,
    onViewChange,
    lanes,
    visibleStatuses,
    milestones,
    milestoneOptions,
    statuses,
    priorities,
    milestone,
    kinds,
    models,
    modelOptions,
    blockers,
    query,
    filtersActive,
    menuFilterCount,
    sort: params.sort,
    onSortChange,
    onQueryChange: setQuery,
    onStatusesChange,
    onPrioritiesChange,
    onKindsChange,
    onToggleKind,
    onModelsChange,
    onBlockersChange,
    onMilestoneChange,
    onClearFilters,
  }

  return { viewProps, lane, counts, setQuery, matchesFilters, clearFilters }
}
