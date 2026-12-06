import type { z } from "zod"

import {
  badRequest,
  isTicketError,
  safeErrorSummary,
  TicketError,
  validationFailed,
} from "@/lib/tickets/server/errors"
import { authenticateApiKey, type ApiKeyPrincipal } from "@/lib/tickets/server/keys"
import type { ApiErrorCode } from "@/lib/tickets/types"
import { modelSchema } from "@/lib/tickets/validation"

/*
 * Shared plumbing for the `/api/v1` route handlers: Bearer-key auth, safe JSON
 * parsing, Zod validation and the `{ error: { code, message } }` envelope.
 * Handlers stay thin wrappers over `@/lib/tickets/server`.
 */

const NO_STORE = { "cache-control": "no-store" }

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: NO_STORE })
}

function errorResponse(status: number, code: ApiErrorCode, message: string) {
  return json({ error: { code, message } }, status)
}

type IdParams = { params: Promise<{ id: string }> }

type Context<P> = {
  request: Request
  principal: ApiKeyPrincipal
  params: P
}

/**
 * Wraps a handler with key auth and error mapping. `TicketError`s keep their
 * status and code; anything else is a generic `500 internal`.
 */
function wrap<P, Args extends unknown[]>(
  getParams: (...args: Args) => Promise<P>,
  handler: (context: Context<P>) => Promise<Response>
) {
  return async (request: Request, ...args: Args): Promise<Response> => {
    try {
      const principal = await authenticateApiKey(request.headers.get("authorization"))
      if (!principal) {
        return errorResponse(401, "unauthorized", "Missing, unknown or revoked API key")
      }
      const params = await getParams(...args)
      return await handler({ request, principal, params })
    } catch (error) {
      if (isTicketError(error)) {
        return errorResponse(error.status, error.code, error.message)
      }
      // Summary only: the DB error's code, message and redacted detail, never
      // drizzle's SQL params, the body, headers or key.
      console.error(
        `[api/v1] ${request.method} ${routePattern(request)} failed: ${safeErrorSummary(error)}`
      )
      return errorResponse(500, "internal", "Something went wrong")
    }
  }
}

/**
 * The route pattern (`/api/v1/tickets/:id`, `/api/v1/projects/:id`), never
 * the caller's ticket id or project key.
 */
function routePattern(request: Request) {
  return new URL(request.url).pathname.replace(
    /^(\/api\/v1\/(?:tickets\/(?!import$)|projects\/))[^/]+/,
    "$1:id"
  )
}

/** A handler for a route without dynamic segments. */
export function apiHandler(handler: (context: Context<undefined>) => Promise<Response>) {
  return wrap(async () => undefined, handler)
}

/** A handler for a `[id]` route; `params.id` is the ticket address. */
export function apiIdHandler(handler: (context: Context<{ id: string }>) => Promise<Response>) {
  return wrap(async (context: IdParams) => context.params, handler)
}

function formatIssues(error: z.ZodError) {
  return error.issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.map(String).join(".")
      return path ? `${path}: ${issue.message}` : issue.message
    })
    .join("; ")
}

/** Validates `value` with `schema`, or throws `422 validation_failed`. */
export function validate<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value)
  if (!result.success) throw validationFailed(formatIssues(result.error))
  return result.data
}

/**
 * The AI model named by the `X-Mintask-Model` header, or null when the header
 * is absent. A present but malformed value (including empty) is refused with
 * `422 validation_failed` before anything is written.
 */
export function readModel(request: Request): string | null {
  const value = request.headers.get("x-mintask-model")
  if (value === null) return null
  const result = modelSchema.safeParse(value)
  if (!result.success) {
    throw validationFailed(`X-Mintask-Model: ${result.error.issues[0]?.message}`)
  }
  return result.data
}

/** Default body limit. Import allows more (`IMPORT_MAX_BODY_BYTES`). */
export const MAX_BODY_BYTES = 1024 * 1024
/** Kept under Vercel's 4.5 MB request limit. */
export const IMPORT_MAX_BODY_BYTES = 4 * 1024 * 1024

const payloadTooLarge = (maxBytes: number) =>
  new TicketError(
    "payload_too_large",
    413,
    `Request body must be at most ${maxBytes / (1024 * 1024)} MB`
  )

/**
 * Reads the body as UTF-8 text, stopping as soon as it passes `maxBytes`, so
 * an oversized or chunked body is refused without being buffered in full.
 */
async function readText(request: Request, maxBytes: number) {
  const declared = Number(request.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw payloadTooLarge(maxBytes)
  }
  if (!request.body) return ""
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw payloadTooLarge(maxBytes)
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString("utf8")
}

/**
 * Reads the body as JSON (`400 bad_request` if it is not), then validates it.
 * Bodies over the limit (1 MB unless `maxBytes` says otherwise) are refused
 * with `413 payload_too_large`.
 */
export async function readBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  { maxBytes = MAX_BODY_BYTES }: { maxBytes?: number } = {}
): Promise<z.output<S>> {
  const text = await readText(request, maxBytes)
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw badRequest("Request body must be valid JSON")
  }
  return validate(schema, body)
}
