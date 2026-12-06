import { createHash, randomBytes } from "node:crypto"

import { eq, inArray } from "drizzle-orm"

import { getDb } from "@/db"
import { apiKeys, projects, ticketNotes, tickets } from "@/db/schema"
import type {
  ApiErrorBody,
  ImportResultDTO,
  ProjectDTO,
  TicketDetailDTO,
  TicketDTO,
  TicketNoteDTO,
} from "@/lib/tickets/types"

import { testUserId } from "../test-user-id"

/*
 * Shared helpers for API integration tests. Every test file creates its own
 * fake users (`testUserId()`), so runs never collide, and removes every row it
 * created in `cleanupUsers`.
 */

export type TestUser = {
  userId: string
  key: string
  keyId: string
  keyName: string
}

const createdUserIds = new Set<string>()

export async function createTestUser(keyName = "agent-test"): Promise<TestUser> {
  const userId = testUserId()
  createdUserIds.add(userId) // register first so a failed insert is still cleaned
  const key = await addApiKey(userId, keyName)
  createdUserIds.add(userId)
  return { userId, ...key }
}

/** Inserts an extra key for an existing user and returns the plain key. */
export async function addApiKey(userId: string, name: string) {
  const key = `mt_${randomBytes(32).toString("base64url")}`
  const [row] = await getDb()
    .insert(apiKeys)
    .values({
      userId,
      name,
      prefix: key.slice(0, 8),
      hash: createHash("sha256").update(key).digest("hex"),
    })
    .returning({ id: apiKeys.id })
  createdUserIds.add(userId)
  return { key, keyId: row.id, keyName: name }
}

export async function cleanupUsers() {
  const ids = [...createdUserIds]
  if (ids.length === 0) return
  const db = getDb()
  // Projects cascade to tickets and notes; tickets carry their own user_id, so
  // delete any left over too. One after another: concurrent deletes of the
  // same ticket rows deadlock (40P01). Each is attempted even if one fails.
  const deletes = [
    () => db.delete(projects).where(inArray(projects.userId, ids)),
    () => db.delete(tickets).where(inArray(tickets.userId, ids)),
    () => db.delete(apiKeys).where(inArray(apiKeys.userId, ids)),
  ]
  const failures: unknown[] = []
  for (const run of deletes) {
    try {
      await run()
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length > 0) throw failures[0]
  createdUserIds.clear()
}

export function request(
  method: string,
  path: string,
  key: string | null,
  body?: unknown,
  extraHeaders: Record<string, string> = {}
) {
  const headers: Record<string, string> = { "content-type": "application/json", ...extraHeaders }
  if (key) headers.authorization = `Bearer ${key}`
  return new Request(`http://test${path}`, {
    method,
    headers,
    body:
      body === undefined
        ? undefined
        : typeof body === "string"
          ? body
          : JSON.stringify(body),
  })
}

export const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

/**
 * Union of every success body the API returns, plus the error body. Tests
 * read only the fields that the endpoint under test documents.
 */
export type ApiBody = TicketDetailDTO &
  ImportResultDTO &
  ApiErrorBody & {
    tickets: TicketDTO[]
    projects: ProjectDTO[]
    project: ProjectDTO
    note: TicketNoteDTO
    /** DELETE /projects/:key: the removed key; `deleted` on tickets is the id. */
    deleted: string
  }

export async function readJson(res: Response) {
  // Read as text first so a non-JSON body produces a readable failure.
  const text = await res.text()
  try {
    return JSON.parse(text) as ApiBody
  } catch {
    throw new Error(`Response was not JSON (status ${res.status}): ${text.slice(0, 200)}`)
  }
}

export function expectError(
  res: Response,
  json: unknown,
  status: number,
  code: string
) {
  if (res.status !== status) {
    throw new Error(`Expected ${status} ${code}, got ${res.status}: ${JSON.stringify(json)}`)
  }
  const error = (json as Partial<ApiErrorBody> | null)?.error
  if (error?.code !== code || typeof error?.message !== "string") {
    throw new Error(`Bad error shape: ${JSON.stringify(json)}`)
  }
}

/** Direct DB reads for asserting state without going through the API. */
export async function dbProject(userId: string, key: string) {
  const rows = await getDb().select().from(projects).where(eq(projects.userId, userId))
  return rows.find((p) => p.key === key) ?? null
}

export async function dbTickets(projectId: string) {
  return getDb().select().from(tickets).where(eq(tickets.projectId, projectId))
}

export async function dbNotes(ticketId: string) {
  return getDb().select().from(ticketNotes).where(eq(ticketNotes.ticketId, ticketId))
}

export async function dbTicketById(id: string) {
  const rows = await getDb().select().from(tickets).where(eq(tickets.id, id))
  return rows[0] ?? null
}

export async function dbApiKey(id: string) {
  const rows = await getDb().select().from(apiKeys).where(eq(apiKeys.id, id))
  return rows[0] ?? null
}
