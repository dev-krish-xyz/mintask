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
import { PROJECTS_PATH, projectPath } from "@/lib/tickets/project-routes"
import type { TicketKind, TicketStatus } from "@/lib/tickets/status"
import type { ProjectDTO, TicketDTO } from "@/lib/tickets/types"

/** New-card ring (spec section 6). */
const HIGHLIGHT_MS = 1200
/** How long to look for a new card to render (URL update, phone tab switch). */
const HIGHLIGHT_FIND_MS = 3000
/** How long a new card keeps `mt-enter`: its 200ms entrance plus slack. */
const ENTERING_MS = 400

/**
 * One project's page, `/projects/KEY`. Owns URL state, data and the page
 * keyboard, then renders the desktop board or the phone layout. Pass 2 fills
 * `p2` with the dialogs and sheet it adds.
 */
export function TicketsApp({
  projectKey: pathKey,
  serverLiveMode,
}: {
  /** The project key from the path, already uppercase. */
  projectKey: string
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

  // The path alone picks the project; an unknown key is "not found", never
  // another project.
  const activeProject = useMemo(
    () =>
      projectsState.projects.find((project) => project.key === pathKey) ??
      null,
    [projectsState, pathKey]
  )

  // A project deleted elsewhere: reloading the list shows "not found".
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
          ? "not-found"
          : ticketsState.status

  // Not found shows the requested key, so switching is one click away.
  const title =
    projectsState.status === "loading"
      ? null
      : (activeProject?.name ?? pathKey)
  const subtitle =
    phase === "ready"
      ? counts.overdue > 0
        ? `${counts.open} open · ${counts.overdue} overdue`
        : `${counts.open} open`
      : null

  const documentTitle =
    phase === "not-found"
      ? "Project not found"
      : (activeProject?.name ?? "Projects")
  useEffect(() => {
    document.title = `${documentTitle} · mintask`
  }, [documentTitle])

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
    kind: TicketKind
    /** Milestone and parent from a milestone's "+"; null uses the filter. */
    preset: { milestone: string | null; parent: string | null } | null
  }>({ open: false, session: 0, status: "todo", kind: "task", preset: null })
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
  const openNewTicket = useCallback(
    (
      status: TicketStatus | undefined,
      kind: TicketKind = "task",
      preset: { milestone: string | null; parent: string | null } | null = null
    ) => {
      if (!projectKey) return
      setNewTicket((previous) => ({
        open: true,
        session: previous.session + 1,
        status:
          status ??
          defaultNewTicketStatus(visibleStatuses, phoneBoard ? lane : null),
        kind,
        preset,
      }))
    },
    [projectKey, visibleStatuses, phoneBoard, lane]
  )
  const onNewTicket = useCallback(
    (status?: TicketStatus) => openNewTicket(status),
    [openNewTicket]
  )
  // Milestones view: "New milestone", and each section's "+".
  const onNewMilestone = useCallback(
    () => openNewTicket(undefined, "milestone", { milestone: null, parent: null }),
    [openNewTicket]
  )
  const onNewTicketInMilestone = useCallback(
    (owner: TicketDTO | null) =>
      openNewTicket(undefined, "task", {
        milestone: owner ? (owner.milestone ?? owner.ref) : null,
        parent: owner?.key ?? null,
      }),
    [openNewTicket]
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

  // A status change saved in the detail sheet: when the sheet closes, ring
  // that card so the eye finds it in its new lane (projects UI spec 7.2). The
  // phone board shows one lane, so it switches to the card's new lane first.
  const sheetMovedRef = useRef<string | null>(null)
  const sheetTicketRef = useRef(params.ticket)
  const revealMoved = useCallback(
    (moved: TicketDTO) => {
      if (!matchesFilters(moved)) return
      if (phoneBoard && moved.status !== lane) setParams({ lane: moved.status })
      setHighlight({ id: moved.id, key: moved.key })
    },
    [matchesFilters, phoneBoard, lane, setParams]
  )
  const onTicketSaved = useCallback(
    (ticket: TicketDTO) => {
      const before = tickets.find((item) => item.id === ticket.id)
      applyTicket(ticket)
      if (!before || before.status === ticket.status) return
      // A save can land after the sheet closed (closing does not wait for
      // it): the close has passed, so reveal the card now.
      if (sheetTicketRef.current) sheetMovedRef.current = ticket.id
      else revealMoved(ticket)
    },
    [tickets, applyTicket, revealMoved]
  )
  useEffect(() => {
    const wasOpen = sheetTicketRef.current
    sheetTicketRef.current = params.ticket
    if (!wasOpen || params.ticket) return
    const movedId = sheetMovedRef.current
    sheetMovedRef.current = null
    const moved = movedId
      ? tickets.find((ticket) => ticket.id === movedId)
      : undefined
    if (moved) revealMoved(moved)
  }, [params.ticket, tickets, revealMoved])

  const milestoneTickets = useMemo(
    () =>
      tickets
        .filter((ticket) => ticket.kind === "milestone")
        .sort((a, b) => a.number - b.number),
    [tickets]
  )

  // Project switcher and New project: each project is its own page, opened
  // with no filters, search or open ticket carried over.
  const onSelectProject = useCallback(
    (key: string) => {
      setQuery("")
      setCreatedHidden(null)
      router.push(projectPath(key))
    },
    [router, setQuery]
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
  }>({ dialog: null, session: 0, project: null, closedCount: null })
  const projectMenuRef = useRef<HTMLButtonElement>(null)
  const openManageDialog = useCallback(
    (dialog: "rename" | "delete") => {
      if (!activeProject) return
      setManageProject((previous) => ({
        dialog,
        session: previous.session + 1,
        project: activeProject,
        closedCount: null,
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
  const onManageCloseAutoFocus = useCallback((event: Event) => {
    const target = projectMenuRef.current
    if (!target) return
    event.preventDefault()
    target.focus()
  }, [])
  const { replaceProject } = projectsState
  const onProjectRenamed = useCallback(
    (project: ProjectDTO) => {
      replaceProject(project)
      setManageProject((previous) => ({ ...previous, dialog: null }))
    },
    [replaceProject]
  )
  // The deleted project's page is gone, so leave for Projects. Replace, not
  // push: going back must not land on "Project not found". The list keeps the
  // project until then, so the page does not flash that state on the way out.
  const onProjectDeleted = useCallback(() => {
    setManageProject((previous) => ({
      ...previous,
      dialog: null,
      closedCount: liveDeleteCount,
    }))
    router.replace(PROJECTS_PATH)
  }, [router, liveDeleteCount])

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
        muted={!projectKey}
      />
    ),
    [projects, projectKey, onSelectProject, onNewProject]
  )

  const p2: TicketsP2Callbacks = {
    onOpenTicket,
    onNewTicket,
    onNewTicketInStatus: onNewTicket,
    onNewTicketInMilestone,
    onNewMilestone,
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
    tickets,
    matchesFilters,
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
        onTicketSaved={onTicketSaved}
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
          initialMilestone={
            newTicket.preset ? newTicket.preset.milestone : initialMilestone
          }
          initialKind={newTicket.kind}
          initialParent={newTicket.preset?.parent ?? null}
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
