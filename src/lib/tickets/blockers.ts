import type { TicketKind, TicketStatus } from "@/lib/tickets/status"

/*
 * Blocker rules, shared by the server and the board so they live in one place.
 * A blocker is cleared once it is in review or done (notes/domain ADR 0001);
 * a ticket is blocked while any of its blockers is not cleared.
 */

export const CLEARED_STATUSES: readonly TicketStatus[] = ["in_review", "done"]

export function isCleared(status: TicketStatus): boolean {
  return CLEARED_STATUSES.includes(status)
}

/** True when at least one blocker is not cleared. */
export function isBlocked(blockerStatuses: readonly TicketStatus[]): boolean {
  return blockerStatuses.some((status) => !isCleared(status))
}

/** Ready to start: `todo`, not a milestone, and not blocked. */
export function isReady(ticket: {
  status: TicketStatus
  kind: TicketKind
  blocked: boolean
}): boolean {
  return ticket.status === "todo" && ticket.kind !== "milestone" && !ticket.blocked
}

/**
 * The loop that making `ticket` wait on `blockers` would create, as the ticket
 * ids from `ticket` back to itself (`[A, B, A]`), or null when there is none.
 * `edges` maps each ticket to the tickets it waits on today; the ticket's own
 * entry is ignored because the new list replaces it. Finds a shortest loop.
 */
export function findBlockerLoop(
  edges: ReadonlyMap<string, readonly string[]>,
  ticket: string,
  blockers: readonly string[]
): string[] | null {
  // Breadth-first from each new blocker, following "waits on" edges.
  const cameFrom = new Map<string, string>()
  const queue: string[] = []
  for (const blocker of blockers) {
    if (blocker === ticket) return [ticket, ticket]
    if (cameFrom.has(blocker)) continue
    cameFrom.set(blocker, ticket)
    queue.push(blocker)
  }

  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]
    for (const next of edges.get(current) ?? []) {
      if (next === ticket) {
        const path = [ticket]
        for (let step = current; step !== ticket; step = cameFrom.get(step)!) {
          path.push(step)
        }
        path.push(ticket)
        // Built backwards from the end; the walk reads ticket → … → ticket.
        return [ticket, ...path.slice(1, -1).reverse(), ticket]
      }
      if (cameFrom.has(next)) continue
      cameFrom.set(next, current)
      queue.push(next)
    }
  }
  return null
}
