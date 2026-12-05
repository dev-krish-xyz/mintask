import { and, asc, eq, sql } from "drizzle-orm"

import { getDb } from "@/db"
import { projects, tickets } from "@/db/schema"
import {
  conflict,
  isUniqueViolation,
  notFound,
} from "@/lib/tickets/server/errors"
import { toProjectDTO, type ProjectRow } from "@/lib/tickets/server/map"
import type { ProjectDeleteResultDTO, ProjectDTO } from "@/lib/tickets/types"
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
