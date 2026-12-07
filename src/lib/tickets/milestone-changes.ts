import type { MilestoneGroups } from "@/lib/tickets/milestone-groups"
import { compareMilestoneOrder } from "@/lib/tickets/milestone-order"
import type { TicketStatus } from "@/lib/tickets/status"

/**
 * The groups as shown while milestone `id` plays its completion sequence
 * (milestone focus design 5.3): its section, already done in data, stays in
 * its old open slot until the sequence releases it to the Done group.
 */
export function holdCompleting(groups: MilestoneGroups, id: string | null): MilestoneGroups {
  const held = id === null ? undefined : groups.done.find((section) => section.milestone?.id === id)
  if (!held?.milestone) return groups
  const milestone = held.milestone
  const index = groups.open.findIndex((section) => compareMilestoneOrder(milestone, section.milestone!) < 0)
  const open = [...groups.open]
  open.splice(index === -1 ? open.length : index, 0, held)
  return { ...groups, open, done: groups.done.filter((section) => section !== held) }
}

/**
 * The motion entries as shown while milestone `heldId` plays its completion
 * sequence: the held section is still out of the Done group, so the
 * `"done-label"` count leaves it out (and the label is gone when it was the
 * only one). The view renders `Done N` from `holdCompleting`, so this keeps
 * the label's count from ticking before the release changes it.
 */
export function holdDoneLabel(entries: readonly SectionEntry[], heldId: string | null): readonly SectionEntry[] {
  if (heldId === null) return entries
  const held = entries.some((entry) => entry.kind === "section" && entry.id === heldId && entry.status === "done")
  if (!held) return entries
  const shown: SectionEntry[] = []
  for (const entry of entries) {
    if (entry.kind === "section" && entry.id === "done-label") {
      const count = entry.done - 1
      if (count > 0) shown.push({ ...entry, done: count, total: count })
    } else {
      shown.push(entry)
    }
  }
  return shown
}

/**
 * One item of the Milestones view in render order (milestone focus design
 * 5.4): a section head (a milestone, `"none"` for No milestone, or
 * `"done-label"` for the Done group's label, whose `done` is its count) or a
 * row inside a section (`section` is the milestone id or `"none"`).
 */
export type SectionEntry =
  | { kind: "section"; id: string; status: TicketStatus | null; done: number; total: number }
  | { kind: "row"; id: string; section: string; status: TicketStatus }

export type SectionChanges = {
  /** Rows still in the same section whose status changed (so they re-sort). */
  reordered: string[]
  /** Rows new to their section: created, re-parented in, or filtered in. */
  arrived: string[]
  /** Rows gone from their section: deleted, re-parented out, or filtered out. */
  departed: string[]
  /** Rows that were shown before and whose status became Done. */
  intoDone: string[]
  /** Milestones whose own status became Done. */
  completed: string[]
  /** Section heads present in both lists whose done or total count changed. */
  ticked: string[]
}

type RowEntry = Extract<SectionEntry, { kind: "row" }>
type HeadEntry = Extract<SectionEntry, { kind: "section" }>

/**
 * What changed between two renders of the Milestones view, for its live
 * motion. A row that changes section is a departure plus an arrival, never
 * a move. Lists follow `next` order (departures follow `previous` order).
 */
export function detectSectionChanges(
  previous: readonly SectionEntry[],
  next: readonly SectionEntry[]
): SectionChanges {
  const rowsBefore = new Map<string, RowEntry>()
  const headsBefore = new Map<string, HeadEntry>()
  for (const entry of previous) {
    if (entry.kind === "row") rowsBefore.set(entry.id, entry)
    else headsBefore.set(entry.id, entry)
  }
  const rowsAfter = new Map<string, RowEntry>()
  const changes: SectionChanges = {
    reordered: [],
    arrived: [],
    departed: [],
    intoDone: [],
    completed: [],
    ticked: [],
  }

  for (const entry of next) {
    if (entry.kind === "section") {
      const before = headsBefore.get(entry.id)
      if (!before) continue
      if (before.status !== null && before.status !== "done" && entry.status === "done") {
        changes.completed.push(entry.id)
      }
      if (before.done !== entry.done || before.total !== entry.total) changes.ticked.push(entry.id)
      continue
    }
    rowsAfter.set(entry.id, entry)
    const before = rowsBefore.get(entry.id)
    if (!before || before.section !== entry.section) {
      changes.arrived.push(entry.id)
      continue
    }
    if (before.status === entry.status) continue
    changes.reordered.push(entry.id)
    if (entry.status === "done") changes.intoDone.push(entry.id)
  }

  for (const [id, before] of rowsBefore) {
    if (rowsAfter.get(id)?.section !== before.section) changes.departed.push(id)
  }
  return changes
}
