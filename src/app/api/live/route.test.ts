import { randomUUID } from "node:crypto"

import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { getDb } from "@/db"
import { projects } from "@/db/schema"
import type { Hub } from "@/lib/live/hub"
import { MAX_STREAMS_PER_USER, streamLimiter } from "@/lib/live/stream-limit"
import { bumpProjectVersion } from "@/lib/live/version"
import { createProject } from "@/lib/tickets/server/projects"

import { testUserId } from "../../../../tests/test-user-id"

/*
 * GET /api/live against the Neon dev branch. The session is mocked (it reads
 * Next request headers); the project lookup, versions and hub are real.
 */

vi.mock("@/lib/auth/session", () => {
  class UnauthorizedError extends Error {}
  return { UnauthorizedError, requireReadUserId: vi.fn() }
})

const { requireReadUserId, UnauthorizedError } = await import("@/lib/auth/session")
const { GET } = await import("./route")

const userId = testUserId()
const otherUserId = testUserId()
const KEY = "LR"
let projectId: string

const liveRequest = (query: string, signal?: AbortSignal) =>
  new Request(`http://test/api/live${query}`, { signal })

const hubSize = () =>
  (globalThis as { __mintaskLiveHub?: Hub }).__mintaskLiveHub?.size() ?? 0

/** Reads SSE text until `done(text)` holds, or fails after `ms`. */
async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  done: (text: string) => boolean,
  ms = 5_000
) {
  const decoder = new TextDecoder()
  let text = ""
  const deadline = Date.now() + ms
  while (!done(text)) {
    if (Date.now() > deadline) throw new Error(`Timed out; got: ${text}`)
    const { value, done: ended } = await reader.read()
    if (ended) break
    text += decoder.decode(value, { stream: true })
  }
  return text
}

describe("GET /api/live", () => {
  beforeAll(async () => {
    projectId = (await createProject(userId, { key: KEY, name: "Live route" })).id
  })

  afterAll(async () => {
    await getDb()
      .delete(projects)
      .where(inArray(projects.userId, [userId, otherUserId]))
  })

  beforeEach(() => {
    vi.mocked(requireReadUserId).mockReset()
  })

  it("401 when signed out", async () => {
    vi.mocked(requireReadUserId).mockRejectedValue(new UnauthorizedError())
    const res = await GET(liveRequest(`?project=${KEY}`))
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ error: { code: "unauthorized" } })
  })

  it("404 when the project is not the user's", async () => {
    vi.mocked(requireReadUserId).mockResolvedValue(otherUserId)
    const res = await GET(liveRequest(`?project=${KEY}`))
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ error: { code: "not_found" } })
  })

  it("400 when the project key is missing or malformed, before any stream", async () => {
    vi.mocked(requireReadUserId).mockResolvedValue(userId)
    for (const query of ["", "?project=", "?project=A", "?project=TOOLONG1", "?project=a%0Ab"]) {
      const res = await GET(liveRequest(query))
      expect(res.status).toBe(400)
      expect(await res.json()).toMatchObject({ error: { code: "bad_request" } })
    }
    expect(hubSize()).toBe(0)
    expect(streamLimiter().count(userId)).toBe(0)
  })

  it("answers one version check as uncached JSON with the same errors", async () => {
    vi.mocked(requireReadUserId).mockResolvedValue(userId)
    const [{ version: before }] = await getDb()
      .select({ version: projects.version })
      .from(projects)
      .where(eq(projects.id, projectId))
    const res = await GET(liveRequest(`?project=${KEY}&id=${projectId}&once=1`))
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({ version: String(before) })
    expect(hubSize()).toBe(0)

    vi.mocked(requireReadUserId).mockResolvedValue(otherUserId)
    const missing = await GET(liveRequest(`?project=${KEY}&once=1`))
    expect(missing.status).toBe(404)

    vi.mocked(requireReadUserId).mockRejectedValue(new UnauthorizedError())
    const signedOut = await GET(liveRequest(`?project=${KEY}&once=1`))
    expect(signedOut.status).toBe(401)
  })

  it("404 when the key now names a different project row", async () => {
    vi.mocked(requireReadUserId).mockResolvedValue(userId)
    const stale = randomUUID()
    const check = await GET(liveRequest(`?project=${KEY}&id=${stale}&once=1`))
    expect(check.status).toBe(404)
    expect(await check.json()).toMatchObject({ error: { code: "not_found" } })
    const stream = await GET(liveRequest(`?project=${KEY}&id=${stale}`))
    expect(stream.status).toBe(404)
    expect(hubSize()).toBe(0)
  })

  it("streams the version on connect and on change, then cleans up on cancel", async () => {
    vi.mocked(requireReadUserId).mockResolvedValue(userId)
    const res = await GET(liveRequest(`?project=${KEY.toLowerCase()}`))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("text/event-stream; charset=utf-8")
    expect(res.headers.get("cache-control")).toBe("no-store, no-transform")
    expect(res.headers.get("x-accel-buffering")).toBe("no")

    const reader = res.body!.getReader()
    const first = await readUntil(reader, (t) => t.includes("event: version"))
    expect(first.startsWith("retry: 2000\n\n")).toBe(true)
    expect(first).toContain('event: version\ndata: {"version":"0"}\n\n')
    expect(hubSize()).toBe(1)

    await getDb().batch([bumpProjectVersion(projectId)])
    const next = await readUntil(reader, (t) => t.includes('{"version":"1"}'))
    expect(next).toContain('event: version\ndata: {"version":"1"}\n\n')

    await reader.cancel()
    expect(hubSize()).toBe(0)
  })

  it("cleans up when the client aborts", async () => {
    vi.mocked(requireReadUserId).mockResolvedValue(userId)
    const controller = new AbortController()
    const res = await GET(liveRequest(`?project=${KEY}`, controller.signal))
    const reader = res.body!.getReader()
    await readUntil(reader, (t) => t.includes("event: version"))
    expect(hubSize()).toBe(1)
    controller.abort()
    expect(hubSize()).toBe(0)
    expect((await reader.read()).done).toBe(true)
  })

  it("sends gone and closes when the project is deleted", async () => {
    vi.mocked(requireReadUserId).mockResolvedValue(userId)
    const gone = await createProject(userId, { key: "LG", name: "Going" })
    const res = await GET(liveRequest("?project=LG"))
    const reader = res.body!.getReader()
    await readUntil(reader, (t) => t.includes("event: version"))
    await getDb().delete(projects).where(inArray(projects.id, [gone.id]))
    const text = await readUntil(reader, (t) => t.includes("event: gone"))
    expect(text).toContain("event: gone\ndata: {}\n\n")
    expect((await reader.read()).done).toBe(true)
    expect(hubSize()).toBe(0)
  })

  it("refuses streams beyond the per-user cap until one closes", async () => {
    vi.mocked(requireReadUserId).mockResolvedValue(userId)
    const readers: ReadableStreamDefaultReader<Uint8Array>[] = []
    for (let i = 0; i < MAX_STREAMS_PER_USER; i++) {
      const res = await GET(liveRequest(`?project=${KEY}`))
      expect(res.status).toBe(200)
      readers.push(res.body!.getReader())
    }
    expect(streamLimiter().count(userId)).toBe(MAX_STREAMS_PER_USER)

    const refused = await GET(liveRequest(`?project=${KEY}`))
    expect(refused.status).toBe(429)
    expect(refused.headers.get("retry-after")).toBe("30")
    expect(refused.headers.get("cache-control")).toBe("no-store")
    expect(await refused.json()).toMatchObject({ error: { code: "rate_limited" } })
    expect(hubSize()).toBe(MAX_STREAMS_PER_USER)

    // Version checks are not streams and stay allowed.
    const check = await GET(liveRequest(`?project=${KEY}&once=1`))
    expect(check.status).toBe(200)

    await readers.pop()!.cancel()
    const again = await GET(liveRequest(`?project=${KEY}`))
    expect(again.status).toBe(200)
    readers.push(again.body!.getReader())

    await Promise.all(readers.map((reader) => reader.cancel()))
    expect(streamLimiter().count(userId)).toBe(0)
    expect(hubSize()).toBe(0)
  })
})
