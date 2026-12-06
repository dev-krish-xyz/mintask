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

/**
 * The unique index on a milestone's name in its project (`src/db/schema.ts`).
 * A write that slips past the app check (two at once) hits it; that is the
 * same 422 as `milestoneNameTaken`, not a 409.
 */
export const MILESTONE_NAME_CONSTRAINT = "tickets_project_milestone_name"

/** 422 for a milestone name another milestone in the project already has. */
export const milestoneNameTaken = (name: string, field: string) =>
  validationFailed(
    `${field}: "${name.slice(0, 40)}" is already the name of another milestone in this project`
  )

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

type ErrorLink = PgLikeError & {
  name?: unknown
  message?: unknown
  detail?: unknown
  sourceError?: unknown
}

const MAX_TEXT = 160

/**
 * Error text fit for a log line: one line, capped, with the row values
 * Postgres quotes in details (`Key (ref)=(M0)`, `Failing row contains (…)`)
 * and messages (`invalid input syntax for type uuid: "x"`) replaced by `…`.
 */
function logText(value: string) {
  const text = value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(=|contains )\(.*\)/g, "$1(…)")
    .replace(/: "[^"]*"/g, ': "…"')
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text
}

/** Drizzle's query errors carry the SQL and its params in the message. */
const isQueryText = (message: string) => /^Failed query\b/.test(message)

/**
 * A log-safe one-line summary of an unexpected error: its name, the first
 * Postgres SQLSTATE (or Node) `code`, `constraint` and `detail`, the first
 * message, and each underlying cause, found along the `.cause` chain and
 * neon's `.sourceError`. Never drizzle's query message (the SQL and its
 * params), row values from a detail, or the stack.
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
  let detail: string | undefined
  const messages: string[] = []
  let current: unknown = error
  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current !== "object") break
    const link = current as ErrorLink
    if (code === undefined && isIdentifier(link.code)) code = link.code
    if (constraint === undefined && isIdentifier(link.constraint)) {
      constraint = link.constraint
    }
    if (detail === undefined && typeof link.detail === "string" && link.detail) {
      detail = logText(link.detail)
    }
    if (
      current instanceof Error &&
      typeof link.message === "string" &&
      link.message &&
      !isQueryText(link.message)
    ) {
      const text = logText(link.message)
      messages.push(
        messages.length === 0 ? text : `${logText(String(link.name))}: ${text}`
      )
    }
    current = link.cause ?? link.sourceError
  }
  const parts = [name]
  if (code) parts.push(`code=${code}`)
  if (constraint) parts.push(`constraint=${constraint}`)
  messages.forEach((text, index) =>
    parts.push(`${index === 0 ? "message" : "cause"}=${JSON.stringify(text)}`)
  )
  if (detail) parts.push(`detail=${JSON.stringify(detail)}`)
  return parts.join(" ")
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Guards uuid columns so malformed ids read as "not found", not a 500. */
export function isUuid(value: string) {
  return UUID_PATTERN.test(value)
}
