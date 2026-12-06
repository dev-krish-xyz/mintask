"use client"

import "@/styles/motion.css"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { useRouter } from "next/navigation"

import { ApiKeysDialog } from "@/components/tickets/api-keys-dialog"
import { BoardTicketsProvider } from "@/components/tickets/board-tickets-context"
import { NewProjectDialog } from "@/components/tickets/new-project-dialog"
import { NewTicketDialog } from "@/components/tickets/new-ticket-dialog"
import {
  DeleteProjectDialog,
  RenameProjectDialog,
} from "@/components/tickets/project-manage-dialogs"
import { ProjectSwitcher } from "@/components/tickets/project-switcher"
import { TicketDetailSheet } from "@/components/tickets/ticket-detail-sheet"
import { focusFiltersButton } from "@/components/tickets/ticket-states"
import { TicketsDesktop } from "@/components/tickets/tickets-desktop"
import { TicketsPhone } from "@/components/tickets/tickets-phone"
import type {
  TicketsP2Callbacks,
  TicketsPhase,
  TicketsViewProps,
} from "@/components/tickets/tickets-view"
import { useTicketFilters } from "@/components/tickets/use-ticket-filters"
import {
  NO_MILESTONE,
  useTicketParams,
} from "@/components/tickets/use-ticket-params"
import { useMobileLayout } from "@/hooks/use-mobile-layout"
import { useProjectTickets, useTicketProjects } from "@/hooks/use-tickets"
import {
  effectiveLiveMode,
  readLiveChoice,
  serverLiveChoice,
  subscribeLiveChoice,
  writeLiveChoice,
  type LiveMode,
} from "@/lib/live/mode"
import { installInputModality, isKeyboardIntent } from "@/lib/motion"
import { defaultNewTicketStatus } from "@/lib/tickets/filters"
import type { TicketStatus } from "@/lib/tickets/status"
import type { ProjectDTO, TicketDTO } from "@/lib/tickets/types"

const LAST_PROJECT_KEY = "mintask:tickets:last-project"
/** New-card ring (spec section 6). */
const HIGHLIGHT_MS = 1200
/** How long to look for a new card to render (URL update, phone tab switch). */
const HIGHLIGHT_FIND_MS = 3000
/** How long a new card keeps `mt-enter`: its 200ms entrance plus slack. */
const ENTERING_MS = 400

function readLastProject() {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(LAST_PROJECT_KEY)
  } catch {
    return null
  }
}

/**
 * The `/tickets` page. Owns URL state, data and the page keyboard, then
 * renders the desktop board or the phone layout. Pass 2 fills `p2` with the
 * dialogs and sheet it adds.
 */
export function TicketsApp({
  serverLiveMode,
}: {
  /** The server's default live update mode, used when the browser picks "Auto". */
  serverLiveMode: LiveMode
}) {
  const isPhone = useMobileLayout()
  const liveChoice = useSyncExternalStore(
    subscribeLiveChoice,
    readLiveChoice,
    serverLiveChoice
  )
  const liveMode = effectiveLiveMode(liveChoice, serverLiveMode)
  const { params, setParams } = useTicketParams()
  const projectsState = useTicketProjects()

  // Keyboard actions skip motion (motion spec 3.2). After hydration, so the
  // server HTML never carries the attribute.
  useEffect(() => installInputModality(), [])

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

  // A project deleted elsewhere: reloading the list moves the board on.
  const ticketsState = useProjectTickets(
    activeProject,
    liveMode,
    projectsState.reload
  )
  const { tickets, move, applyTicket, removeTicket, adjustNoteCount } =
    ticketsState

  const filters = useTicketFilters(params, setParams, tickets)
  const { lane, counts, setQuery } = filters
  const { milestone } = params

  const searchRef = useRef<HTMLInputElement>(null)

  const phase: TicketsPhase =
    projectsState.status === "loading"
      ? "loading"
      : projectsState.status === "error"
        ? "error"
        : !activeProject
          ? "no-projects"
          : ticketsState.status

  const title =
    projectsState.status === "loading"
      ? null
      : (activeProject?.name ?? "Tickets")
  const subtitle =
    phase === "no-projects"
      ? "No projects yet."
      : phase === "ready"
        ? counts.overdue > 0
          ? `${counts.open} open · ${counts.overdue} overdue`
          : `${counts.open} open`
        : phase === "error"
          ? null
          : "Tickets"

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
  // The card of a ticket just created plays its entrance once (motion spec
  // 2.4). Set only on creation, never derived from lane contents, so a card
  // dragged to another lane does not replay it.
  const [enteringId, setEnteringId] = useState<string | null>(null)
  useEffect(() => {
    if (!enteringId) return
    const timer = window.setTimeout(() => setEnteringId(null), ENTERING_MS)
    return () => window.clearTimeout(timer)
  }, [enteringId])

  // A new ticket the filters hide, so the board can say where it went.
  const [createdHidden, setCreatedHidden] = useState<{
    id: string
    key: string
    status: TicketStatus
  } | null>(null)
  const onDismissCreatedHidden = useCallback(() => setCreatedHidden(null), [])

  const projectKey = activeProject?.key ?? null
  // Only the phone Board shows one lane at a time; List and Table show all.
  const phoneBoard = isPhone && params.view === "board"
  const { visibleStatuses } = filters.viewProps
  const onNewTicket = useCallback(
    (status?: TicketStatus) => {
      if (!projectKey) return
      setNewTicket((previous) => ({
        open: true,
        session: previous.session + 1,
        status:
          status ??
          defaultNewTicketStatus(visibleStatuses, phoneBoard ? lane : null),
      }))
    },
    [projectKey, visibleStatuses, phoneBoard, lane]
  )
  const onNewTicketOpenChange = useCallback((open: boolean) => {
    setNewTicket((previous) => ({ ...previous, open }))
  }, [])

  const { matchesFilters, clearFilters } = filters
  const onTicketCreated = useCallback(
    (ticket: TicketDTO, openAfter: boolean) => {
      applyTicket(ticket)
      setNewTicket((previous) => ({ ...previous, open: false }))
      const visible = matchesFilters(ticket)
      setCreatedHidden(
        visible ? null : { id: ticket.id, key: ticket.key, status: ticket.status }
      )
      const switchLane = visible && phoneBoard && ticket.status !== lane
      const lanePatch = switchLane ? { lane: ticket.status } : {}
      if (openAfter) {
        pushedTicketRef.current = true
        setParams({ ...lanePatch, ticket: ticket.key }, { push: true })
        return
      }
      if (switchLane) setParams(lanePatch)
      if (visible) {
        setHighlight({ id: ticket.id, key: ticket.key })
        // Keyboard-created tickets appear at once, like every keyboard action.
        if (!isKeyboardIntent()) setEnteringId(ticket.id)
      }
    },
    [applyTicket, matchesFilters, phoneBoard, lane, setParams]
  )

  // The note shows only while that ticket is in this project's loaded list
  // and the current filters still hide it, so clearing or changing filters,
  // or switching project, takes it down.
  const createdHiddenTicket = createdHidden
    ? tickets.find((ticket) => ticket.id === createdHidden.id)
    : undefined
  const createdHiddenShown =
    createdHiddenTicket && !matchesFilters(createdHiddenTicket)
      ? createdHiddenTicket
      : null
  // Once the filters show the ticket, the note is done for good: drop it so a
  // later filter change cannot bring back a note about an old ticket.
  // (Adjusting state during render, as React recommends over an effect.)
  if (createdHiddenTicket && !createdHiddenShown) setCreatedHidden(null)

  // "Clear filters" on the hidden-ticket note: show everything, then ring it.
  const onShowCreatedHidden = useCallback(() => {
    if (!createdHiddenShown) return
    clearFilters(phoneBoard ? { lane: createdHiddenShown.status } : {})
    setHighlight({ id: createdHiddenShown.id, key: createdHiddenShown.key })
    setCreatedHidden(null)
  }, [createdHiddenShown, clearFilters, phoneBoard])

  // Find the new card (it may need a URL update or a phone tab switch to
  // render), then focus it, bring it into view and ring it for 1.2s.
  useEffect(() => {
    if (!highlight) return
    let frame = 0
    let timer = 0
    const deadline = performance.now() + HIGHLIGHT_FIND_MS
    const find = () => {
      const card = document.querySelector<HTMLElement>(
        `[data-ticket-id="${CSS.escape(highlight.key)}"]`
      )
      if (card) {
        card.focus({ preventScroll: true })
        card.scrollIntoView({ block: "nearest" })
        timer = window.setTimeout(() => setHighlight(null), HIGHLIGHT_MS)
      } else if (performance.now() < deadline) {
        frame = window.requestAnimationFrame(find)
      } else {
        setHighlight(null)
        // "Clear filters" unmounted the focused note; do not strand focus.
        if (document.activeElement === document.body) focusFiltersButton()
      }
    }
    frame = window.requestAnimationFrame(find)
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

  // Project switcher and New project. A null key (after the last project is
  // deleted) clears the param, which shows the "no projects" state.
  const onSelectProject = useCallback(
    (key: string | null) => {
      setQuery("")
      setCreatedHidden(null)
      setParams({
        project: key,
        status: null,
        priority: null,
        milestone: null,
        kind: null,
        model: null,
        q: null,
        ticket: null,
      })
    },
    [setParams, setQuery]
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

  // Rename and Delete act on the active project, snapshotted when the dialog
  // opens: while it fades out after a delete, it still names the deleted
  // project (not the next one) and stays mounted even if none is left.
  // `session` remounts each dialog so every open starts fresh.
  const [manageProject, setManageProject] = useState<{
    dialog: "rename" | "delete" | null
    session: number
    project: ProjectDTO | null
    /** The delete dialog's ticket count, frozen when it closes. */
    closedCount: number | null
    /** Where focus goes once the dialog has closed. */
    returnFocus: "menu" | "switcher"
  }>({ dialog: null, session: 0, project: null, closedCount: null, returnFocus: "menu" })
  const projectMenuRef = useRef<HTMLButtonElement>(null)
  const switcherRef = useRef<HTMLButtonElement>(null)
  const openManageDialog = useCallback(
    (dialog: "rename" | "delete") => {
      if (!activeProject) return
      setManageProject((previous) => ({
        dialog,
        session: previous.session + 1,
        project: activeProject,
        closedCount: null,
        returnFocus: "menu",
      }))
    },
    [activeProject]
  )
  const onRenameProject = useCallback(() => openManageDialog("rename"), [openManageDialog])
  const onDeleteProject = useCallback(() => openManageDialog("delete"), [openManageDialog])
  // Live while the dialog is open (the active project cannot change under a
  // modal), frozen once it closes so the count does not flicker as it fades.
  const liveDeleteCount =
    phase === "ready" &&
    manageProject.project &&
    activeProject?.id === manageProject.project.id
      ? tickets.length
      : null
  const deleteCount =
    manageProject.dialog === "delete" ? liveDeleteCount : manageProject.closedCount
  const onManageOpenChange = useCallback(
    (open: boolean) => {
      if (open) return
      setManageProject((previous) => ({
        ...previous,
        dialog: null,
        closedCount: liveDeleteCount,
      }))
    },
    [liveDeleteCount]
  )
  const onManageCloseAutoFocus = useCallback(
    (event: Event) => {
      const target =
        manageProject.returnFocus === "switcher"
          ? (switcherRef.current ?? projectMenuRef.current)
          : projectMenuRef.current
      if (!target) return
      event.preventDefault()
      target.focus()
    },
    [manageProject.returnFocus]
  )
  const { replaceProject, removeProject } = projectsState
  const onProjectRenamed = useCallback(
    (project: ProjectDTO) => {
      replaceProject(project)
      setManageProject((previous) => ({ ...previous, dialog: null }))
    },
    [replaceProject]
  )
  const onProjectDeleted = useCallback(
    (key: string) => {
      const next =
        projectsState.projects.find((project) => project.key !== key) ?? null
      removeProject(key)
      setManageProject((previous) => ({
        ...previous,
        dialog: null,
        closedCount: liveDeleteCount,
        returnFocus: "switcher",
      }))
      try {
        if (next) window.localStorage.setItem(LAST_PROJECT_KEY, next.key)
        else window.localStorage.removeItem(LAST_PROJECT_KEY)
      } catch {
        // Storage can be unavailable (private mode); the URL still works.
      }
      onSelectProject(next?.key ?? null)
    },
    [projectsState.projects, removeProject, onSelectProject, liveDeleteCount]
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
        onSelect={onSelectProject}
        onNewProject={onNewProject}
        triggerRef={switcherRef}
      />
    ),
    [projects, projectKey, onSelectProject, onNewProject]
  )

  const p2: TicketsP2Callbacks = {
    onOpenTicket,
    onNewTicket,
    onNewTicketInStatus: onNewTicket,
    onNewProject,
    onRenameProject: activeProject ? onRenameProject : undefined,
    onDeleteProject: activeProject ? onDeleteProject : undefined,
    projectMenuRef,
    onOpenApiKeys,
    liveUpdates: {
      choice: liveChoice,
      serverMode: serverLiveMode,
      onChoiceChange: writeLiveChoice,
    },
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
  }, [onNewTicket, phase])

  const view: TicketsViewProps = {
    ...p2,
    phase,
    onRetry,
    title,
    subtitle,
    projectEmpty: phase === "ready" && tickets.length === 0,
    ...filters.viewProps,
    searchRef,
    highlightId: highlight?.id ?? null,
    createdHiddenKey: createdHiddenShown?.key ?? null,
    onDismissCreatedHidden,
    onShowCreatedHidden,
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
        onNoteCountChange={adjustNoteCount}
      />
      {projectKey ? (
        <NewTicketDialog
          key={`ticket-${newTicket.session}`}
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
        key={`project-${newProject.session}`}
        open={newProject.open}
        onOpenChange={onNewProjectOpenChange}
        onCreated={onProjectCreated}
      />
      {manageProject.project ? (
        <>
          <RenameProjectDialog
            key={`rename-${manageProject.session}`}
            open={manageProject.dialog === "rename"}
            onOpenChange={onManageOpenChange}
            onCloseAutoFocus={onManageCloseAutoFocus}
            project={manageProject.project}
            onRenamed={onProjectRenamed}
          />
          <DeleteProjectDialog
            key={`delete-${manageProject.session}`}
            open={manageProject.dialog === "delete"}
            onOpenChange={onManageOpenChange}
            onCloseAutoFocus={onManageCloseAutoFocus}
            project={manageProject.project}
            ticketCount={deleteCount}
            onDeleted={onProjectDeleted}
          />
        </>
      ) : null}
      <ApiKeysDialog open={apiKeysOpen} onOpenChange={setApiKeysOpen} />
    </>
  )

  // Every card and row reads its blockers' live statuses from here.
  return (
    <BoardTicketsProvider tickets={tickets}>
      {isPhone ? (
        <TicketsPhone
          {...view}
          projectId={activeProject?.id ?? null}
          enteringId={enteringId}
          lane={lane}
          onLaneChange={(next) => setParams({ lane: next })}
        />
      ) : (
        <TicketsDesktop
          {...view}
          projectId={activeProject?.id ?? null}
          enteringId={enteringId}
          moveError={moveError}
          onDismissMoveError={onDismissMoveError}
          onMove={onMove}
          onDragActiveChange={ticketsState.setDragActive}
        />
      )}
      {sheet}
    </BoardTicketsProvider>
  )
}
