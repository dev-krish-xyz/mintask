import { and, asc, eq } from "drizzle-orm"

import { getDb } from "@/db"
import { projects } from "@/db/schema"
import {
  conflict,
  isUniqueViolation,
  notFound,
} from "@/lib/tickets/server/errors"
import { toProjectDTO, type ProjectRow } from "@/lib/tickets/server/map"
import type { ProjectDTO } from "@/lib/tickets/types"
import type { ProjectCreateInput } from "@/lib/tickets/validation"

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
