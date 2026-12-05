import {
  and,
  asc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"
import { alias, type PgUpdateSetSource } from "drizzle-orm/pg-core"

import { getDb } from "@/db"
import { projects, ticketNotes, tickets } from "@/db/schema"
import {
  formatTicketId,
  parseTicketAddress,
  REF_PATTERN,
} from "@/lib/tickets/ids"
import {
  badRequest,
  conflict,
  isUniqueViolation,
  isUuid,
  notFound,
  validationFailed,
} from "@/lib/tickets/server/errors"
import {
  toTicketDTO,
  toTicketNoteDTO,
  type ProjectRow,
  type TicketRecord,
} from "@/lib/tickets/server/map"
import { appendModel } from "@/lib/tickets/server/models"
import { bumpProjectVersion, VERSION_BUMP } from "@/lib/live/version"
import { requireProject } from "@/lib/tickets/server/projects"
import { compareBoardTickets, compareTickets } from "@/lib/tickets/sort"
import { isTicketStatus, type TicketStatus } from "@/lib/tickets/status"
import type {
  BoardTicketsDTO,
  TicketDetailDTO,
  TicketDTO,
  TicketNoteDTO,
} from "@/lib/tickets/types"
import type {
  TicketCreateInput,
  TicketListQuery,
  TicketPatchInput,
} from "@/lib/tickets/validation"

/*
 * Ticket queries. Every query is scoped by `userId`; another user's ticket
 * behaves exactly like a missing one. Notes are reached only through an owned
 * ticket. Expected failures throw `TicketError`.
 */

const REF_CONSTRAINT = "tickets_project_ref"
const parentTicket = alias(tickets, "parent_ticket")

// ---------------------------------------------------------------------------
// Loading and mapping
// ---------------------------------------------------------------------------

/**
 * Owned tickets with their project key, parent number and child and note
 * counts. The counts are correlated subqueries on indexed foreign keys
 * (`tickets_parent_id_idx`, `ticket_notes_ticket_id_idx`), so a list is still
 * one round trip.
 */
function recordsQuery(userId: string, where: SQL | undefined) {
  return getDb()
    .select({
      ticket: tickets,
      projectKey: projects.key,
      parentNumber: parentTicket.number,
      childCount: sql<number>`(
        select count(*)::int from tickets c
        where c.parent_id = ${tickets.id} and c.user_id = ${userId}
      )`,
      childDoneCount: sql<number>`(
        select count(*)::int from tickets c
        where c.parent_id = ${tickets.id} and c.user_id = ${userId}
          and c.status = 'done'
      )`,
      noteCount: sql<number>`(
        select count(*)::int from ticket_notes n
        where n.ticket_id = ${tickets.id}
      )`,
    })
    .from(tickets)
    .innerJoin(
      projects,
      and(eq(projects.id, tickets.projectId), eq(projects.userId, userId))
    )
    .leftJoin(
      parentTicket,
      and(
        eq(parentTicket.id, tickets.parentId),
        eq(parentTicket.userId, userId)
      )
    )
    .where(and(eq(tickets.userId, userId), where))
}

async function loadRecords(
  userId: string,
  where: SQL | undefined
): Promise<TicketRecord[]> {
  return recordsQuery(userId, where)
}

const byListOrder = (a: TicketRecord, b: TicketRecord) =>
  compareTickets(a.ticket, b.ticket)

async function getTicketById(userId: string, id: string): Promise<TicketDTO> {
  const records = await loadRecords(userId, eq(tickets.id, id))
  if (records.length === 0) throw notFound("Ticket not found")
  return toTicketDTO(records[0])
}

// ---------------------------------------------------------------------------
// Addressing
// ---------------------------------------------------------------------------

async function resolveRecord(
  userId: string,
  address: string
): Promise<TicketRecord> {
  const parsed = parseTicketAddress(address)
  if (!parsed) {
    throw badRequest(`Invalid ticket id "${address.trim().slice(0, 80)}"`)
  }
  const match =
    parsed.by === "number"
      ? eq(tickets.number, parsed.number)
      : eq(tickets.ref, parsed.ref)
  const [record] = await loadRecords(
    userId,
    and(eq(projects.key, parsed.projectKey), match)
  )
  if (!record) {
    const label =
      parsed.by === "number"
        ? formatTicketId(parsed.projectKey, parsed.number)
        : `${parsed.projectKey}:${parsed.ref}`
    throw notFound(`Ticket ${label} not found`)
  }
  return record
}

/** Resolves `CB-12` or `CB:M0-2` to an owned ticket. 400 if unparsable, else 404. */
export async function resolveTicket(
  userId: string,
  address: string
): Promise<TicketDTO> {
  return toTicketDTO(await resolveRecord(userId, address))
}

/**
 * Resolves a `parent` input (an address in the same project or a bare ref in
 * it) to a ticket id. 422 when it is missing or in another project.
 */
async function resolveParentId(
  userId: string,
  project: Pick<ProjectRow, "id" | "key">,
  value: string
): Promise<string> {
  const parsed = parseTicketAddress(value)
  const sameProject = parsed?.projectKey === project.key
  let match: SQL
  if (parsed && sameProject) {
    match =
      parsed.by === "number"
        ? eq(tickets.number, parsed.number)
        : eq(tickets.ref, parsed.ref)
  } else if (REF_PATTERN.test(value)) {
    // A bare ref; refs such as `AB-1` also parse as an address elsewhere.
    match = eq(tickets.ref, value)
  } else if (parsed) {
    throw validationFailed("parent: must be in the same project")
  } else {
    throw validationFailed(`parent: "${value.slice(0, 80)}" is not a ticket id or ref`)
  }

  const [row] = await getDb()
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        eq(tickets.userId, userId),
        eq(tickets.projectId, project.id),
        match
      )
    )
    .limit(1)
  if (row) return row.id
  if (parsed && !sameProject) {
    throw validationFailed("parent: must be in the same project")
  }
  throw validationFailed(`parent: ${value} not found in ${project.key}`)
}

/** 422 when making `parentId` the parent of `ticketId` would form a cycle. */
async function assertNoCycle(
  userId: string,
  ticketId: string,
  parentId: string
) {
  const result = await getDb().execute(sql`
    with recursive up (id, parent_id, depth) as (
      select id, parent_id, 1 from tickets
      where id = ${parentId}::uuid and user_id = ${userId}
      union all
      select t.id, t.parent_id, up.depth + 1
      from tickets t join up on t.id = up.parent_id
      where t.user_id = ${userId} and up.depth < 10000
    )
    select 1 as hit from up where id = ${ticketId}::uuid limit 1
  `)
  if (result.rows.length > 0) {
    throw validationFailed("parent: would create a cycle")
  }
}

/** `done_at` for a status write: kept if already done, now() on entry, else null. */
function doneAtFor(status: TicketStatus) {
  return sql`case when ${status}::text = 'done'
    then (case when ${tickets.status} = 'done' then ${tickets.doneAt} else now() end)
    else null end`
}

/** Maps a unique ref violation to 409; returns other errors unchanged. */
function refConflict(
  error: unknown,
  projectKey: string,
  ref: string | null | undefined
) {
  if (isUniqueViolation(error, REF_CONSTRAINT)) {
    return conflict(`Ref ${ref ?? "(none)"} is already taken in ${projectKey}`)
  }
  return error
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`)

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Owned tickets matching the filters, in list order (milestone, sort order,
 * number). A `project` filter for a missing project is a 404.
 */
export async function listTickets(
  userId: string,
  query: TicketListQuery
): Promise<TicketDTO[]> {
  const conditions: SQL[] = []
  if (query.project) {
    const project = await requireProject(userId, query.project)
    conditions.push(eq(tickets.projectId, project.id))
  }
  if (query.status) conditions.push(inArray(tickets.status, query.status))
  if (query.kind) conditions.push(inArray(tickets.kind, query.kind))
  if (query.priority) {
    conditions.push(inArray(tickets.priority, query.priority))
  }
  if (query.milestone) conditions.push(eq(tickets.milestone, query.milestone))
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`
    const text = or(
      ilike(tickets.title, pattern),
      ilike(tickets.body, pattern),
      ilike(tickets.ref, pattern)
    )
    if (text) conditions.push(text)
  }

  const records = await loadRecords(userId, and(...conditions))
  records.sort(byListOrder)
  return records.map(toTicketDTO)
}

/**
 * Every ticket in one project for the board (list order), with the project's
 * live-updates version (AGI-18). The version is read first and the tickets
 * second in one batch, so the version is never newer than the tickets: a
 * board that compares it with `/api/live` never misses a change. Not part of
 * the public v1 API.
 */
export async function listBoardTickets(
  userId: string,
  projectKey: string
): Promise<BoardTicketsDTO> {
  const key = projectKey.trim().toUpperCase()
  const db = getDb()
  // One round trip: the project's version first, then its tickets, so the
  // version is never newer than the list it comes with.
  const [found, records] = await db.batch([
    db
      .select({ id: projects.id, version: projects.version })
      .from(projects)
      .where(and(eq(projects.userId, userId), eq(projects.key, key)))
      .limit(1),
    recordsQuery(userId, eq(projects.key, key)),
  ])
  const [project] = found
  if (!project) throw notFound(`Project ${key} not found`)
  records.sort(byListOrder)
  return {
    projectId: project.id,
    version: String(project.version),
    // A project re-created between the two reads has a new id; keep only
    // the tickets of the row the version belongs to.
    tickets: records
      .filter((record) => record.ticket.projectId === project.id)
      .map(toTicketDTO),
  }
}

/** The ticket, its parent, its children (list order) and notes (oldest first). */
export async function getTicketDetail(
  userId: string,
  address: string
): Promise<TicketDetailDTO> {
  const { ticket } = await resolveRecord(userId, address)
  const [related, noteRows] = await Promise.all([
    loadRecords(
      userId,
      or(
        eq(tickets.id, ticket.id),
        eq(tickets.parentId, ticket.id),
        ticket.parentId ? eq(tickets.id, ticket.parentId) : undefined
      )
    ),
    getDb()
      .select()
      .from(ticketNotes)
      .where(eq(ticketNotes.ticketId, ticket.id))
      .orderBy(asc(ticketNotes.createdAt), asc(ticketNotes.id)),
  ])

  related.sort(byListOrder)
  const dtos = related.map(toTicketDTO)
  const self = dtos.find((dto) => dto.id === ticket.id)
  if (!self) throw notFound("Ticket not found")
  return {
    ticket: self,
    parent: dtos.find((dto) => dto.id === ticket.parentId) ?? null,
    children: dtos.filter(
      (dto) => dto.parent_id === ticket.id && dto.id !== ticket.id
    ),
    notes: noteRows.map(toTicketNoteDTO),
  }
}

/**
 * Options for a write. `model` is the AI model behind it (API callers only):
 * a string records it on the ticket (and note); absent or null leaves the
 * ticket's model as it was.
 */
export type WriteOptions = { model?: string | null }

/**
 * Creates a ticket at the end of its status column. The project counter bump
 * and the insert are one statement, so concurrent creates get unique numbers.
 */
export async function createTicket(
  userId: string,
  input: TicketCreateInput,
  { model = null }: WriteOptions = {}
): Promise<TicketDTO> {
  const project = await requireProject(userId, input.project)
  const parentId = input.parent
    ? await resolveParentId(userId, project, input.parent)
    : null
  const status = input.status
  const ref = input.ref ?? null

  let id: string | undefined
  try {
    const result = await getDb().execute(sql`
      with n as (
        update projects set ticket_seq = ticket_seq + 1, ${VERSION_BUMP}
        where id = ${project.id}::uuid and user_id = ${userId}
        returning ticket_seq
      )
      insert into tickets (
        user_id, project_id, number, ref, kind, title, body, status,
        priority, due_date,
        milestone, parent_id, brief_path, pr_url, model, models, sort_order,
        done_at
      )
      select
        ${userId}, ${project.id}::uuid, n.ticket_seq, ${ref}::text,
        ${input.kind}::text, ${input.title}::text, ${input.body ?? null}::text,
        ${status}::text,
        ${input.priority ?? null}::text, ${input.due_date ?? null}::date,
        ${input.milestone ?? null}::text,
        ${parentId}::uuid, ${input.brief_path ?? null}::text,
        ${input.pr_url ?? null}::text, ${model}::text,
        ${model ? sql`array[${model}::text]` : sql`'{}'::text[]`},
        (
          select coalesce(max(t.sort_order) + 1, 0) from tickets t
          where t.project_id = ${project.id}::uuid
            and t.user_id = ${userId}
            and t.status = ${status}::text
        ),
        ${status === "done" ? sql`now()` : sql`null`}
      from n
      returning id
    `)
    id = result.rows[0]?.id as string | undefined
  } catch (error) {
    throw refConflict(error, project.key, ref)
  }
  if (!id) throw notFound(`Project ${project.key} not found`)
  return getTicketById(userId, id)
}

/**
 * Applies a PATCH. Absent fields are untouched and `null` clears. Status
 * changes maintain `done_at`; `updated_at` is always bumped. A `model`
 * replaces the ticket's model and joins its `models` if new; without one both
 * are left alone.
 */
export async function updateTicket(
  userId: string,
  address: string,
  patch: TicketPatchInput,
  { model = null }: WriteOptions = {}
): Promise<TicketDTO> {
  const { ticket, projectKey } = await resolveRecord(userId, address)
  const set: PgUpdateSetSource<typeof tickets> = { updatedAt: sql`now()` }

  if (model) {
    set.model = model
    set.models = appendModel(model)
  }
  if (patch.title !== undefined) set.title = patch.title
  if (patch.kind !== undefined) set.kind = patch.kind
  if (patch.ref !== undefined) set.ref = patch.ref
  if (patch.priority !== undefined) set.priority = patch.priority
  if (patch.due_date !== undefined) set.dueDate = patch.due_date
  if (patch.milestone !== undefined) set.milestone = patch.milestone
  if (patch.brief_path !== undefined) set.briefPath = patch.brief_path
  if (patch.pr_url !== undefined) set.prUrl = patch.pr_url
  if (patch.body !== undefined) set.body = patch.body
  if (patch.sort_order !== undefined) set.sortOrder = patch.sort_order
  if (patch.status !== undefined) {
    set.status = patch.status
    set.doneAt = doneAtFor(patch.status)
  }
  if (patch.parent === null) set.parentId = null
  if (typeof patch.parent === "string") {
    const parentId = await resolveParentId(
      userId,
      { id: ticket.projectId, key: projectKey },
      patch.parent
    )
    if (parentId === ticket.id) {
      throw validationFailed("parent: a ticket cannot be its own parent")
    }
    await assertNoCycle(userId, ticket.id, parentId)
    set.parentId = parentId
  }

  const db = getDb()
  try {
    await db.batch([
      bumpProjectVersion(ticket.projectId),
      db
        .update(tickets)
        .set(set)
        .where(and(eq(tickets.id, ticket.id), eq(tickets.userId, userId))),
    ])
  } catch (error) {
    throw refConflict(error, projectKey, patch.ref)
  }
  return getTicketById(userId, ticket.id)
}

/** Deletes the ticket and its notes; children keep living without a parent. */
export async function deleteTicket(
  userId: string,
  address: string
): Promise<string> {
  const { ticket, projectKey } = await resolveRecord(userId, address)
  const db = getDb()
  await db.batch([
    bumpProjectVersion(ticket.projectId),
    db
      .delete(tickets)
      .where(and(eq(tickets.id, ticket.id), eq(tickets.userId, userId))),
  ])
  return formatTicketId(projectKey, ticket.number)
}

/**
 * Adds a note. `author` is `me` in the app, else the API key's name. A
 * `model` is stored on the note and, as the latest change, on the ticket (and
 * in its `models` if new), in one atomic batch; `updated_at` is not touched
 * either way.
 */
export async function addNote(
  userId: string,
  address: string,
  text: string,
  author: string,
  { model = null }: WriteOptions = {}
): Promise<TicketNoteDTO> {
  const { ticket } = await resolveRecord(userId, address)
  const db = getDb()
  const insert = db
    .insert(ticketNotes)
    .values({ ticketId: ticket.id, text, author, model })
    .returning()
  const bump = bumpProjectVersion(ticket.projectId)
  if (!model) {
    const [, [row]] = await db.batch([bump, insert])
    return toTicketNoteDTO(row)
  }
  const [, [row]] = await db.batch([
    bump,
    insert,
    db
      .update(tickets)
      .set({ model, models: appendModel(model) })
      .where(and(eq(tickets.id, ticket.id), eq(tickets.userId, userId))),
  ])
  return toTicketNoteDTO(row)
}

/**
 * Board drag: moves a ticket (by uuid) into `status` and reorders that
 * column. `orderedIds` is the full new order of the column in the ticket's
 * project and must include the moved ticket. Column tickets missing from it
 * (for example created meanwhile) keep their order after the listed ones.
 * All writes land in one atomic batch.
 */
export async function moveTicket(
  userId: string,
  ticketId: string,
  status: TicketStatus,
  orderedIds: string[]
): Promise<TicketDTO> {
  if (!isTicketStatus(status)) throw validationFailed("status: unknown status")
  if (!isUuid(ticketId)) throw notFound("Ticket not found")
  if (new Set(orderedIds).size !== orderedIds.length) {
    throw validationFailed("order: lists a ticket twice")
  }
  if (!orderedIds.includes(ticketId)) {
    throw validationFailed("order: must include the moved ticket")
  }

  const db = getDb()
  const [moved] = await db
    .select({ projectId: tickets.projectId })
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), eq(tickets.userId, userId)))
    .limit(1)
  if (!moved) throw notFound("Ticket not found")

  const column = await db
    .select({
      id: tickets.id,
      milestone: tickets.milestone,
      sortOrder: tickets.sortOrder,
      number: tickets.number,
    })
    .from(tickets)
    .where(
      and(
        eq(tickets.userId, userId),
        eq(tickets.projectId, moved.projectId),
        or(eq(tickets.status, status), eq(tickets.id, ticketId))
      )
    )
  // A board that is out of date can list tickets that have since left this
  // column (or never belonged to the user); drop them instead of failing.
  const known = new Set(column.map((row) => row.id))
  const order = orderedIds.filter((id) => known.has(id))

  const listed = new Set(order)
  const rest = column
    .filter((row) => !listed.has(row.id))
    .sort(compareBoardTickets)
    .map((row) => row.id)
  const finalOrder = [...order, ...rest]
  const current = new Map(column.map((row) => [row.id, row.sortOrder]))

  const ownedInProject = (id: string) =>
    and(
      eq(tickets.id, id),
      eq(tickets.userId, userId),
      eq(tickets.projectId, moved.projectId)
    )
  const first: BatchItem<"pg"> = db
    .update(tickets)
    .set({
      status,
      doneAt: doneAtFor(status),
      sortOrder: finalOrder.indexOf(ticketId),
      updatedAt: sql`now()`,
    })
    .where(ownedInProject(ticketId))
  const reorders: BatchItem<"pg">[] = finalOrder.flatMap((id, index) =>
    id === ticketId || current.get(id) === index
      ? []
      : [
          db
            .update(tickets)
            .set({ sortOrder: index, updatedAt: sql`now()` })
            .where(ownedInProject(id)),
        ]
  )

  // The project row is locked first, like every other board write (createTicket
  // bumps it before inserting), so concurrent writes never deadlock.
  await db.batch([bumpProjectVersion(moved.projectId), first, ...reorders])
  return getTicketById(userId, ticketId)
}
