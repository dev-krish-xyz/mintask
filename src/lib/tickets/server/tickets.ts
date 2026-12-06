import {
  and,
  asc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"
import { alias, type PgUpdateSetSource } from "drizzle-orm/pg-core"

import { getDb } from "@/db"
import { projects, ticketBlockers, ticketNotes, tickets } from "@/db/schema"
import { findBlockerLoop, isReady } from "@/lib/tickets/blockers"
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
  MILESTONE_NAME_CONSTRAINT,
  milestoneNameTaken,
  notFound,
  validationFailed,
} from "@/lib/tickets/server/errors"
import {
  toTicketDTO,
  toTicketNoteDTO,
  type ProjectRow,
  type TicketRecord,
} from "@/lib/tickets/server/map"
import {
  assertMilestoneNameFree,
  labelAsMilestone,
  milestoneLabel,
  relabelMilestone,
  syncMilestoneLink,
} from "@/lib/tickets/server/milestone-link"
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
 * Owned tickets with their project key, parent number, child and note counts
 * and blockers. The counts and blockers are correlated subqueries on indexed
 * keys (`tickets_parent_id_idx`, `ticket_notes_ticket_id_idx`, the
 * `ticket_blockers` primary key), so a list is still one round trip.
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
      blockers: sql<TicketRecord["blockers"]>`(
        select coalesce(
          json_agg(
            json_build_object('number', bt.number, 'status', bt.status)
            order by bt.number
          ),
          '[]'::json
        )
        from ticket_blockers b join tickets bt on bt.id = b.blocker_id
        where b.ticket_id = ${tickets.id} and bt.user_id = ${userId}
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

type ProjectRef = Pick<ProjectRow, "id" | "key">
type Lookup = { by: "number"; number: number } | { by: "ref"; ref: string }

/**
 * How to find a linked ticket (`parent` or a `blocked_by` entry) in `project`:
 * an address in the project, or a bare ref in it. `otherProject` marks a value
 * that also reads as another project's address, so a miss names that. 422
 * when the value can only point at another project or is no ticket id at all.
 */
function lookupInProject(
  project: ProjectRef,
  value: string,
  field: string
): { lookup: Lookup; otherProject: boolean } {
  const parsed = parseTicketAddress(value)
  if (parsed && parsed.projectKey === project.key) {
    const lookup: Lookup =
      parsed.by === "number"
        ? { by: "number", number: parsed.number }
        : { by: "ref", ref: parsed.ref }
    return { lookup, otherProject: false }
  }
  // A bare ref; refs such as `AB-1` also parse as an address elsewhere.
  if (REF_PATTERN.test(value)) {
    return { lookup: { by: "ref", ref: value }, otherProject: parsed !== null }
  }
  if (parsed) throw validationFailed(`${field}: must be in the same project`)
  throw validationFailed(`${field}: "${value.slice(0, 80)}" is not a ticket id or ref`)
}

const lookupMatch = (lookup: Lookup) =>
  lookup.by === "number"
    ? eq(tickets.number, lookup.number)
    : eq(tickets.ref, lookup.ref)

const notInProject = (
  project: ProjectRef,
  value: string,
  field: string,
  otherProject: boolean
) =>
  validationFailed(
    otherProject
      ? `${field}: must be in the same project`
      : `${field}: ${value} not found in ${project.key}`
  )

/**
 * Resolves a `parent` input (an address in the same project or a bare ref in
 * it) to a ticket id. 422 when it is missing or in another project.
 */
async function resolveParentId(
  userId: string,
  project: ProjectRef,
  value: string
): Promise<string> {
  const { lookup, otherProject } = lookupInProject(project, value, "parent")
  const [row] = await getDb()
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        eq(tickets.userId, userId),
        eq(tickets.projectId, project.id),
        lookupMatch(lookup)
      )
    )
    .limit(1)
  if (row) return row.id
  throw notInProject(project, value, "parent", otherProject)
}

/** The project's milestone tickets, id → label, oldest first. */
async function loadMilestones(
  userId: string,
  projectId: string
): Promise<Map<string, string | null>> {
  const rows = await getDb()
    .select({ id: tickets.id, ref: tickets.ref, milestone: tickets.milestone })
    .from(tickets)
    .where(
      and(
        eq(tickets.userId, userId),
        eq(tickets.projectId, projectId),
        eq(tickets.kind, "milestone")
      )
    )
    .orderBy(asc(tickets.number))
  return new Map(rows.map((row) => [row.id, milestoneLabel(row)]))
}

type Blocker = { id: string; number: number }

/**
 * Resolves a `blocked_by` list, by the same rules as `parent`, in one query.
 * Entries naming the same ticket collapse into one. 422 on the first entry
 * that is missing or in another project.
 */
async function resolveBlockers(
  userId: string,
  project: ProjectRef,
  values: readonly string[]
): Promise<Blocker[]> {
  if (values.length === 0) return []
  const wanted = [...new Set(values)].map((value) => ({
    value,
    ...lookupInProject(project, value, "blocked_by"),
  }))
  const numbers = wanted.flatMap(({ lookup }) =>
    lookup.by === "number" ? [lookup.number] : []
  )
  const refs = wanted.flatMap(({ lookup }) =>
    lookup.by === "ref" ? [lookup.ref] : []
  )
  const rows = await getDb()
    .select({ id: tickets.id, number: tickets.number, ref: tickets.ref })
    .from(tickets)
    .where(
      and(
        eq(tickets.userId, userId),
        eq(tickets.projectId, project.id),
        or(
          numbers.length > 0 ? inArray(tickets.number, numbers) : undefined,
          refs.length > 0 ? inArray(tickets.ref, refs) : undefined
        )
      )
    )

  const found = new Map<string, Blocker>()
  for (const { value, lookup, otherProject } of wanted) {
    const row = rows.find((r) =>
      lookup.by === "number" ? r.number === lookup.number : r.ref === lookup.ref
    )
    if (!row) throw notInProject(project, value, "blocked_by", otherProject)
    found.set(row.id, { id: row.id, number: row.number })
  }
  return [...found.values()]
}

/**
 * 422 when `ticket` would wait on itself, directly or through a loop of
 * blockers; the message names the loop. Reads the project's links in one
 * query. Runs before the write: neon-http has no interactive transactions.
 */
async function assertNoBlockerLoop(
  userId: string,
  projectKey: string,
  ticket: { id: string; number: number; projectId: string },
  blockers: readonly Blocker[]
) {
  if (blockers.some((blocker) => blocker.id === ticket.id)) {
    throw validationFailed("blocked_by: a ticket cannot block itself")
  }
  if (blockers.length === 0) return

  const links = await getDb()
    .select({
      ticketId: ticketBlockers.ticketId,
      blockerId: ticketBlockers.blockerId,
      number: tickets.number,
    })
    .from(ticketBlockers)
    .innerJoin(tickets, eq(tickets.id, ticketBlockers.ticketId))
    .where(
      and(eq(tickets.userId, userId), eq(tickets.projectId, ticket.projectId))
    )

  const edges = new Map<string, string[]>()
  const numbers = new Map<string, number>([[ticket.id, ticket.number]])
  for (const link of links) {
    edges.set(link.ticketId, [...(edges.get(link.ticketId) ?? []), link.blockerId])
    numbers.set(link.ticketId, link.number)
  }
  for (const blocker of blockers) numbers.set(blocker.id, blocker.number)

  const loop = findBlockerLoop(
    edges,
    ticket.id,
    blockers.map((blocker) => blocker.id)
  )
  if (loop) {
    // Every ticket on the loop waits on the next, so each has a known number.
    const keys = loop.map((id) => formatTicketId(projectKey, numbers.get(id)!))
    throw validationFailed(`blocked_by: would create a loop: ${keys.join(" → ")}`)
  }
}

/** A Postgres `uuid[]` literal; ids come from the database, so they are safe. */
const uuidArray = (ids: readonly string[]) => `{${ids.join(",")}}`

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

/**
 * Maps a unique ref violation to 409, and a milestone name violation (a
 * clashing write that landed between the app check and this one) to the same
 * 422 as the app check; returns other errors unchanged. `milestone` is the
 * written ticket's ref and label, for the name in that message.
 */
function writeConflict(
  error: unknown,
  projectKey: string,
  milestone: { ref: string | null; milestone: string | null }
) {
  if (isUniqueViolation(error, REF_CONSTRAINT)) {
    return conflict(`Ref ${milestone.ref ?? "(none)"} is already taken in ${projectKey}`)
  }
  if (isUniqueViolation(error, MILESTONE_NAME_CONSTRAINT)) {
    return milestoneNameTaken(
      milestoneLabel(milestone) ?? "",
      milestone.ref !== null ? "ref" : "milestone"
    )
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
  if (query.ready) {
    // Narrows the load; `isReady` below decides, blocked state included.
    conditions.push(eq(tickets.status, "todo"), ne(tickets.kind, "milestone"))
  }

  const records = await loadRecords(userId, and(...conditions))
  records.sort(byListOrder)
  const dtos = records.map(toTicketDTO)
  return query.ready ? dtos.filter(isReady) : dtos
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

/**
 * The ticket, its parent, its children, its blockers and the tickets it
 * blocks (list order), and its notes (oldest first).
 */
export async function getTicketDetail(
  userId: string,
  address: string
): Promise<TicketDetailDTO> {
  const { ticket } = await resolveRecord(userId, address)
  const db = getDb()
  const [related, noteRows] = await Promise.all([
    loadRecords(
      userId,
      or(
        eq(tickets.id, ticket.id),
        eq(tickets.parentId, ticket.id),
        ticket.parentId ? eq(tickets.id, ticket.parentId) : undefined,
        inArray(
          tickets.id,
          db
            .select({ id: ticketBlockers.blockerId })
            .from(ticketBlockers)
            .where(eq(ticketBlockers.ticketId, ticket.id))
        ),
        inArray(
          tickets.id,
          db
            .select({ id: ticketBlockers.ticketId })
            .from(ticketBlockers)
            .where(eq(ticketBlockers.blockerId, ticket.id))
        )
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
    blockers: dtos.filter((dto) => self.blocked_by.includes(dto.key)),
    blocks: dtos.filter((dto) => dto.blocked_by.includes(self.key)),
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
 * Creates a ticket at the end of its status column. The project counter bump,
 * the insert and its blocker links are one statement, so concurrent creates
 * get unique numbers. A new ticket blocks nothing yet, so it closes no loop.
 */
export async function createTicket(
  userId: string,
  input: TicketCreateInput,
  { model = null }: WriteOptions = {}
): Promise<TicketDTO> {
  const project = await requireProject(userId, input.project)
  const isMilestone = input.kind === "milestone"
  const syncsLink = !isMilestone && Boolean(input.parent || input.milestone)
  const [parentId, blockers, milestones] = await Promise.all([
    input.parent ? resolveParentId(userId, project, input.parent) : null,
    resolveBlockers(userId, project, input.blocked_by ?? []),
    syncsLink || isMilestone
      ? loadMilestones(userId, project.id)
      : new Map<string, string | null>(),
  ])
  if (isMilestone) {
    assertMilestoneNameFree(
      { ref: input.ref ?? null, milestone: input.milestone ?? null },
      null,
      milestones
    )
  }
  const link = syncMilestoneLink({
    kind: input.kind,
    current: { parentId: null, milestone: null },
    patch: {
      // An explicit null parent is kept, so a contradicting label is a 422.
      parentId: input.parent === null ? null : (parentId ?? undefined),
      milestone: input.milestone ?? undefined,
    },
    milestones,
  })
  const status = input.status
  const ref = input.ref ?? null
  const links =
    blockers.length === 0
      ? sql``
      : sql`, links as (
          insert into ticket_blockers (ticket_id, blocker_id)
          select created.id, b.id
          from created, unnest(${uuidArray(blockers.map((b) => b.id))}::uuid[]) as b (id)
        )`

  let id: string | undefined
  try {
    const result = await getDb().execute(sql`
      with n as (
        update projects set ticket_seq = ticket_seq + 1, ${VERSION_BUMP}
        where id = ${project.id}::uuid and user_id = ${userId}
        returning ticket_seq
      ), created as (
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
        ${link.milestone}::text,
        ${link.parentId}::uuid, ${input.brief_path ?? null}::text,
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
      )${links}
      select id from created
    `)
    id = result.rows[0]?.id as string | undefined
  } catch (error) {
    throw writeConflict(error, project.key, { ref, milestone: link.milestone })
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
  if (patch.brief_path !== undefined) set.briefPath = patch.brief_path
  if (patch.pr_url !== undefined) set.prUrl = patch.pr_url
  if (patch.body !== undefined) set.body = patch.body
  if (patch.sort_order !== undefined) set.sortOrder = patch.sort_order
  if (patch.status !== undefined) {
    set.status = patch.status
    set.doneAt = doneAtFor(patch.status)
  }
  let milestones: Map<string, string | null> | undefined
  if (patch.parent !== undefined || patch.milestone !== undefined) {
    let parentId: string | null | undefined
    ;[parentId, milestones] = await Promise.all([
      typeof patch.parent === "string"
        ? resolveParentId(
            userId,
            { id: ticket.projectId, key: projectKey },
            patch.parent
          )
        : patch.parent,
      loadMilestones(userId, ticket.projectId),
    ])
    if (parentId === ticket.id) {
      throw validationFailed("parent: a ticket cannot be its own parent")
    }
    const link = syncMilestoneLink({
      kind: patch.kind ?? ticket.kind,
      current: { parentId: ticket.parentId, milestone: ticket.milestone },
      patch: { parentId, milestone: patch.milestone },
      milestones,
    })
    if (link.parentId && link.parentId !== ticket.parentId) {
      await assertNoCycle(userId, ticket.id, link.parentId)
    }
    if (patch.parent !== undefined || link.parentId !== ticket.parentId) {
      set.parentId = link.parentId
    }
    if (patch.milestone !== undefined || link.milestone !== ticket.milestone) {
      set.milestone = link.milestone
    }
  }

  const db = getDb()
  // A `blocked_by` list replaces the ticket's links; left out keeps them.
  const linkWrites: BatchItem<"pg">[] = []
  if (patch.blocked_by !== undefined) {
    const blockers = await resolveBlockers(
      userId,
      { id: ticket.projectId, key: projectKey },
      patch.blocked_by
    )
    await assertNoBlockerLoop(userId, projectKey, ticket, blockers)
    linkWrites.push(
      db.delete(ticketBlockers).where(eq(ticketBlockers.ticketId, ticket.id))
    )
    if (blockers.length > 0) {
      linkWrites.push(
        db.insert(ticketBlockers).values(
          blockers.map((blocker) => ({
            ticketId: ticket.id,
            blockerId: blocker.id,
          }))
        )
      )
    }
  }

  // A milestone's children, and any ticket carrying its name, carry its label:
  // renaming it, or making it (or no longer) a milestone, rewrites theirs in
  // the same batch.
  const named = {
    kind: patch.kind ?? ticket.kind,
    ref: patch.ref !== undefined ? patch.ref : ticket.ref,
    milestone: patch.milestone !== undefined ? patch.milestone : ticket.milestone,
  }
  const oldLabel = labelAsMilestone(ticket)
  const newLabel = labelAsMilestone(named)
  if (oldLabel !== newLabel) {
    // A new name (renamed, or newly a milestone) must be free in the project.
    if (newLabel != null) {
      assertMilestoneNameFree(
        named,
        ticket.id,
        milestones ?? (await loadMilestones(userId, ticket.projectId))
      )
    }
    linkWrites.push(
      relabelMilestone(userId, ticket.projectId, ticket.id, oldLabel, newLabel ?? null)
    )
  }

  try {
    await db.batch([
      bumpProjectVersion(ticket.projectId),
      db
        .update(tickets)
        .set(set)
        .where(and(eq(tickets.id, ticket.id), eq(tickets.userId, userId))),
      ...linkWrites,
    ])
  } catch (error) {
    throw writeConflict(error, projectKey, named)
  }
  return getTicketById(userId, ticket.id)
}

/**
 * Deletes the ticket and its notes; children keep living without a parent,
 * and a milestone's children, and any ticket carrying its name, lose its
 * label.
 */
export async function deleteTicket(
  userId: string,
  address: string
): Promise<string> {
  const { ticket, projectKey } = await resolveRecord(userId, address)
  const db = getDb()
  await db.batch([
    bumpProjectVersion(ticket.projectId),
    ...(ticket.kind === "milestone"
      ? [
          relabelMilestone(
            userId,
            ticket.projectId,
            ticket.id,
            milestoneLabel(ticket),
            null
          ),
        ]
      : []),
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
