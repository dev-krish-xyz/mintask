import { Agent, fetch as undiciFetch } from "undici"

import { safeErrorSummary } from "@/lib/tickets/server/errors"

/*
 * The fetch function the Neon HTTP driver sends every query through
 * (`neonConfig.fetchFunction`). It retries a brief network failure only when
 * a retry can never apply a write twice:
 *
 * - never connected (connect timeout, refused, DNS failure): always retry;
 * - cut off after connecting (reset, socket closed): retry only when every
 *   statement in the request is a plain read (starts with `select`);
 * - anything else, including every HTTP error response: never retry.
 *
 * At most 2 retries, waiting about 250ms then 1s. Each retry logs one warning.
 */

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

const NEVER_CONNECTED = new Set([
  "UND_ERR_CONNECT_TIMEOUT",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
])
const CUT_OFF = new Set(["ECONNRESET", "UND_ERR_SOCKET"])

const DELAYS_MS = [250, 1000]
const JITTER_MS = 100
const CONNECT_TIMEOUT_MS = 5000

/** Error codes along the `.cause` chain (undici puts the code on the cause). */
function causeCodes(error: unknown): string[] {
  const codes: string[] = []
  let current = error
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    const { code, cause } = current as { code?: unknown; cause?: unknown }
    if (typeof code === "string") codes.push(code)
    current = cause
  }
  return codes
}

/** True when every statement in the driver's request body is a plain read. */
function isReadOnly(body: RequestInit["body"]): boolean {
  if (typeof body !== "string") return false
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return false
  }
  const { query, queries } = (parsed ?? {}) as { query?: unknown; queries?: unknown }
  const statements = Array.isArray(queries)
    ? queries.map((item) => (item as { query?: unknown } | null)?.query)
    : [query]
  return (
    statements.length > 0 &&
    statements.every((text) => typeof text === "string" && /^select\b/i.test(text.trim()))
  )
}

function shouldRetry(error: unknown, init: RequestInit | undefined): boolean {
  const codes = causeCodes(error)
  if (codes.some((code) => NEVER_CONNECTED.has(code))) return true
  if (codes.some((code) => CUT_OFF.has(code))) return isReadOnly(init?.body)
  return false
}

let agent: Agent | undefined

/** undici's fetch with a 5s connect timeout (its default is 10s). */
const defaultFetch: FetchLike = (url, init) => {
  agent ??= new Agent({ connect: { timeout: CONNECT_TIMEOUT_MS } })
  return undiciFetch(url, {
    ...(init as Parameters<typeof undiciFetch>[1]),
    dispatcher: agent,
  }) as unknown as Promise<Response>
}

/**
 * Hides database host names and addresses in a log line. undici puts them in
 * its messages ("attempted addresses: 1.2.3.4:443, ...", "getaddrinfo
 * ENOTFOUND ep-x.neon.tech", "connect ECONNREFUSED 1.2.3.4:443").
 */
export function redactHosts(text: string): string {
  return text
    .replace(/[a-z0-9.-]+\.neon\.tech(:\d+)?/gi, "<db-host>")
    .replace(/(getaddrinfo (?:ENOTFOUND|EAI_AGAIN) )(?!<db-host>)[^\s",)]+/g, "$1<db-host>")
    .replace(/(connect E[A-Z]+ )[^\s",)]+/g, "$1<db-host>")
    .replace(
      /(attempted address(?:es)?: )[^,)"]+(?:, (?!timeout:)[^,)"]+)*/g,
      "$1<db-host>"
    )
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function createRetryingFetch({
  fetch = defaultFetch,
  wait = sleep,
}: { fetch?: FetchLike; wait?: (ms: number) => Promise<void> } = {}): FetchLike {
  return async (url, init) => {
    for (let retry = 0; ; retry++) {
      try {
        return await fetch(url, init)
      } catch (error) {
        if (retry >= DELAYS_MS.length || !shouldRetry(error, init)) throw error
        console.warn(
          `[db] retrying database request (retry ${retry + 1} of ${DELAYS_MS.length}): ${redactHosts(safeErrorSummary(error))}`
        )
        await wait(DELAYS_MS[retry] + Math.floor(Math.random() * JITTER_MS))
      }
    }
  }
}

/** The shared instance given to `neonConfig.fetchFunction`. */
export const retryingFetch = createRetryingFetch()
