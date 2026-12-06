import type { TicketStatus } from "@/lib/tickets/status"

/** A card's place on the board: which lane (status) it sits in. */
export type LaneEntry = { id: string; status: TicketStatus }

export type LaneChange = { id: string; from: TicketStatus; to: TicketStatus }

export type LaneChanges = {
  /** Cards present in both lists whose lane changed, in `next` order. */
  moved: LaneChange[]
  /** Ids of the moved cards whose new lane is Done. */
  intoDone: string[]
}

/**
 * Which cards changed lane between two ticket lists (projects UI spec, card
 * motion). Cards only in one list (created, deleted, filtered in or out) are
 * not moves. `droppedIds` are cards a local drag just dropped: dnd-kit already
 * animated them, so they never count as moved.
 */
export function detectLaneChanges(
  previous: readonly LaneEntry[],
  next: readonly LaneEntry[],
  droppedIds: Iterable<string> = []
): LaneChanges {
  const before = new Map(previous.map((entry) => [entry.id, entry.status]))
  const dropped = new Set(droppedIds)
  const moved: LaneChange[] = []
  const intoDone: string[] = []
  for (const { id, status } of next) {
    const from = before.get(id)
    if (from === undefined || from === status || dropped.has(id)) continue
    moved.push({ id, from, to: status })
    if (status === "done") intoDone.push(id)
  }
  return { moved, intoDone }
}
