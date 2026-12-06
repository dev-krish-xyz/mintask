import { createHash, randomBytes } from "node:crypto"

import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm"

import { getDb } from "@/db"
import { apiKeys } from "@/db/schema"
import { conflict, isUuid, notFound } from "@/lib/tickets/server/errors"
import { toApiKeyDTO } from "@/lib/tickets/server/map"
import type { ApiKeyDTO } from "@/lib/tickets/types"
import type { ApiKeyCreateInput } from "@/lib/tickets/validation"

/*
 * Personal API keys. The full key exists only in the create response; the
 * database keeps its SHA-256 hash and an 8 character prefix for display.
 * Keys and hashes are never logged, and database errors that could carry a
 * hash in their query params are replaced before they leave this module.
 */

const KEY_PREFIX = "mt_"
const DISPLAY_PREFIX_LENGTH = 8
const LAST_USED_RESOLUTION_MS = 60_000
/** Active (not revoked) keys one user may hold at a time. */
export const MAX_ACTIVE_KEYS = 20
const BEARER_PATTERN = /^Bearer\s+(mt_[A-Za-z0-9_-]{16,128})$/i

export type ApiKeyPrincipal = { userId: string; keyId: string; keyName: string }

export function hashApiKey(key: string) {
  return createHash("sha256").update(key).digest("hex")
}

export function generateApiKey() {
  const key = KEY_PREFIX + randomBytes(32).toString("base64url")
  return {
    key,
    prefix: key.slice(0, DISPLAY_PREFIX_LENGTH),
    hash: hashApiKey(key),
  }
}

/**
 * drizzle's `DrizzleQueryError` message includes the query params, which here
 * contain a key hash. Rethrow without them, keeping only the driver error as
 * `cause` so `safeErrorSummary` can still report its SQLSTATE and constraint.
 */
export function scrubbed(message: string, error: unknown): Error {
  const cause =
    error instanceof Error && error.cause instanceof Error
      ? error.cause
      : undefined
  return new Error(message, cause ? { cause } : undefined)
}

/**
 * Resolves an `Authorization` header to the key's owner, or null when the
 * header is missing, malformed, unknown or revoked. Refreshes `last_used_at`
 * at most once a minute per key.
 */
export async function authenticateApiKey(
  authorizationHeader: string | null
): Promise<ApiKeyPrincipal | null> {
  const match = authorizationHeader
    ? BEARER_PATTERN.exec(authorizationHeader.trim())
    : null
  if (!match) return null

  const db = getDb()
  const hash = hashApiKey(match[1])

  try {
    const [row] = await db
      .select({
        id: apiKeys.id,
        userId: apiKeys.userId,
        name: apiKeys.name,
        lastUsedAt: apiKeys.lastUsedAt,
      })
      .from(apiKeys)
      .where(and(eq(apiKeys.hash, hash), isNull(apiKeys.revokedAt)))
      .limit(1)
    if (!row) return null

    const stale =
      !row.lastUsedAt ||
      Date.now() - row.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS
    if (stale) {
      await db
        .update(apiKeys)
        .set({ lastUsedAt: sql`now()` })
        .where(
          and(
            eq(apiKeys.id, row.id),
            or(
              isNull(apiKeys.lastUsedAt),
              lt(apiKeys.lastUsedAt, sql`now() - interval '60 seconds'`)
            )
          )
        )
    }

    return { userId: row.userId, keyId: row.id, keyName: row.name }
  } catch (error) {
    throw scrubbed("API key lookup failed", error)
  }
}

/** Creates a key. The returned `key` is shown once and must not be logged. */
export async function createApiKey(
  userId: string,
  input: ApiKeyCreateInput
): Promise<{ key: string; apiKey: ApiKeyDTO }> {
  const db = getDb()
  let active: number
  try {
    const [counted] = await db
      .select({ active: count() })
      .from(apiKeys)
      .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    active = counted?.active ?? 0
  } catch (error) {
    throw scrubbed("API key count failed", error)
  }
  // A soft cap: two creates racing at 19 can both pass, which is harmless.
  if (active >= MAX_ACTIVE_KEYS) {
    throw conflict(
      `You have ${MAX_ACTIVE_KEYS} active keys. Revoke one first.`
    )
  }

  const { key, prefix, hash } = generateApiKey()
  try {
    const [row] = await db
      .insert(apiKeys)
      .values({ userId, name: input.name, prefix, hash })
      .returning()
    return { key, apiKey: toApiKeyDTO(row) }
  } catch (error) {
    throw scrubbed("API key create failed", error)
  }
}

/*
 * Statement builders for `db.batch`, which neon-http runs as one transaction.
 * They are not executed here. `when` is an SQL condition checked at that
 * point in the batch, so a later statement can depend on an earlier one.
 */

export type NewApiKeyRow = {
  id: string
  userId: string
  name: string
  prefix: string
  hash: string
}

// `insert ... select` lists every column in table order; this keeps the
// select below honest if a column is ever added to `api_keys`.
const API_KEY_COLUMNS =
  "id,userId,name,prefix,hash,lastUsedAt,revokedAt,createdAt"

/** Inserts a key, but only when `when` holds. */
export function insertApiKeyWhen(row: NewApiKeyRow, when: SQL) {
  if (Object.keys(getTableColumns(apiKeys)).join(",") !== API_KEY_COLUMNS) {
    throw new Error("api_keys columns changed; update insertApiKeyWhen")
  }
  return getDb()
    .insert(apiKeys)
    .select(
      sql`select ${row.id}::uuid, ${row.userId}::text, ${row.name}::text, ${row.prefix}::text, ${row.hash}::text, null::timestamptz, null::timestamptz, now() where ${when}`
    )
}

/**
 * Revokes the key with this hash when it is an active key of `userId` (and
 * `when` holds). Anyone else's key, or a revoked one, is left alone.
 */
export function revokeActiveApiKeyByHash(
  userId: string,
  hash: string,
  when?: SQL
) {
  return getDb()
    .update(apiKeys)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(apiKeys.hash, hash),
        eq(apiKeys.userId, userId),
        isNull(apiKeys.revokedAt),
        when
      )
    )
}

/**
 * The number of active keys of `userId` other than the one with
 * `exceptHash`, as an SQL expression (the 20-key cap counts a key about to
 * be replaced as gone).
 */
export function activeKeyCountExcept(userId: string, exceptHash: string | null) {
  return sql<number>`(select count(*)::int from ${apiKeys} where ${apiKeys.userId} = ${userId} and ${apiKeys.revokedAt} is null and ${apiKeys.hash} is distinct from ${exceptHash}::text)`
}

/** Active (not revoked) keys, newest first. */
export async function listApiKeys(userId: string): Promise<ApiKeyDTO[]> {
  const rows = await getDb()
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt))
  return rows.map(toApiKeyDTO)
}

/** Revokes an active key. 404 when it is not this user's or already revoked. */
export async function revokeApiKey(
  userId: string,
  id: string
): Promise<ApiKeyDTO> {
  if (!isUuid(id)) throw notFound("API key not found")
  const [row] = await getDb()
    .update(apiKeys)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(apiKeys.id, id),
        eq(apiKeys.userId, userId),
        isNull(apiKeys.revokedAt)
      )
    )
    .returning()
  if (!row) throw notFound("API key not found")
  return toApiKeyDTO(row)
}
