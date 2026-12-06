"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import {
  listBoardTicketsAction,
  listProjectsAction,
  listProjectSummariesAction,
  moveTicketAction,
} from "@/actions/tickets"
import { useLiveUpdates, type RefreshResult } from "@/hooks/use-live-updates"
import type { LiveMode } from "@/lib/live/mode"
import { compareBoardTickets } from "@/lib/tickets/sort"
import type { TicketStatus } from "@/lib/tickets/status"
import type {
  ProjectDTO,
  ProjectSummaryDTO,
  TicketDTO,
} from "@/lib/tickets/types"

export type LoadStatus = "loading" | "error" | "ready"

const EMPTY_PROJECTS: ProjectDTO[] = []
const EMPTY_SUMMARIES: ProjectSummaryDTO[] = []
const EMPTY_TICKETS: TicketDTO[] = []

/** Board column order: sort order, then ticket number. */
export function compareBoardOrder(a: TicketDTO, b: TicketDTO) {
  return compareBoardTickets(
    { milestone: a.milestone, sortOrder: a.sort_order, number: a.number },
    { milestone: b.milestone, sortOrder: b.sort_order, number: b.number }
  )
}

/**
 * The full new order of `status` in the project after a drop, given the
 * order of the visible (filtered) cards in that lane. Hidden tickets keep
 * their places; the moved ticket lands next to its visible neighbour.
 */
export function fullColumnOrder(
  tickets: TicketDTO[],
  ticketId: string,
  status: TicketStatus,
  visibleIds: string[]
) {
  const column = tickets
    .filter((ticket) => ticket.status === status && ticket.id !== ticketId)
    .sort(compareBoardOrder)
    .map((ticket) => ticket.id)
  const index = visibleIds.indexOf(ticketId)
  const previous = index > 0 ? visibleIds[index - 1] : null
  const next =
    index >= 0 && index < visibleIds.length - 1 ? visibleIds[index + 1] : null

  let at = column.length
  if (previous && column.includes(previous)) {
    at = column.indexOf(previous) + 1
  } else if (next && column.includes(next)) {
    at = column.indexOf(next)
  }
  column.splice(at, 0, ticketId)
  return column
}

function applyMove(
  tickets: TicketDTO[],
  ticketId: string,
  status: TicketStatus,
  orderedIds: string[]
) {
  const moved = tickets.find((ticket) => ticket.id === ticketId)
  if (!moved) return tickets
  const positions = new Map(orderedIds.map((id, index) => [id, index]))
  const doneDelta =
    moved.status === status
      ? 0
      : status === "done"
        ? 1
        : moved.status === "done"
          ? -1
          : 0

  return tickets.map((ticket) => {
    let next = ticket
    if (ticket.id === ticketId) next = { ...next, status }
    const position = positions.get(ticket.id)
    if (position !== undefined && next.status === status) {
      next = { ...next, sort_order: position }
    }
    if (doneDelta !== 0 && ticket.id === moved.parent_id && next.progress) {
      next = {
        ...next,
        progress: {
          ...next.progress,
          done: Math.max(0, next.progress.done + doneDelta),
        },
      }
    }
    return next
  })
}

function shiftProgress(
  tickets: TicketDTO[],
  parentId: string,
  doneDelta: number,
  totalDelta: number
) {
  return tickets.map((item) => {
    if (item.id !== parentId) return item
    const base =
      item.progress ?? (item.kind === "milestone" ? { done: 0, total: 0 } : null)
    if (!base && totalDelta === 0) return item
    return {
      ...item,
      // Any kind of ticket can have children; only milestones show progress.
      child_count: Math.max(0, item.child_count + totalDelta),
      progress: base
        ? {
            done: Math.max(0, base.done + doneDelta),
            total: Math.max(0, base.total + totalDelta),
          }
        : item.progress,
    }
  })
}

/**
 * Applies a child's change (`before` to `after`, either may be null for a
 * create or delete) to its parents' `child_count` and, for milestones,
 * `done/total` progress.
 */
export function adjustParentProgress(
  tickets: TicketDTO[],
  before: TicketDTO | null,
  after: TicketDTO | null
) {
  const wasDone = before?.status === "done" ? 1 : 0
  const isDone = after?.status === "done" ? 1 : 0
  const oldParent = before?.parent_id ?? null
  const newParent = after?.parent_id ?? null

  if (oldParent === newParent) {
    return oldParent && wasDone !== isDone
      ? shiftProgress(tickets, oldParent, isDone - wasDone, 0)
      : tickets
  }
  let next = tickets
  if (oldParent) next = shiftProgress(next, oldParent, -wasDone, -1)
  if (newParent) next = shiftProgress(next, newParent, isDone, 1)
  return next
}

/** The signed-in user's projects. */
export function useTicketProjects() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{
    attempt: number
    ok: boolean
    projects: ProjectDTO[]
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    listProjectsAction()
      .then((response) => {
        if (cancelled) return
        setResult({
          attempt,
          ok: response.ok,
          projects: response.ok ? response.data : [],
        })
      })
      .catch(() => {
        if (!cancelled) setResult({ attempt, ok: false, projects: [] })
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  const status: LoadStatus =
    !result || result.attempt !== attempt
      ? "loading"
      : result.ok
        ? "ready"
        : "error"

  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  /** Seam for P2: add a project created in the New project dialog. */
  const addProject = useCallback((project: ProjectDTO) => {
    setResult((previous) =>
      previous && previous.ok
        ? {
            ...previous,
            projects: [
              ...previous.projects.filter((item) => item.id !== project.id),
              project,
            ].sort((a, b) => a.key.localeCompare(b.key)),
          }
        : previous
    )
  }, [])

  /** Swaps in a project the server just renamed (same id and key). */
  const replaceProject = useCallback((project: ProjectDTO) => {
    setResult((previous) =>
      previous && previous.ok
        ? {
            ...previous,
            projects: previous.projects.map((item) =>
              item.id === project.id ? project : item
            ),
          }
        : previous
    )
  }, [])

  /** Drops a project the server just deleted. */
  const removeProject = useCallback((key: string) => {
    setResult((previous) =>
      previous && previous.ok
        ? {
            ...previous,
            projects: previous.projects.filter((item) => item.key !== key),
          }
        : previous
    )
  }, [])

  return {
    status,
    projects: status === "ready" && result ? result.projects : EMPTY_PROJECTS,
    reload,
    addProject,
    replaceProject,
    removeProject,
  }
}

type SummariesState = {
  projects: ProjectSummaryDTO[] | null
  /** The last load failed and there is nothing to show. */
  failed: boolean
  /** A retry the user asked for is running. */
  retrying: boolean
}

/**
 * The signed-in user's project summaries, most recent activity first (server
 * order). Refetches when the tab becomes visible again; a refetch keeps the
 * shown list until the new one arrives, and a failed one keeps it.
 */
export function useProjectSummaries() {
  const [state, setState] = useState<SummariesState>({
    projects: null,
    failed: false,
    retrying: false,
  })
  const latest = useRef(0)

  const fetchSummaries = useCallback(() => {
    const id = ++latest.current
    const settle = (projects: ProjectSummaryDTO[] | null) => {
      if (id !== latest.current) return
      setState((previous) =>
        projects
          ? { projects, failed: false, retrying: false }
          : {
              projects: previous.projects,
              failed: previous.projects === null,
              retrying: false,
            }
      )
    }
    listProjectSummariesAction()
      .then((response) => settle(response.ok ? response.data : null))
      .catch(() => settle(null))
  }, [])

  useEffect(() => {
    fetchSummaries()
    const onVisible = () => {
      if (document.visibilityState === "visible") fetchSummaries()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      // Drops any answer still in flight.
      latest.current += 1
    }
  }, [fetchSummaries])

  const reload = useCallback(() => {
    setState((previous) => ({ ...previous, retrying: true }))
    fetchSummaries()
  }, [fetchSummaries])

  /** Swaps in a renamed project's name; the order stays. */
  const replaceProject = useCallback((project: ProjectDTO) => {
    setState((previous) => ({
      ...previous,
      projects:
        previous.projects?.map((item) =>
          item.id === project.id ? { ...item, name: project.name } : item
        ) ?? null,
    }))
  }, [])

  /** Drops a project the server just deleted. */
  const removeProject = useCallback((key: string) => {
    setState((previous) => ({
      ...previous,
      projects: previous.projects?.filter((item) => item.key !== key) ?? null,
    }))
  }, [])

  const status: LoadStatus =
    state.projects !== null ? "ready" : state.failed ? "error" : "loading"

  return {
    status,
    projects: state.projects ?? EMPTY_SUMMARIES,
    retrying: state.retrying,
    reload,
    replaceProject,
    removeProject,
  }
}

type TicketsResult = {
  /** The project row id: a project deleted and recreated with the same key gets a new one. */
  projectId: string
  key: string
  attempt: number
  ok: boolean
  tickets: TicketDTO[]
}

/**
 * Every ticket in one project, with optimistic board moves. The cache is keyed
 * by project id as well as key, so a recreated project never shows the
 * deleted one's cards. `liveMode` picks how changes made elsewhere arrive;
 * `onProjectGone` runs when live updates find the project deleted (the caller
 * reloads its project list).
 */
export function useProjectTickets(
  project: Pick<ProjectDTO, "id" | "key"> | null,
  liveMode: LiveMode,
  onProjectGone?: () => void
) {
  const projectKey = project?.key ?? null
  const projectId = project?.id ?? null
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<TicketsResult | null>(null)

  // The project version of the tickets on the board (AGI-18), set together
  // with them so live updates can compare at once, before React re-renders.
  const shownVersionRef = useRef<{ projectId: string; version: string } | null>(
    null
  )

  useEffect(() => {
    if (!projectKey || !projectId) return
    let cancelled = false
    listBoardTicketsAction(projectKey)
      .then((response) => {
        if (cancelled) return
        // A key that now names a re-created project is not this board's
        // project; live updates report it gone and the project list reloads.
        const ok = response.ok && response.data.projectId === projectId
        if (ok) {
          shownVersionRef.current = { projectId, version: response.data.version }
        }
        setResult({
          projectId,
          key: projectKey,
          attempt,
          ok,
          tickets: ok ? response.data.tickets : [],
        })
      })
      .catch(() => {
        if (!cancelled) {
          setResult({ projectId, key: projectKey, attempt, ok: false, tickets: [] })
        }
      })
    return () => {
      cancelled = true
    }
  }, [projectKey, projectId, attempt])

  const status: LoadStatus =
    !projectKey ||
    !result ||
    result.projectId !== projectId ||
    result.key !== projectKey ||
    result.attempt !== attempt
      ? "loading"
      : result.ok
        ? "ready"
        : "error"
  const tickets = status === "ready" && result ? result.tickets : EMPTY_TICKETS

  const ticketsRef = useRef(tickets)
  useEffect(() => {
    ticketsRef.current = tickets
  }, [tickets])

  const updateTickets = useCallback(
    (key: string, update: (tickets: TicketDTO[]) => TicketDTO[]) => {
      setResult((previous) =>
        previous && previous.ok && previous.key === key
          ? { ...previous, tickets: update(previous.tickets) }
          : previous
      )
    },
    []
  )

  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  // Background refresh bookkeeping. Agents change tickets through the API, so
  // the board refetches after a failed move and on live updates.
  const dragActiveRef = useRef(false)
  const movesInFlightRef = useRef(0)
  const localEditsRef = useRef(0)

  const setDragActive = useCallback((active: boolean) => {
    dragActiveRef.current = active
  }, [])

  // The project the board shows now, so a refresh that finishes after a
  // project switch never records its version for the new project.
  const currentProjectIdRef = useRef(projectId)
  useEffect(() => {
    currentProjectIdRef.current = projectId
  }, [projectId])

  /**
   * Refetches the project's tickets in place, without the loading state.
   * The result is dropped (`stale`) if a local change happened while it was
   * in flight, so it never undoes an optimistic move or a just-saved edit.
   */
  const refresh = useCallback(async (): Promise<RefreshResult> => {
    if (!projectKey || !projectId) return "failed"
    const key = projectKey
    const id = projectId
    if (movesInFlightRef.current > 0 || dragActiveRef.current) return "stale"
    const edits = localEditsRef.current
    try {
      const response = await listBoardTicketsAction(key)
      if (!response.ok) return "failed"
      // The key now names a different (re-created) project; the version
      // check reports it gone, so don't show its tickets under this one.
      if (response.data.projectId !== id) return "failed"
      if (
        currentProjectIdRef.current !== id ||
        localEditsRef.current !== edits ||
        movesInFlightRef.current > 0 ||
        dragActiveRef.current
      ) {
        return "stale"
      }
      shownVersionRef.current = { projectId: id, version: response.data.version }
      updateTickets(key, () => response.data.tickets)
      return "applied"
    } catch {
      // A background refresh failing is not worth an error state.
      return "failed"
    }
  }, [projectKey, projectId, updateTickets])

  const shownVersion = useCallback(() => {
    const shown = shownVersionRef.current
    return shown && shown.projectId === projectId ? shown.version : null
  }, [projectId])

  const onGone = useCallback(() => onProjectGone?.(), [onProjectGone])

  useLiveUpdates({
    projectKey,
    projectId,
    mode: liveMode,
    refresh,
    shownVersion,
    onGone,
  })

  /**
   * Moves a ticket into `status` at its place among `visibleIds` (the lane's
   * visible order after the drop). Applies at once and rolls back on failure,
   * then refetches so the next drag starts from the server's columns.
   */
  const move = useCallback(
    async (
      ticketId: string,
      status: TicketStatus,
      visibleIds: string[]
    ): Promise<boolean> => {
      if (!projectKey) return false
      const key = projectKey
      localEditsRef.current += 1
      movesInFlightRef.current += 1
      const before = ticketsRef.current
      const orderedIds = fullColumnOrder(before, ticketId, status, visibleIds)
      const touched = new Map(
        before
          .filter(
            (ticket) =>
              ticket.id === ticketId ||
              orderedIds.includes(ticket.id) ||
              ticket.progress !== null
          )
          .map((ticket) => [ticket.id, ticket])
      )

      updateTickets(key, (current) =>
        applyMove(current, ticketId, status, orderedIds)
      )

      let saved: TicketDTO | null = null
      try {
        const response = await moveTicketAction(ticketId, status, orderedIds)
        if (response.ok) saved = response.data
      } catch {
        saved = null
      }
      movesInFlightRef.current -= 1
      localEditsRef.current += 1

      if (saved) {
        const ticket = saved
        updateTickets(key, (current) =>
          current.map((item) => (item.id === ticket.id ? ticket : item))
        )
        return true
      }

      updateTickets(key, (current) =>
        current.map((item) => touched.get(item.id) ?? item)
      )
      if (movesInFlightRef.current === 0) void refresh()
      return false
    },
    [projectKey, updateTickets, refresh]
  )

  /**
   * Inserts or replaces a ticket after create or edit, and keeps the
   * progress of its old and new parent milestones in step.
   */
  const applyTicket = useCallback(
    (ticket: TicketDTO) => {
      if (!projectKey) return
      localEditsRef.current += 1
      updateTickets(projectKey, (current) => {
        const before = current.find((item) => item.id === ticket.id)
        const next = before
          ? current.map((item) => (item.id === ticket.id ? ticket : item))
          : [...current, ticket]
        return adjustParentProgress(next, before ?? null, ticket)
      })
    },
    [projectKey, updateTickets]
  )

  /**
   * Drops a deleted ticket; its children lose their parent and the tickets
   * it blocked stop waiting on it (the server removes those links too).
   */
  const removeTicket = useCallback(
    (ticketId: string) => {
      if (!projectKey) return
      localEditsRef.current += 1
      updateTickets(projectKey, (current) => {
        const removed = current.find((item) => item.id === ticketId) ?? null
        const next = current
          .filter((item) => item.id !== ticketId)
          .map((item) => {
            let updated = item
            if (item.parent_id === ticketId) {
              updated = { ...updated, parent_id: null, parent: null }
            }
            if (removed && item.blocked_by.includes(removed.key)) {
              updated = {
                ...updated,
                blocked_by: item.blocked_by.filter((key) => key !== removed.key),
              }
            }
            return updated
          })
        return adjustParentProgress(next, removed, null)
      })
    },
    [projectKey, updateTickets]
  )

  /** Shifts a ticket's note count after a note is added in the sheet. */
  const adjustNoteCount = useCallback(
    (ticketId: string, delta: number) => {
      if (!projectKey) return
      localEditsRef.current += 1
      updateTickets(projectKey, (current) =>
        current.map((item) =>
          item.id === ticketId
            ? { ...item, note_count: Math.max(0, item.note_count + delta) }
            : item
        )
      )
    },
    [projectKey, updateTickets]
  )

  return {
    status,
    tickets,
    reload,
    move,
    applyTicket,
    removeTicket,
    adjustNoteCount,
    setDragActive,
  }
}
