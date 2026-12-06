import { and, eq, ne, or, sql } from "drizzle-orm"

import { getDb } from "@/db"
import { tickets } from "@/db/schema"
import { milestoneNameTaken, validationFailed } from "@/lib/tickets/server/errors"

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
 * 422 when `milestone`, as a milestone after a write, goes by a name that
 * another milestone in `milestones` (id → label) already has. `selfId` is the
 * written ticket's own id (null for a new one), so keeping a name never
 * clashes. Unnamed milestones never clash. The message names the field the
 * name comes from (`ref`, else `milestone`), prefixed by `field`.
 */
export function assertMilestoneNameFree(
  milestone: { ref: string | null; milestone: string | null },
  selfId: string | null,
  milestones: ReadonlyMap<string, string | null>,
  field = ""
) {
  const name = milestoneLabel(milestone)
  if (name === null) return
  for (const [id, label] of milestones) {
    if (id !== selfId && label === name) {
      throw milestoneNameTaken(
        name,
        `${field}${milestone.ref !== null ? "ref" : "milestone"}`
      )
    }
  }
}

/**
 * Rewrites to `label` (null clears it) the label of every non-milestone
 * ticket in the project that is a child of the milestone or carries its old
 * name `oldLabel` (such as a brief's child), for the same batch as a write
 * that renames the milestone, turns it into another kind, or deletes it.
 * `oldLabel` is null or undefined when the ticket was no milestone or had no
 * name; then only its children change. Run it before a delete: the delete
 * clears `parent_id`.
 */
export function relabelMilestone(
  userId: string,
  projectId: string,
  milestoneId: string,
  oldLabel: string | null | undefined,
  label: string | null
) {
  const carriesIt =
    oldLabel == null
      ? eq(tickets.parentId, milestoneId)
      : or(eq(tickets.parentId, milestoneId), eq(tickets.milestone, oldLabel))
  return getDb()
    .update(tickets)
    .set({ milestone: label, updatedAt: sql`now()` })
    .where(
      and(
        carriesIt,
        eq(tickets.userId, userId),
        eq(tickets.projectId, projectId),
        ne(tickets.kind, "milestone"),
        sql`${tickets.milestone} is distinct from ${label}`
      )
    )
}

/**
 * The (parent, label) pair after a write. `milestones` maps each milestone
 * ticket's id in the project to its label. 422 when the write sets a
 * milestone parent and a non-empty label naming something else (an empty or
 * null label takes the parent's), or a null parent with a label naming a
 * milestone while the ticket has no parent or a milestone parent; `field`
 * prefixes that message (`tickets[2].` in an import).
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
    const named =
      patch.parentId === null && patch.milestone
        ? [...milestones].find(([, label]) => label === patch.milestone)
        : undefined
    if (named) {
      // Leaving a brief (any non-milestone parent) for the milestone the
      // label names moves the ticket into that milestone.
      if (current.parentId !== null && !isMilestone(current.parentId)) {
        return { parentId: named[0], milestone: named[1] }
      }
      // With no parent or a milestone parent, the label puts the ticket in a
      // milestone and the null parent takes it out.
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
    } else if (patch.parentId === null && patch.milestone === undefined) {
      if (isMilestone(current.parentId)) {
        // Leaving a milestone drops its label.
        if (current.milestone === milestones.get(current.parentId)) milestone = null
      } else if (current.milestone) {
        // Leaving a brief (or no parent) keeps the ticket in the milestone
        // its label names.
        const named = [...milestones].find(([, label]) => label === current.milestone)
        if (named) parentId = named[0]
      }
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
