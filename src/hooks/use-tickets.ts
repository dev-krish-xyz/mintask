"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import {
  listProjectsAction,
  listTicketsAction,
  moveTicketAction,
} from "@/actions/tickets"
import { compareBoardTickets } from "@/lib/tickets/sort"
import type { TicketStatus } from "@/lib/tickets/status"
import type { ProjectDTO, TicketDTO } from "@/lib/tickets/types"

export type LoadStatus = "loading" | "error" | "ready"

const EMPTY_PROJECTS: ProjectDTO[] = []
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
    if (!base) return item
    return {
      ...item,
      progress: {
        done: Math.max(0, base.done + doneDelta),
        total: Math.max(0, base.total + totalDelta),
      },
    }
  })
}

/**
 * Applies a child's change (`before` to `after`, either may be null for a
 * create or delete) to its parent milestones' `done/total` progress.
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

  return {
    status,
    projects: status === "ready" && result ? result.projects : EMPTY_PROJECTS,
    reload,
    addProject,
  }
}

type TicketsResult = {
  key: string
  attempt: number
  ok: boolean
  tickets: TicketDTO[]
}

/** Every ticket in one project, with optimistic board moves. */
export function useProjectTickets(projectKey: string | null) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<TicketsResult | null>(null)

  useEffect(() => {
    if (!projectKey) return
    let cancelled = false
    listTicketsAction({ project: projectKey })
      .then((response) => {
        if (cancelled) return
        setResult({
          key: projectKey,
          attempt,
          ok: response.ok,
          tickets: response.ok ? response.data : [],
        })
      })
      .catch(() => {
        if (!cancelled) {
          setResult({ key: projectKey, attempt, ok: false, tickets: [] })
        }
      })
    return () => {
      cancelled = true
    }
  }, [projectKey, attempt])

  const status: LoadStatus =
    !projectKey || !result || result.key !== projectKey || result.attempt !== attempt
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

  /**
   * Moves a ticket into `status` at its place among `visibleIds` (the lane's
   * visible order after the drop). Applies at once and rolls back on failure.
   */
  const move = useCallback(
    async (
      ticketId: string,
      status: TicketStatus,
      visibleIds: string[]
    ): Promise<boolean> => {
      if (!projectKey) return false
      const key = projectKey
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
      return false
    },
    [projectKey, updateTickets]
  )

  /**
   * Inserts or replaces a ticket after create or edit, and keeps the
   * progress of its old and new parent milestones in step.
   */
  const applyTicket = useCallback(
    (ticket: TicketDTO) => {
      if (!projectKey) return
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

  /** Drops a deleted ticket; its children lose their parent. */
  const removeTicket = useCallback(
    (ticketId: string) => {
      if (!projectKey) return
      updateTickets(projectKey, (current) => {
        const removed = current.find((item) => item.id === ticketId) ?? null
        const next = current
          .filter((item) => item.id !== ticketId)
          .map((item) =>
            item.parent_id === ticketId
              ? { ...item, parent_id: null, parent: null }
              : item
          )
        return adjustParentProgress(next, removed, null)
      })
    },
    [projectKey, updateTickets]
  )

  return { status, tickets, reload, move, applyTicket, removeTicket }
}
