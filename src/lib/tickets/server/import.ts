import { randomUUID } from "node:crypto"

import { and, eq, sql } from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"
import type { PgUpdateSetSource } from "drizzle-orm/pg-core"

import { getDb } from "@/db"
import { projects, tickets } from "@/db/schema"
import { bumpProjectVersion } from "@/lib/live/version"
import { formatTicketId } from "@/lib/tickets/ids"
import {
  conflict,
  isUniqueViolation,
  notFound,
  validationFailed,
} from "@/lib/tickets/server/errors"
import type { ProjectRow, TicketRow } from "@/lib/tickets/server/map"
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
}

function planParents(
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
    return { index, item, existing, id, parentId: undefined as PlannedItem["parentId"] }
  })

  for (const plan of planned) {
    const parent = plan.item.parent
    if (parent === undefined || parent === null) {
      plan.parentId = parent
      continue
    }
    const parentId = idByRef.get(parent)
    if (!parentId) {
      throw validationFailed(
        `tickets[${plan.index}].parent: ${parent} is not in the payload or in ${project.key}`
      )
    }
    plan.parentId = parentId
  }
  return planned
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
  const rows = await db
    .select()
    .from(tickets)
    .where(and(eq(tickets.userId, userId), eq(tickets.projectId, project.id)))

  const planned = planParents(project, rows, input.tickets)
  assertNoCycles(rows, planned)

  const nextSort = sortCounters(rows)
  const creates: { plan: PlannedItem; values: TicketInsert }[] = []
  const updates: { id: string; changes: Partial<TicketInsert> }[] = []
  const actions: ImportAction[] = []

  for (const plan of planned) {
    const { item, existing } = plan
    if (existing) {
      const changes = diff(plan, existing)
      const changed = Object.keys(changes).length > 0
      if (changed) {
        updates.push({ id: existing.id, changes: model ? { ...changes, model } : changes })
      }
      actions.push(changed ? "updated" : "unchanged")
      continue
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
    await writeBatch(userId, project, creates.map((c) => c.values), updates)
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
 * One atomic batch, starting with the project's version bump. New rows go in a single INSERT; Postgres checks the
 * self-referencing parent foreign key at the end of that statement, so
 * parents and children can arrive together in any order.
 */
async function writeBatch(
  userId: string,
  project: ProjectRow,
  inserts: TicketInsert[],
  updates: { id: string; changes: Partial<TicketInsert> }[]
) {
  const db = getDb()
  const statements: BatchItem<"pg">[] = []
  if (inserts.length > 0) statements.push(db.insert(tickets).values(inserts))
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
    throw error
  }
}
