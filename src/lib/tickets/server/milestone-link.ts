import { and, eq, ne, sql } from "drizzle-orm"

import { getDb } from "@/db"
import { tickets } from "@/db/schema"
import { validationFailed } from "@/lib/tickets/server/errors"

/*
 * A ticket's `milestone` label and its `parent` name the same milestone (see
 * docs/tickets-api.md, "Milestone label and parent"). Every write (create,
 * PATCH, import) runs its parent and label through `syncMilestoneLink`, so
 * the two never drift apart. Milestone tickets themselves are left alone.
 */

/** A ticket's parent id and milestone label. */
export type MilestoneLink = { parentId: string | null; milestone: string | null }

/** What a write gives: absent leaves a field alone, `null` clears it. */
export type MilestoneLinkPatch = {
  parentId?: string | null
  milestone?: string | null
}

/** The label a milestone ticket goes by: its ref, else its milestone value. */
export const milestoneLabel = (ticket: {
  ref: string | null
  milestone: string | null
}) => ticket.ref ?? ticket.milestone

/** A ticket's label as a milestone, or undefined when it is not one. */
export const labelAsMilestone = (ticket: {
  kind: string
  ref: string | null
  milestone: string | null
}) => (ticket.kind === "milestone" ? milestoneLabel(ticket) : undefined)

/**
 * Rewrites the labels of a milestone's non-milestone children to `label`
 * (null clears them), for the same batch as a write that renames the
 * milestone, turns it into another kind, or deletes it. Run it before a delete:
 * the delete clears `parent_id`.
 */
export function relabelChildren(
  userId: string,
  parentId: string,
  label: string | null
) {
  return getDb()
    .update(tickets)
    .set({ milestone: label, updatedAt: sql`now()` })
    .where(
      and(
        eq(tickets.parentId, parentId),
        eq(tickets.userId, userId),
        ne(tickets.kind, "milestone"),
        sql`${tickets.milestone} is distinct from ${label}`
      )
    )
}

/**
 * The (parent, label) pair after a write. `milestones` maps each milestone
 * ticket's id in the project to its label. 422 when the write sets a
 * milestone parent and a non-empty label naming something else (an empty or
 * null label takes the parent's); `field` prefixes that
 * message (`tickets[2].` in an import).
 */
export function syncMilestoneLink({
  kind,
  current,
  patch,
  milestones,
  field = "",
}: {
  /** The ticket's kind after the write. */
  kind: string
  current: MilestoneLink
  patch: MilestoneLinkPatch
  milestones: ReadonlyMap<string, string | null>
  field?: string
}): MilestoneLink {
  let parentId = patch.parentId !== undefined ? patch.parentId : current.parentId
  let milestone = patch.milestone !== undefined ? patch.milestone : current.milestone
  if (kind === "milestone") return { parentId, milestone }

  const isMilestone = (id: string | null): id is string =>
    id !== null && milestones.has(id)

  if (patch.parentId !== undefined) {
    if (
      patch.parentId === null &&
      patch.milestone &&
      [...milestones.values()].includes(patch.milestone)
    ) {
      // The label puts the ticket in a milestone; the null parent takes it out.
      throw validationFailed(
        `${field}parent: cannot be null while milestone "${String(patch.milestone).slice(0, 40)}" names a milestone`
      )
    }
    if (isMilestone(patch.parentId)) {
      // A milestone parent names the label. An empty label means "take the
      // parent's"; only a label naming something else is a conflict.
      const label = milestones.get(patch.parentId) ?? null
      if (patch.milestone && patch.milestone !== label) {
        throw validationFailed(
          `${field}milestone: "${String(patch.milestone).slice(0, 40)}" does not match the parent milestone ${label ?? ""}`.trim()
        )
      }
      milestone = label
    } else if (
      patch.parentId === null &&
      patch.milestone === undefined &&
      isMilestone(current.parentId) &&
      current.milestone === milestones.get(current.parentId)
    ) {
      // Leaving a milestone drops its label.
      milestone = null
    }
    // A non-milestone parent (such as a brief) leaves the label alone.
    return { parentId, milestone }
  }

  if (patch.milestone !== undefined) {
    const target =
      patch.milestone === null
        ? undefined
        : [...milestones].find(([, label]) => label === patch.milestone)?.[0]
    if (target !== undefined) {
      // Never replace a non-milestone parent.
      if (current.parentId === null || isMilestone(current.parentId)) {
        parentId = target
      }
    } else if (isMilestone(current.parentId)) {
      // The label was the explicit edit, so it wins over the old milestone.
      parentId = null
    }
  }
  return { parentId, milestone }
}
