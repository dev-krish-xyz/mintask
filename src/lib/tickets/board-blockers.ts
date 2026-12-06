import { isCleared } from "@/lib/tickets/blockers"
import type { TicketStatus } from "@/lib/tickets/status"

/*
 * The board's view of blockers, worked out at render time from the tickets it
 * already holds, so a drag of a blocker clears or re-blocks its dependents at
 * once. The server's `blocked` is only the fallback for blockers the board
 * does not hold.
 */

type BoardBlocker = { key: string; title: string; status: TicketStatus }

/** An open blocker; `title` is null when the board does not hold it. */
export type OpenBlocker = { key: string; title: string | null }

export function blockerState(
  ticket: { blocked_by: readonly string[]; blocked: boolean },
  byKey: ReadonlyMap<string, BoardBlocker>
): { blocked: boolean; open: OpenBlocker[] } {
  const open: OpenBlocker[] = []
  const missing: string[] = []
  for (const key of ticket.blocked_by) {
    const blocker = byKey.get(key)
    if (!blocker) missing.push(key)
    else if (!isCleared(blocker.status)) open.push({ key, title: blocker.title })
  }
  // A missing blocker may be the open one only the server knows about.
  if (missing.length > 0 && ticket.blocked) {
    open.push(...missing.map((key) => ({ key, title: null })))
  }
  return { blocked: open.length > 0, open }
}

type LinkedTicket = {
  id: string
  key: string
  number: number
  blocked_by: readonly string[]
}

/**
 * The detail sheet's "Blocked by" and "Blocks" lists. Board data is live, so
 * it wins whenever the ticket is on the board; the detail payload fills in
 * blockers the board does not hold and is the whole answer otherwise.
 */
export function blockerLists<T extends LinkedTicket>(
  ticket: Pick<T, "id" | "blocked_by">,
  boardTickets: readonly T[],
  detail: { blockers: readonly T[]; blocks: readonly T[] }
): { blockedBy: T[]; blocks: T[] } {
  const live = boardTickets.find((item) => item.id === ticket.id)
  if (!live) return { blockedBy: [...detail.blockers], blocks: [...detail.blocks] }

  const byKey = new Map(boardTickets.map((item) => [item.key, item]))
  const blockedBy = live.blocked_by.flatMap((key) => {
    const blocker =
      byKey.get(key) ?? detail.blockers.find((item) => item.key === key)
    return blocker ? [blocker] : []
  })
  const blocks = boardTickets
    .filter((item) => item.blocked_by.includes(live.key))
    .sort((a, b) => a.number - b.number)
  return { blockedBy, blocks }
}
