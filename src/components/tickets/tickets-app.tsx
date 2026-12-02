"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { TicketsDesktop } from "@/components/tickets/tickets-desktop"
import { TicketsPhone } from "@/components/tickets/tickets-phone"
import { BOARD_STATUSES } from "@/components/tickets/ticket-meta"
import type {
  TicketsP2Callbacks,
  TicketsPhase,
  TicketsViewProps,
} from "@/components/tickets/tickets-view"
import {
  NO_MILESTONE,
  useTicketParams,
} from "@/components/tickets/use-ticket-params"
import { useMobileLayout } from "@/hooks/use-mobile-layout"
import {
  compareBoardOrder,
  useProjectTickets,
  useTicketProjects,
} from "@/hooks/use-tickets"
import type { TicketKind, TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"

const LAST_PROJECT_KEY = "mintask:tickets:last-project"
const SEARCH_DEBOUNCE_MS = 150

function readLastProject() {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(LAST_PROJECT_KEY)
  } catch {
    return null
  }
}

function matchesFilters(
  ticket: TicketDTO,
  milestone: string | null,
  kinds: TicketKind[],
  query: string
) {
  if (milestone === NO_MILESTONE && ticket.milestone !== null) return false
  if (milestone && milestone !== NO_MILESTONE && ticket.milestone !== milestone) {
    return false
  }
  if (kinds.length > 0 && !kinds.includes(ticket.kind)) return false
  if (query) {
    const key = ticket.key.toLowerCase()
    const title = ticket.title.toLowerCase()
    if (!key.includes(query) && !title.includes(query)) return false
  }
  return true
}

/**
 * The `/tickets` page. Owns URL state, data and the page keyboard, then
 * renders the desktop board or the phone layout. Pass 2 fills `p2` with the
 * dialogs and sheet it adds.
 */
export function TicketsApp() {
  const isPhone = useMobileLayout()
  const { params, setParams } = useTicketParams()
  const projectsState = useTicketProjects()

  const [lastProject] = useState(readLastProject)
  const activeProject = useMemo(() => {
    const { projects } = projectsState
    return (
      projects.find((project) => project.key === params.project) ??
      projects.find((project) => project.key === lastProject) ??
      projects[0] ??
      null
    )
  }, [projectsState, params.project, lastProject])

  useEffect(() => {
    if (!activeProject) return
    try {
      window.localStorage.setItem(LAST_PROJECT_KEY, activeProject.key)
    } catch {
      // Storage can be unavailable (private mode); the URL still works.
    }
  }, [activeProject])

  const ticketsState = useProjectTickets(activeProject?.key ?? null)
  const { tickets, move } = ticketsState

  // Search: typed value filters at once; the URL catches up after 150ms.
  const [query, setQuery] = useState(params.q)
  useEffect(() => {
    if (query === params.q) return
    const timer = window.setTimeout(
      () => setParams({ q: query.trim() ? query : null }),
      SEARCH_DEBOUNCE_MS
    )
    return () => window.clearTimeout(timer)
  }, [query, params.q, setParams])

  const [searchOpen, setSearchOpen] = useState(() => params.q !== "")
  const searchRef = useRef<HTMLInputElement>(null)

  const { milestone, kinds } = params
  const normalizedQuery = query.trim().toLowerCase()
  const filtersActive =
    milestone !== null || kinds.length > 0 || normalizedQuery !== ""

  const lanes = useMemo(() => {
    const grouped = Object.fromEntries(
      BOARD_STATUSES.map((status) => [status, [] as TicketDTO[]])
    ) as Record<TicketStatus, TicketDTO[]>
    for (const ticket of tickets) {
      if (matchesFilters(ticket, milestone, kinds, normalizedQuery)) {
        grouped[ticket.status].push(ticket)
      }
    }
    for (const status of BOARD_STATUSES) grouped[status].sort(compareBoardOrder)
    return grouped
  }, [tickets, milestone, kinds, normalizedQuery])

  const milestones = useMemo(
    () =>
      [
        ...new Set(
          tickets
            .map((ticket) => ticket.milestone)
            .filter((value): value is string => Boolean(value))
        ),
      ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [tickets]
  )

  const phase: TicketsPhase =
    projectsState.status === "loading"
      ? "loading"
      : projectsState.status === "error"
        ? "error"
        : !activeProject
          ? "no-projects"
          : ticketsState.status

  const openCount = tickets.filter((ticket) => ticket.status !== "done").length
  const title =
    projectsState.status === "loading"
      ? null
      : (activeProject?.name ?? "Tickets")
  const subtitle =
    phase === "no-projects"
      ? "No projects yet."
      : phase === "ready"
        ? `Tickets · ${openCount} open`
        : phase === "error"
          ? null
          : "Tickets"

  const onClearFilters = useCallback(() => {
    setQuery("")
    setParams({ milestone: null, kind: null, q: null })
  }, [setParams])

  const onToggleKind = useCallback(
    (kind: TicketKind) => {
      const next = kinds.includes(kind)
        ? kinds.filter((item) => item !== kind)
        : [...kinds, kind]
      setParams({ kind: next.length > 0 ? next.join(",") : null })
    },
    [kinds, setParams]
  )

  const onMilestoneChange = useCallback(
    (value: string | null) => setParams({ milestone: value }),
    [setParams]
  )

  const [moveError, setMoveError] = useState<string | null>(null)
  const onDismissMoveError = useCallback(() => setMoveError(null), [])

  const onMove = useCallback(
    (ticketId: string, status: TicketStatus, visibleIds: string[]) => {
      const key = tickets.find((ticket) => ticket.id === ticketId)?.key
      setMoveError(null)
      void move(ticketId, status, visibleIds).then((ok) => {
        if (!ok) setMoveError(key ?? "the ticket")
      })
    },
    [move, tickets]
  )

  const onRetry =
    projectsState.status === "error" ? projectsState.reload : ticketsState.reload

  // P2 wires these: New ticket (also `n`), New project, API keys, the detail
  // sheet, the lane "+" and the project switcher. Until then they are unset.
  const p2: TicketsP2Callbacks = {}

  // Page keyboard (spec section 4). Scoped to this page, so it cannot reach
  // the day view, and guarded like the day view's listener.
  const onNewTicket = p2.onNewTicket
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" && event.key !== "n" && event.key !== "N") return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return
      }
      if (document.querySelector("[role='dialog'], [role='alertdialog'], [role='menu']")) {
        return
      }

      if (event.key === "/") {
        if (phase !== "ready") return
        event.preventDefault()
        if (isPhone) setSearchOpen(true)
        searchRef.current?.focus()
        return
      }
      if (onNewTicket && phase === "ready") {
        event.preventDefault()
        onNewTicket()
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isPhone, onNewTicket, phase])

  const view: TicketsViewProps = {
    ...p2,
    phase,
    onRetry,
    title,
    subtitle,
    projectEmpty: phase === "ready" && tickets.length === 0,
    lanes,
    milestones,
    milestone,
    kinds,
    query,
    filtersActive,
    searchRef,
    onQueryChange: setQuery,
    onMilestoneChange,
    onToggleKind,
    onClearFilters,
    highlightId: null,
  }

  if (isPhone) {
    return (
      <TicketsPhone
        {...view}
        status={params.status}
        onStatusChange={(status) => setParams({ status })}
        searchOpen={searchOpen}
        onSearchOpenChange={setSearchOpen}
      />
    )
  }

  return (
    <TicketsDesktop
      {...view}
      moveError={moveError}
      onDismissMoveError={onDismissMoveError}
      onMove={onMove}
    />
  )
}
