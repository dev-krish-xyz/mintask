import { json } from "@/app/api/v1/_lib/handler"
import { requireReadUserId, UnauthorizedError } from "@/lib/auth/session"
import { watchProject } from "@/lib/live/hub"
import { streamLimiter } from "@/lib/live/stream-limit"
import { isTicketError, safeErrorSummary } from "@/lib/tickets/server/errors"
import { requireProject } from "@/lib/tickets/server/projects"
import type { ApiErrorCode } from "@/lib/tickets/types"
import { projectKeySchema } from "@/lib/tickets/validation"

/*
 * GET /api/live?project=<KEY>: a Server-Sent Events stream of the project's
 * version for the signed-in user's board (AGI-18). Session cookie auth only;
 * not part of the public v1 API. Sends the version on connect and on every
 * change, a ping comment every 15 s, `gone` when the project disappears, and
 * closes cleanly after about 240 s so EventSource reconnects by itself.
 *
 * `&once=1` answers one version check instead, as JSON `{"version":"<n>"}`
 * (poll mode and the stream's fallback). `&id=<uuid>` pins the project row:
 * a project deleted and recreated under the same key is a 404 (or `gone`).
 *
 * An instance holds at most 10 streams per user and 100 in total; beyond
 * that the stream answers `429 rate_limited` with `Retry-After: 30`, and the
 * board falls back to version checks until it reopens the stream.
 */

export const maxDuration = 300

const PING_MS = 15_000
const CLOSE_AFTER_MS = 240_000
/** Matches the board's 30 s wait before it reopens a refused stream. */
const RETRY_AFTER_S = 30

const errorResponse = (status: number, code: ApiErrorCode, message: string) =>
  json({ error: { code, message } }, status)

const encoder = new TextEncoder()

const versionEvent = (version: string) =>
  `event: version\ndata: ${JSON.stringify({ version })}\n\n`

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  let userId: string
  let project
  try {
    userId = await requireReadUserId()
    const key = projectKeySchema.safeParse(params.get("project") ?? "")
    if (!key.success) return errorResponse(400, "bad_request", "Invalid project key")
    project = await requireProject(userId, key.data)
    const id = params.get("id")
    if (id !== null && id !== project.id) {
      return errorResponse(404, "not_found", `Project ${project.key} not found`)
    }
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return errorResponse(401, "unauthorized", "Not signed in")
    }
    if (isTicketError(error)) {
      return errorResponse(error.status, error.code, error.message)
    }
    console.error(`[api/live] GET failed: ${safeErrorSummary(error)}`)
    return errorResponse(500, "internal", "Something went wrong")
  }

  const projectId = project.id
  const initial = String(project.version)
  // `json` sends `Cache-Control: no-store`.
  if (params.get("once") === "1") return json({ version: initial })

  const release = streamLimiter().acquire(userId)
  if (!release) {
    const refused = errorResponse(429, "rate_limited", "Too many live streams open")
    refused.headers.set("retry-after", String(RETRY_AFTER_S))
    return refused
  }

  let stop = () => {}

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      let unsubscribe = () => {}

      const send = (text: string) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          stop()
        }
      }

      const ping = setInterval(() => send(": ping\n\n"), PING_MS)
      const end = setTimeout(() => stop(), CLOSE_AFTER_MS)

      stop = () => {
        if (closed) return
        closed = true
        release()
        unsubscribe()
        clearInterval(ping)
        clearTimeout(end)
        request.signal.removeEventListener("abort", stop)
        try {
          controller.close()
        } catch {
          // Already closed or cancelled by the client.
        }
      }

      send("retry: 2000\n\n")
      send(versionEvent(initial))

      unsubscribe = watchProject(
        projectId,
        (version) => {
          if (version === null) {
            // EventSource only dispatches events that carry data.
            send("event: gone\ndata: {}\n\n")
            stop()
            return
          }
          send(versionEvent(version))
        },
        initial
      )

      if (request.signal.aborted) stop()
      else request.signal.addEventListener("abort", stop)
    },
    cancel() {
      stop()
    },
  })

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  })
}
