import { findBlockerLoop } from "@/lib/tickets/blockers"
import {
  STATUS_RANK,
  type TicketKind,
  type TicketStatus,
} from "@/lib/tickets/status"
import type { ApiErrorCode } from "@/lib/tickets/types"

/*
 * The detail sheet's blocker picker: which tickets can be added as blockers,
 * in what order. Pure, so the picker stays a thin view over it.
 */

type CandidateTicket = {
  id: string
  key: string
  number: number
  project: string
  kind: TicketKind
  title: string
  status: TicketStatus
  blocked_by: readonly string[]
}

/**
 * `loop` is the loop adding this ticket would create, as display keys from
 * the ticket back to itself, or null when the board sees none.
 */
export type BlockerCandidate<T> = { ticket: T; loop: string[] | null }

/**
 * Same-project tickets that `ticket` could wait on, excluding itself,
 * milestones and `currentBlockers` (display keys). A non-empty query keeps
 * key-prefix matches first, then title matches, both case-insensitive.
 */
export function blockerCandidates<T extends CandidateTicket>(
  ticket: Pick<T, "id" | "key" | "project">,
  boardTickets: readonly T[],
  currentBlockers: readonly string[],
  query: string
): BlockerCandidate<T>[] {
  const eligible = boardTickets
    .filter(
      (item) =>
        item.project === ticket.project &&
        item.id !== ticket.id &&
        item.kind !== "milestone" &&
        !currentBlockers.includes(item.key)
    )
    .sort(
      (a, b) =>
        STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.number - b.number
    )

  const needle = query.trim().toLowerCase()
  const matches = needle
    ? [
        ...eligible.filter((item) => item.key.toLowerCase().startsWith(needle)),
        ...eligible.filter(
          (item) =>
            !item.key.toLowerCase().startsWith(needle) &&
            item.title.toLowerCase().includes(needle)
        ),
      ]
    : eligible

  // Waits-on edges by display key; the ticket's own entry is replaced anyway.
  const edges = new Map(boardTickets.map((item) => [item.key, item.blocked_by]))
  return matches.map((item) => ({
    ticket: item,
    loop: findBlockerLoop(edges, ticket.key, [item.key]),
  }))
}

/** The picker's message for a loop, from display keys `[A, B, A]`. */
export function loopMessage(loop: readonly string[]): string {
  return `That would create a loop: ${loop.join(" → ")}.`
}

const SAVE_FAILED = "Couldn't save blockers. Try again."

/**
 * The picker's copy for a refused blocker save; `null` means the request
 * itself failed. Matches the server's `blocked_by` validation messages.
 */
export function blockerRefusalMessage(
  error: { code: ApiErrorCode; message: string } | null
): string {
  if (!error || error.code !== "validation_failed") return SAVE_FAILED
  const message = error.message
  if (message.includes("cannot block itself")) return "A ticket can't block itself."
  const loop = /would create a loop: (.+)$/.exec(message)
  if (loop) return loopMessage(loop[1].split(" → "))
  const limit = /at most (\d+) blockers/.exec(message)
  if (limit) return `A ticket can have at most ${limit[1]} blockers.`
  return SAVE_FAILED
}
