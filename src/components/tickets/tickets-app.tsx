"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { ApiKeysDialog } from "@/components/tickets/api-keys-dialog"
import { NewProjectDialog } from "@/components/tickets/new-project-dialog"
import { NewTicketDialog } from "@/components/tickets/new-ticket-dialog"
import { ProjectSwitcher } from "@/components/tickets/project-switcher"
import { TicketDetailSheet } from "@/components/tickets/ticket-detail-sheet"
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
import type { ProjectDTO, TicketDTO } from "@/lib/tickets/types"

const LAST_PROJECT_KEY = "mintask:tickets:last-project"
const SEARCH_DEBOUNCE_MS = 150
/** New-card ring (spec section 6). */
const HIGHLIGHT_MS = 1200
/** Frames to wait for a new card to render (a phone tab switch is async). */
const HIGHLIGHT_FIND_FRAMES = 30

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
  const { tickets, move, applyTicket, removeTicket } = ticketsState

  // Search: typed value filters at once; the URL catches up after 150ms.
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

  // Pass 2: New ticket (also `n`), New project, API keys, the detail sheet,
  // the lane "+" and the project switcher.
  const router = useRouter()
  // True when this page pushed the open ticket onto history, so closing can
  // go back instead of leaving a duplicate board entry behind.
  const pushedTicketRef = useRef(false)

  const onOpenTicket = useCallback(
    (ticket: TicketDTO) => {
      pushedTicketRef.current = true
      setParams({ ticket: ticket.key }, { push: true })
    },
    [setParams]
  )

  const onNavigateTicket = useCallback(
    (key: string) => setParams({ ticket: key }),
    [setParams]
  )

  const onCloseTicket = useCallback(() => {
    if (pushedTicketRef.current) {
      pushedTicketRef.current = false
      router.back()
    } else {
      setParams({ ticket: null })
    }
  }, [router, setParams])

  const onTicketDeleted = useCallback(
    (ticket: TicketDTO) => {
      removeTicket(ticket.id)
      onCloseTicket()
    },
    [removeTicket, onCloseTicket]
  )

  // New ticket dialog. `session` remounts it so every open starts fresh.
  const [newTicket, setNewTicket] = useState<{
    open: boolean
    session: number
    status: TicketStatus
  }>({ open: false, session: 0, status: "todo" })
  const [highlight, setHighlight] = useState<{ id: string; key: string } | null>(
    null
  )

  const projectKey = activeProject?.key ?? null
  const onNewTicket = useCallback(
    (status?: TicketStatus) => {
      if (!projectKey) return
      setNewTicket((previous) => ({
        open: true,
        session: previous.session + 1,
        status: status ?? "todo",
      }))
    },
    [projectKey]
  )
  const onNewTicketOpenChange = useCallback((open: boolean) => {
    setNewTicket((previous) => ({ ...previous, open }))
  }, [])

  const phoneStatus = params.status
  const onTicketCreated = useCallback(
    (ticket: TicketDTO, openAfter: boolean) => {
      applyTicket(ticket)
      setNewTicket((previous) => ({ ...previous, open: false }))
      const statusPatch =
        isPhone && ticket.status !== phoneStatus ? { status: ticket.status } : {}
      if (openAfter) {
        pushedTicketRef.current = true
        setParams({ ...statusPatch, ticket: ticket.key }, { push: true })
        return
      }
      if (isPhone && ticket.status !== phoneStatus) setParams(statusPatch)
      setHighlight({ id: ticket.id, key: ticket.key })
    },
    [applyTicket, isPhone, phoneStatus, setParams]
  )

  // Ring the new card for 1.2s, focus it and bring it into view.
  useEffect(() => {
    if (!highlight) return
    let frame = 0
    let tries = 0
    const find = () => {
      const card = document.querySelector<HTMLElement>(
        `[data-ticket-id="${CSS.escape(highlight.key)}"]`
      )
      if (card) {
        card.focus({ preventScroll: true })
        card.scrollIntoView({ block: "nearest" })
      } else if (tries++ < HIGHLIGHT_FIND_FRAMES) {
        frame = window.requestAnimationFrame(find)
      }
    }
    frame = window.requestAnimationFrame(find)
    const timer = window.setTimeout(() => setHighlight(null), HIGHLIGHT_MS)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [highlight])

  const milestoneTickets = useMemo(
    () =>
      tickets
        .filter((ticket) => ticket.kind === "milestone")
        .sort((a, b) => a.number - b.number),
    [tickets]
  )

  // Project switcher and New project.
  const onSelectProject = useCallback(
    (key: string) => {
      setQuery("")
      setParams({ project: key, milestone: null, kind: null, q: null, ticket: null })
    },
    [setParams]
  )

  const [newProject, setNewProject] = useState({ open: false, session: 0 })
  const onNewProject = useCallback(() => {
    setNewProject((previous) => ({ open: true, session: previous.session + 1 }))
  }, [])
  const onNewProjectOpenChange = useCallback((open: boolean) => {
    setNewProject((previous) => ({ ...previous, open }))
  }, [])
  const { addProject } = projectsState
  const onProjectCreated = useCallback(
    (project: ProjectDTO) => {
      addProject(project)
      setNewProject((previous) => ({ ...previous, open: false }))
      onSelectProject(project.key)
    },
    [addProject, onSelectProject]
  )

  const [apiKeysOpen, setApiKeysOpen] = useState(false)
  const onOpenApiKeys = useCallback(() => setApiKeysOpen(true), [])

  const { projects } = projectsState
  const renderProjectTitle = useCallback(
    (projectTitle: string) => (
      <ProjectSwitcher
        title={projectTitle}
        projects={projects}
        activeKey={projectKey}
        isPhone={isPhone}
        onSelect={onSelectProject}
        onNewProject={onNewProject}
      />
    ),
    [projects, projectKey, isPhone, onSelectProject, onNewProject]
  )

  const p2: TicketsP2Callbacks = {
    onOpenTicket,
    onNewTicket,
    onNewTicketInStatus: onNewTicket,
    onNewProject,
    onOpenApiKeys,
    renderProjectTitle,
  }

  // Page keyboard (spec section 4). Scoped to this page, so it cannot reach
  // the day view, and guarded like the day view's listener.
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
      if (phase === "ready") {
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
    highlightId: highlight?.id ?? null,
  }

  const initialMilestone =
    milestone && milestone !== NO_MILESTONE ? milestone : null

  const sheet = (
    <>
      <TicketDetailSheet
        ticketKey={params.ticket}
        projectKey={activeProject?.key ?? null}
        isPhone={isPhone}
        boardTickets={tickets}
        onNavigate={onNavigateTicket}
        onClose={onCloseTicket}
        onTicketSaved={applyTicket}
        onTicketDeleted={onTicketDeleted}
      />
      {projectKey ? (
        <NewTicketDialog
          key={newTicket.session}
          open={newTicket.open}
          onOpenChange={onNewTicketOpenChange}
          projectKey={projectKey}
          initialStatus={newTicket.status}
          initialMilestone={initialMilestone}
          milestoneTickets={milestoneTickets}
          isPhone={isPhone}
          onCreated={onTicketCreated}
        />
      ) : null}
      <NewProjectDialog
        key={newProject.session}
        open={newProject.open}
        onOpenChange={onNewProjectOpenChange}
        onCreated={onProjectCreated}
      />
      <ApiKeysDialog open={apiKeysOpen} onOpenChange={setApiKeysOpen} />
    </>
  )

  if (isPhone) {
    return (
      <>
        <TicketsPhone
          {...view}
          status={params.status}
          onStatusChange={(status) => setParams({ status })}
          searchOpen={searchOpen}
          onSearchOpenChange={setSearchOpen}
        />
        {sheet}
      </>
    )
  }

  return (
    <>
      <TicketsDesktop
        {...view}
        moveError={moveError}
        onDismissMoveError={onDismissMoveError}
        onMove={onMove}
        onDragActiveChange={ticketsState.setDragActive}
      />
      {sheet}
    </>
  )
}
