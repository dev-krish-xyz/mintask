import { randomUUID } from "node:crypto"

import { and, eq, inArray, sql } from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"
import type { PgUpdateSetSource } from "drizzle-orm/pg-core"

import { getDb } from "@/db"
import { projects, ticketBlockers, tickets } from "@/db/schema"
import { bumpProjectVersion } from "@/lib/live/version"
import { findBlockerLoop } from "@/lib/tickets/blockers"
import { formatTicketId } from "@/lib/tickets/ids"
import {
  conflict,
  isUniqueViolation,
  MILESTONE_NAME_CONSTRAINT,
  notFound,
  validationFailed,
} from "@/lib/tickets/server/errors"
import type { ProjectRow, TicketRow } from "@/lib/tickets/server/map"
import {
  assertMilestoneNameFree,
  labelAsMilestone,
  milestoneLabel,
  relabelMilestone,
  syncMilestoneLink,
} from "@/lib/tickets/server/milestone-link"
import { appendModel } from "@/lib/tickets/server/models"
import { requireProject } from "@/lib/tickets/server/projects"
import type { TicketStatus } from "@/lib/tickets/status"
import type { ImportAction, ImportResultDTO } from "@/lib/tickets/types"
import type { ImportInput, ImportTicketInput } from "@/lib/tickets/validation"

/*
 * Bulk import keyed by ref (see docs/tickets-api.md, "Import").
 * Everything is planned in memory first; the writes then land in one atomic
 * `db.batch`. A dry run plans and validates but writes nothing.
 */

type TicketInsert = typeof tickets.$inferInsert

type PlannedItem = {
  index: number
  item: ImportTicketInput
  existing: TicketRow | undefined
  id: string
  /** undefined: leave alone; null: clear; string: parent ticket id. */
  parentId: string | null | undefined
  /** undefined: leave the links alone; otherwise the whole new list. */
  blockerIds: string[] | undefined
}

/** Blocker ids per ticket id: who each ticket in the project waits on. */
type Links = Map<string, string[]>

/** Resolves `parent` and `blocked_by` refs against the payload and the project. */
function planLinks(
  project: ProjectRow,
  rows: TicketRow[],
  items: ImportTicketInput[]
): PlannedItem[] {
  const byRef = new Map(
    rows.flatMap((row) => (row.ref ? [[row.ref, row] as const] : []))
  )
  const idByRef = new Map<string, string>(
    [...byRef].map(([ref, row]) => [ref, row.id])
  )
  const planned = items.map((item, index) => {
    const existing = byRef.get(item.ref)
    const id = existing?.id ?? randomUUID()
    idByRef.set(item.ref, id)
    const plan: PlannedItem = {
      index,
      item,
      existing,
      id,
      parentId: undefined,
      blockerIds: undefined,
    }
    return plan
  })

  // Milestones after this import, id → label, oldest first.
  const kindOf = (plan: PlannedItem) =>
    plan.item.kind ?? plan.existing?.kind ?? "task"
  const milestones = new Map<string, string | null>()
  for (const row of [...rows].sort((a, b) => a.number - b.number)) {
    if (row.kind === "milestone") milestones.set(row.id, milestoneLabel(row))
  }
  for (const plan of planned) {
    if (kindOf(plan) === "milestone") milestones.set(plan.id, plan.item.ref)
    else milestones.delete(plan.id)
  }
  // An imported milestone goes by its ref; no other milestone may have it.
  for (const plan of planned) {
    if (kindOf(plan) !== "milestone") continue
    assertMilestoneNameFree(
      { ref: plan.item.ref, milestone: null },
      plan.id,
      milestones,
      `tickets[${plan.index}].`
    )
  }

  for (const plan of planned) {
    const parent = plan.item.parent
    if (parent === undefined || parent === null) {
      plan.parentId = parent
    } else {
      const parentId = idByRef.get(parent)
      if (!parentId) {
        throw validationFailed(
          `tickets[${plan.index}].parent: ${parent} is not in the payload or in ${project.key}`
        )
      }
      plan.parentId = parentId
    }

    const current = {
      parentId: plan.existing?.parentId ?? null,
      milestone: plan.existing?.milestone ?? null,
    }
    const link = syncMilestoneLink({
      kind: kindOf(plan),
      current,
      patch: { parentId: plan.parentId, milestone: plan.item.milestone },
      milestones,
      field: `tickets[${plan.index}].`,
    })
    if (plan.parentId !== undefined || link.parentId !== current.parentId) {
      plan.parentId = link.parentId
    }
    if (plan.item.milestone !== undefined || link.milestone !== current.milestone) {
      plan.item = { ...plan.item, milestone: link.milestone }
    }

    const blockedBy = plan.item.blocked_by
    if (blockedBy === undefined) continue
    const blockerIds = new Set<string>()
    for (const ref of blockedBy) {
      const blockerId = idByRef.get(ref)
      if (!blockerId) {
        throw validationFailed(
          `tickets[${plan.index}].blocked_by: ${ref} is not in the payload or in ${project.key}`
        )
      }
      if (blockerId === plan.id) {
        throw validationFailed(
          `tickets[${plan.index}].blocked_by: a ticket cannot block itself`
        )
      }
      blockerIds.add(blockerId)
    }
    plan.blockerIds = [...blockerIds]
  }
  return planned
}

/** The project's blocker links today, read in one query. */
async function loadLinks(userId: string, projectId: string): Promise<Links> {
  const rows = await getDb()
    .select({
      ticketId: ticketBlockers.ticketId,
      blockerId: ticketBlockers.blockerId,
    })
    .from(ticketBlockers)
    .innerJoin(tickets, eq(tickets.id, ticketBlockers.ticketId))
    .where(and(eq(tickets.userId, userId), eq(tickets.projectId, projectId)))
  const links: Links = new Map()
  for (const { ticketId, blockerId } of rows) {
    links.set(ticketId, [...(links.get(ticketId) ?? []), blockerId])
  }
  return links
}

/**
 * 422 when the blocker links after this import (the project's links with the
 * payload's lists replacing theirs) would contain a loop. The message names
 * the loop by ref, or by key for a ticket without one.
 */
function assertNoBlockerLoops(
  project: ProjectRow,
  rows: TicketRow[],
  planned: PlannedItem[],
  links: Links
) {
  const edges = new Map(links)
  for (const plan of planned) {
    if (plan.blockerIds !== undefined) edges.set(plan.id, plan.blockerIds)
  }
  const names = new Map(
    rows.map((row) => [row.id, row.ref ?? formatTicketId(project.key, row.number)])
  )
  for (const plan of planned) names.set(plan.id, plan.item.ref)

  for (const plan of planned) {
    if (!plan.blockerIds?.length) continue
    const loop = findBlockerLoop(edges, plan.id, plan.blockerIds)
    if (loop) {
      throw validationFailed(
        `tickets[${plan.index}].blocked_by: would create a loop: ${loop
          .map((id) => names.get(id))
          .join(" → ")}`
      )
    }
  }
}

/** True when `plan` replaces the ticket's blocker list with a different set. */
function blockersChanged(plan: PlannedItem, links: Links): boolean {
  if (plan.blockerIds === undefined) return false
  const current = new Set(links.get(plan.id) ?? [])
  return (
    plan.blockerIds.length !== current.size ||
    plan.blockerIds.some((id) => !current.has(id))
  )
}

/** 422 when the parent links after this import would contain a cycle. */
function assertNoCycles(rows: TicketRow[], planned: PlannedItem[]) {
  const parentOf = new Map(rows.map((row) => [row.id, row.parentId]))
  for (const plan of planned) {
    if (plan.parentId !== undefined) parentOf.set(plan.id, plan.parentId)
    else if (!plan.existing) parentOf.set(plan.id, null)
  }
  for (const plan of planned) {
    let current = plan.parentId ?? null
    for (let steps = 0; current && steps <= parentOf.size; steps++) {
      if (current === plan.id) {
        throw validationFailed(
          `tickets[${plan.index}].parent: would create a cycle`
        )
      }
      current = parentOf.get(current) ?? null
    }
  }
}

/** Fields of `plan` that differ from the existing row. Never the status. */
function diff(plan: PlannedItem, row: TicketRow): Partial<TicketInsert> {
  const { item } = plan
  const changes: Partial<TicketInsert> = {}
  if (item.kind !== undefined && item.kind !== row.kind) changes.kind = item.kind
  if (item.title !== row.title) changes.title = item.title
  if (item.priority !== undefined && item.priority !== row.priority) {
    changes.priority = item.priority
  }
  if (item.due_date !== undefined && item.due_date !== row.dueDate) {
    changes.dueDate = item.due_date
  }
  if (item.milestone !== undefined && item.milestone !== row.milestone) {
    changes.milestone = item.milestone
  }
  if (item.brief_path !== undefined && item.brief_path !== row.briefPath) {
    changes.briefPath = item.brief_path
  }
  if (item.pr_url !== undefined && item.pr_url !== row.prUrl) {
    changes.prUrl = item.pr_url
  }
  if (item.body !== undefined && item.body !== row.body) changes.body = item.body
  if (item.sort_order !== undefined && item.sort_order !== row.sortOrder) {
    changes.sortOrder = item.sort_order
  }
  if (plan.parentId !== undefined && plan.parentId !== row.parentId) {
    changes.parentId = plan.parentId
  }
  return changes
}

/** Next free sort order per status column, from the project's current rows. */
function sortCounters(rows: TicketRow[]) {
  const next = new Map<TicketStatus, number>()
  for (const row of rows) {
    next.set(row.status, Math.max(next.get(row.status) ?? 0, row.sortOrder + 1))
  }
  return (status: TicketStatus) => {
    const value = next.get(status) ?? 0
    next.set(status, value + 1)
    return value
  }
}

/**
 * Imports tickets into a project by ref. New refs are created (status from
 * the payload, default backlog; kind default task); existing refs get only
 * the provided fields that differ, never the status. Re-running the same
 * payload reports every ticket unchanged. A `model` is recorded on every
 * created ticket and on every updated one, and joins their `models` if new
 * (unchanged tickets keep theirs).
 */
export async function importTickets(
  userId: string,
  input: ImportInput,
  { dryRun, model = null }: { dryRun: boolean; model?: string | null }
): Promise<ImportResultDTO> {
  const db = getDb()
  const project = await requireProject(userId, input.project)
  const hasBlockers = input.tickets.some((item) => item.blocked_by !== undefined)
  const [rows, links] = await Promise.all([
    db
      .select()
      .from(tickets)
      .where(and(eq(tickets.userId, userId), eq(tickets.projectId, project.id))),
    hasBlockers ? loadLinks(userId, project.id) : new Map<string, string[]>(),
  ])

  const planned = planLinks(project, rows, input.tickets)
  assertNoCycles(rows, planned)
  assertNoBlockerLoops(project, rows, planned, links)

  const nextSort = sortCounters(rows)
  const creates: { plan: PlannedItem; values: TicketInsert }[] = []
  const updates: { id: string; changes: Partial<TicketInsert> }[] = []
  const relinks: Relink[] = []
  const relabels: Relabel[] = []
  const actions: ImportAction[] = []

  for (const plan of planned) {
    const { item, existing } = plan
    if (existing) {
      const changes = diff(plan, existing)
      const relink = blockersChanged(plan, links)
      const changed = Object.keys(changes).length > 0 || relink
      if (changed) {
        updates.push({ id: existing.id, changes: model ? { ...changes, model } : changes })
      }
      if (relink) {
        relinks.push({ id: existing.id, blockerIds: plan.blockerIds!, replace: true })
      }
      // A milestone's children and the tickets carrying its name carry its
      // label (see relabelMilestone).
      const newLabel = labelAsMilestone({
        kind: item.kind ?? existing.kind,
        ref: item.ref,
        milestone: item.milestone !== undefined ? item.milestone : existing.milestone,
      })
      const oldLabel = labelAsMilestone(existing)
      if (newLabel !== oldLabel) {
        relabels.push({ id: existing.id, oldLabel, label: newLabel ?? null })
      }
      actions.push(changed ? "updated" : "unchanged")
      continue
    }
    if (plan.blockerIds?.length) {
      relinks.push({ id: plan.id, blockerIds: plan.blockerIds, replace: false })
    }
    const status = item.status ?? "backlog"
    creates.push({
      plan,
      values: {
        id: plan.id,
        userId,
        projectId: project.id,
        number: 0, // assigned once numbers are reserved
        ref: item.ref,
        kind: item.kind ?? "task",
        title: item.title,
        body: item.body ?? null,
        status,
        priority: item.priority ?? null,
        dueDate: item.due_date ?? null,
        milestone: item.milestone ?? null,
        parentId: plan.parentId ?? null,
        briefPath: item.brief_path ?? null,
        prUrl: item.pr_url ?? null,
        model,
        models: model ? [model] : [],
        sortOrder: item.sort_order ?? nextSort(status),
        doneAt: status === "done" ? new Date() : null,
      },
    })
    actions.push("created")
  }

  const numbers = new Map<string, number>()
  if (!dryRun && (creates.length > 0 || updates.length > 0)) {
    if (creates.length > 0) {
      const last = await reserveNumbers(userId, project, creates.length)
      creates.forEach((create, offset) => {
        const number = last - creates.length + 1 + offset
        create.values.number = number
        numbers.set(create.plan.id, number)
      })
    }
    await writeBatch(
      userId,
      project,
      creates.map((c) => c.values),
      updates,
      relinks,
      relabels
    )
  }

  const results = planned.map((plan, index) => {
    const number = plan.existing?.number ?? numbers.get(plan.id)
    return {
      ref: plan.item.ref,
      key: number === undefined ? null : formatTicketId(project.key, number),
      action: actions[index],
    }
  })
  const count = (action: ImportAction) =>
    actions.filter((value) => value === action).length

  return {
    dry_run: dryRun,
    created: count("created"),
    updated: count("updated"),
    unchanged: count("unchanged"),
    results,
  }
}

/** Reserves `count` ticket numbers; returns the last one. */
async function reserveNumbers(
  userId: string,
  project: ProjectRow,
  count: number
) {
  const [row] = await getDb()
    .update(projects)
    .set({ ticketSeq: sql`${projects.ticketSeq} + ${count}` })
    .where(and(eq(projects.id, project.id), eq(projects.userId, userId)))
    .returning({ ticketSeq: projects.ticketSeq })
  if (!row) throw notFound(`Project ${project.key} not found`)
  return row.ticketSeq
}

/**
 * A ticket's new blocker list. `replace` drops its current links first (an
 * existing ticket); a new ticket has none to drop.
 */
type Relink = { id: string; blockerIds: string[]; replace: boolean }

/**
 * A milestone whose label changed from `oldLabel` (absent or null: it was
 * none) to `label` (null: it stopped being one).
 */
type Relabel = { id: string; oldLabel: string | null | undefined; label: string | null }

/**
 * One atomic batch, starting with the project's version bump. New rows go in a single INSERT; Postgres checks the
 * self-referencing parent foreign key at the end of that statement, so
 * parents and children can arrive together in any order. Blocker links come
 * last: the old links of relinked tickets are deleted, then every new link
 * goes in one INSERT, after the tickets it points at exist.
 */
async function writeBatch(
  userId: string,
  project: ProjectRow,
  inserts: TicketInsert[],
  updates: { id: string; changes: Partial<TicketInsert> }[],
  relinks: Relink[],
  relabels: Relabel[]
) {
  const db = getDb()
  const statements: BatchItem<"pg">[] = []
  if (inserts.length > 0) statements.push(db.insert(tickets).values(inserts))
  // Relinked ids come from this project's rows or from new inserts.
  const replaced = relinks.filter((r) => r.replace).map((r) => r.id)
  const newLinks = relinks.flatMap(({ id, blockerIds }) =>
    blockerIds.map((blockerId) => ({ ticketId: id, blockerId }))
  )
  for (const { id, changes } of updates) {
    const set: PgUpdateSetSource<typeof tickets> = {
      ...changes,
      updatedAt: sql`now()`,
    }
    if (changes.model) set.models = appendModel(changes.model)
    statements.push(
      db
        .update(tickets)
        .set(set)
        .where(
          and(
            eq(tickets.id, id),
            eq(tickets.userId, userId),
            eq(tickets.projectId, project.id)
          )
        )
    )
  }
  // After the ticket updates, so children moved by this import are skipped.
  for (const { id, oldLabel, label } of relabels) {
    statements.push(relabelMilestone(userId, project.id, id, oldLabel, label))
  }
  if (replaced.length > 0) {
    statements.push(
      db.delete(ticketBlockers).where(inArray(ticketBlockers.ticketId, replaced))
    )
  }
  if (newLinks.length > 0) statements.push(db.insert(ticketBlockers).values(newLinks))
  const [first, ...rest] = statements
  if (!first) return
  try {
    // Project row first, like every board write, so writes never deadlock.
    await db.batch([bumpProjectVersion(project.id), first, ...rest])
  } catch (error) {
    if (isUniqueViolation(error, "tickets_project_ref")) {
      throw conflict(
        `A ref in this import was just created in ${project.key} by another request; retry`
      )
    }
    if (isUniqueViolation(error, MILESTONE_NAME_CONSTRAINT)) {
      throw validationFailed(
        `A milestone name in this import was just taken in ${project.key} by another request`
      )
    }
    throw error
  }
}
