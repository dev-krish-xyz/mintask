import type { ApiErrorCode } from "@/lib/tickets/types"

/**
 * An expected failure with an API error code and HTTP status.
 * Route handlers turn it into `{ error: { code, message } }`; anything else
 * thrown by the data layer is an unexpected `500 internal`.
 * Messages are safe to show to the caller: they never contain keys or bodies.
 */
export class TicketError extends Error {
  readonly code: ApiErrorCode
  readonly status: number

  constructor(code: ApiErrorCode, status: number, message: string) {
    super(message)
    this.name = "TicketError"
    this.code = code
    this.status = status
  }
}

export function isTicketError(error: unknown): error is TicketError {
  return error instanceof TicketError
}

export const badRequest = (message: string) =>
  new TicketError("bad_request", 400, message)

export const notFound = (message: string) =>
  new TicketError("not_found", 404, message)

export const conflict = (message: string) =>
  new TicketError("conflict", 409, message)

export const validationFailed = (message: string) =>
  new TicketError("validation_failed", 422, message)

const UNIQUE_VIOLATION = "23505"

type PgLikeError = { code?: unknown; constraint?: unknown; cause?: unknown }

/**
 * True when `error` is a Postgres unique violation (SQLSTATE 23505).
 * neon-http throws a `NeonDbError` with `code` and `constraint`; drizzle wraps
 * it in a `DrizzleQueryError` whose `.cause` is the original, while
 * `db.batch` throws the `NeonDbError` directly. Both shapes are handled.
 * Pass `constraint` to match one specific constraint name.
 */
export function isUniqueViolation(error: unknown, constraint?: string) {
  let current: unknown = error
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current !== "object") return false
    const candidate = current as PgLikeError
    if (candidate.code === UNIQUE_VIOLATION) {
      return constraint === undefined || candidate.constraint === constraint
    }
    current = candidate.cause
  }
  return false
}

/** Codes and constraint names are short identifiers; anything else is dropped. */
const isIdentifier = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_.-]{1,63}$/.test(value)

/**
 * A log-safe one-line summary of an unexpected error: its name plus any
 * Postgres SQLSTATE `code` and `constraint` found along the `.cause` chain.
 * Never the message (drizzle puts the SQL and its params there), the params
 * or the stack.
 */
export function safeErrorSummary(error: unknown): string {
  const name =
    error instanceof Error
      ? error.name
      : error === null
        ? "null"
        : typeof error
  let code: string | undefined
  let constraint: string | undefined
  let current: unknown = error
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current !== "object") break
    const candidate = current as PgLikeError
    if (code === undefined && isIdentifier(candidate.code)) {
      code = candidate.code
    }
    if (constraint === undefined && isIdentifier(candidate.constraint)) {
      constraint = candidate.constraint
    }
    current = candidate.cause
  }
  const parts = [name]
  if (code) parts.push(`code=${code}`)
  if (constraint) parts.push(`constraint=${constraint}`)
  return parts.join(" ")
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Guards uuid columns so malformed ids read as "not found", not a 500. */
export function isUuid(value: string) {
  return UUID_PATTERN.test(value)
}
