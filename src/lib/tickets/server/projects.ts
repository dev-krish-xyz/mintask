import { and, asc, eq, sql } from "drizzle-orm"

import { getDb } from "@/db"
import { projects, tickets } from "@/db/schema"
import { formatTicketId } from "@/lib/tickets/ids"
import type { TicketStatus } from "@/lib/tickets/status"
import {
  conflict,
  isUniqueViolation,
  notFound,
} from "@/lib/tickets/server/errors"
import { toProjectDTO, type ProjectRow } from "@/lib/tickets/server/map"
import type {
  ProjectDeleteResultDTO,
  ProjectDTO,
  ProjectSummaryDTO,
} from "@/lib/tickets/types"
import type {
  ProjectCreateInput,
  ProjectRenameInput,
} from "@/lib/tickets/validation"

/** The user's projects, sorted by key. */
export async function listProjects(userId: string): Promise<ProjectDTO[]> {
  const rows = await getDb()
    .select()
    .from(projects)
    .where(eq(projects.userId, userId))
    .orderBy(asc(projects.key))
  return rows.map(toProjectDTO)
}

type SummaryStats = {
  backlog: number
  todo: number
  in_progress: number
  in_review: number
  done: number
}

type SummaryMilestone = {
  number: number
  ref: string | null
  title: string
  done: number
  total: number
}

type SummaryMilestoneItem = SummaryMilestone & { name: string | null; status: TicketStatus }

/**
 * The milestone order for the milestone ticket aliased `ms`, shared by the
 * current milestone and the milestones list so the two never drift.
 * The rule in src/lib/tickets/milestone-order.ts; keep them in step.
 */
const milestoneOrder = sql.raw(
  `substring(ms.ref from '[0-9]+')::numeric nulls last, ms.ref collate "C" nulls last, ms.number`
)

/** The `ms` milestone's direct children: done, and all. */
function milestoneProgress(userId: string) {
  return sql`'done', (select count(*) from tickets c
                   where c.parent_id = ms.id and c.user_id = ${userId}
                     and c.status = 'done'),
          'total', (select count(*) from tickets c
                    where c.parent_id = ms.id and c.user_id = ${userId})`
}

/**
 * The user's projects with their summaries, most recent activity first (ties
 * by key). One round trip: every figure is an aggregate in a correlated
 * subquery on the indexed project id, so no ticket rows are loaded.
 * The current milestone is the earliest milestone not done, by the number in
 * its ref (M2 before M10), then by ref, then by ticket number; the milestones
 * list holds every milestone, done ones included, in that same order.
 */
export async function listProjectSummaries(
  userId: string
): Promise<ProjectSummaryDTO[]> {
  // Drizzle leaves columns unqualified in a one-table select, where `"id"`
  // would bind to the subquery's ticket, so the outer row is named explicitly.
  const outerId = sql.raw(`"projects"."id"`)
  const lastActivity = sql<Date>`coalesce(
    (select max(t.updated_at) from tickets t
     where t.project_id = ${outerId} and t.user_id = ${userId}),
    ${projects.createdAt}
  )`
    .mapWith(projects.createdAt)
    .as("last_activity")
  const rows = await getDb()
    .select({
      project: projects,
      lastActivity,
      stats: sql<SummaryStats>`(
        select json_build_object(
          'backlog', count(*) filter (where t.status = 'backlog'),
          'todo', count(*) filter (where t.status = 'todo'),
          'in_progress', count(*) filter (where t.status = 'in_progress'),
          'in_review', count(*) filter (where t.status = 'in_review'),
          'done', count(*) filter (where t.status = 'done')
        )
        from tickets t
        where t.project_id = ${outerId} and t.user_id = ${userId}
      )`,
      models: sql<string[]>`(
        select coalesce(array_agg(distinct m order by m), '{}'::text[])
        from tickets t, unnest(t.models) as m
        where t.project_id = ${outerId} and t.user_id = ${userId}
      )`,
      milestone: sql<SummaryMilestone | null>`(
        select json_build_object(
          'number', ms.number,
          'ref', ms.ref,
          'title', ms.title,
          ${milestoneProgress(userId)}
        )
        from tickets ms
        where ms.project_id = ${outerId} and ms.user_id = ${userId}
          and ms.kind = 'milestone' and ms.status <> 'done'
        order by ${milestoneOrder}
        limit 1
      )`,
      milestones: sql<SummaryMilestoneItem[]>`(
        select coalesce(json_agg(json_build_object(
          'number', ms.number,
          'ref', ms.ref,
          'name', coalesce(ms.ref, ms.milestone),
          'title', ms.title,
          'status', ms.status,
          ${milestoneProgress(userId)}
        ) order by ${milestoneOrder}), '[]'::json)
        from tickets ms
        where ms.project_id = ${outerId} and ms.user_id = ${userId}
          and ms.kind = 'milestone'
      )`,
    })
    .from(projects)
    .where(eq(projects.userId, userId))
    .orderBy(sql`"last_activity" desc`, asc(projects.key))

  return rows.map(({ project, lastActivity, stats, models, milestone, milestones }) => {
    const counts = {
      backlog: Number(stats.backlog),
      todo: Number(stats.todo),
      in_progress: Number(stats.in_progress),
      in_review: Number(stats.in_review),
      done: Number(stats.done),
    }
    return {
      ...toProjectDTO(project),
      counts,
      total: Object.values(counts).reduce((sum, n) => sum + n, 0),
      done: counts.done,
      current_milestone: milestone
        ? {
            key: formatTicketId(project.key, milestone.number),
            ref: milestone.ref,
            title: milestone.title,
            progress: {
              done: Number(milestone.done),
              total: Number(milestone.total),
            },
          }
        : null,
      milestones: (milestones ?? []).map((m) => ({
        key: formatTicketId(project.key, m.number),
        ref: m.ref,
        name: m.name,
        title: m.title,
        status: m.status,
        progress: { done: Number(m.done), total: Number(m.total) },
      })),
      last_activity_at: lastActivity.toISOString(),
      models: models ?? [],
    }
  })
}

/** Creates a project. 409 when the user already has this key. */
export async function createProject(
  userId: string,
  input: ProjectCreateInput
): Promise<ProjectDTO> {
  try {
    const [row] = await getDb()
      .insert(projects)
      .values({ userId, key: input.key, name: input.name })
      .returning()
    return toProjectDTO(row)
  } catch (error) {
    if (isUniqueViolation(error, "projects_user_key")) {
      throw conflict(`Project key ${input.key} is already taken`)
    }
    throw error
  }
}

/**
 * Renames the user's project. Only the name changes: the key is permanent.
 * 404 when the user has no project with this key (including when another
 * user does), because the user id is part of the WHERE clause.
 */
export async function renameProject(
  userId: string,
  key: string,
  input: ProjectRenameInput
): Promise<ProjectDTO> {
  const normalized = key.trim().toUpperCase()
  const [row] = await getDb()
    .update(projects)
    // The version bump shares the statement, so live boards see the rename.
    .set({ name: input.name, version: sql`${projects.version} + 1` })
    .where(and(eq(projects.userId, userId), eq(projects.key, normalized)))
    .returning()
  if (!row) throw notFound(`Project ${normalized} not found`)
  return toProjectDTO(row)
}

/**
 * Deletes the user's project in one statement. The foreign keys cascade to
 * its tickets and their notes. The ticket count is read in RETURNING, which
 * sees the rows as they were before the cascade ran. 404 like `renameProject`.
 * Logs one audit line per delete: ids, the project key and the ticket count,
 * never the project name or an API key.
 */
export async function deleteProject(
  userId: string,
  key: string,
  audit: DeleteAudit
): Promise<ProjectDeleteResultDTO> {
  const normalized = key.trim().toUpperCase()
  const [row] = await getDb()
    .delete(projects)
    .where(and(eq(projects.userId, userId), eq(projects.key, normalized)))
    .returning({
      key: projects.key,
      // Drizzle leaves columns unqualified in RETURNING, so the outer row is
      // named explicitly; `project_id` resolves to the subquery's table.
      tickets: sql<number>`(select count(*)::int from ${tickets} where ${tickets.projectId} = "projects"."id")`,
    })
  if (!row) throw notFound(`Project ${normalized} not found`)
  const count = Number(row.tickets)
  console.info(
    `project.delete user=${userId} key=${row.key} tickets=${count} via=${audit.via} api_key_id=${audit.apiKeyId ?? "-"}`
  )
  return { deleted: row.key, tickets: count }
}

/** Where a project delete came from, for the audit log line. */
export type DeleteAudit = { via: "api" | "action"; apiKeyId?: string }

/**
 * The user's project row for a key (matched case-insensitively), or 404.
 * Returns the row because callers need its id; map with `toProjectDTO`.
 */
export async function requireProject(
  userId: string,
  key: string
): Promise<ProjectRow> {
  const normalized = key.trim().toUpperCase()
  const [row] = await getDb()
    .select()
    .from(projects)
    .where(and(eq(projects.userId, userId), eq(projects.key, normalized)))
    .limit(1)
  if (!row) throw notFound(`Project ${normalized} not found`)
  return row
}
