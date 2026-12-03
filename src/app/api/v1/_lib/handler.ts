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
      // Summary only: never the message (it can hold SQL params), body, headers or key.
      console.error(
        `[api/v1] ${request.method} ${new URL(request.url).pathname} failed: ${safeErrorSummary(error)}`
      )
      return errorResponse(500, "internal", "Something went wrong")
    }
  }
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

const MAX_BODY_BYTES = 1024 * 1024

const payloadTooLarge = () =>
  new TicketError("payload_too_large", 413, "Request body must be at most 1 MB")

/**
 * Reads the body as JSON (`400 bad_request` if it is not), then validates it.
 * Bodies over 1 MB are refused with `413 payload_too_large`.
 */
export async function readBody<S extends z.ZodType>(
  request: Request,
  schema: S
): Promise<z.output<S>> {
  const declared = Number(request.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw payloadTooLarge()
  }
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES || Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) {
    throw payloadTooLarge()
  }
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw badRequest("Request body must be valid JSON")
  }
  return validate(schema, body)
}
