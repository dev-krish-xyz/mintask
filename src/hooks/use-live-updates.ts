"use client"

import { useEffect, useEffectEvent } from "react"

import type { LiveMode } from "@/lib/live/mode"

/** Timed version check cadence, and the fallback while the stream is down. */
export const POLL_INTERVAL_MS = 5_000
/** A hidden tab closes its stream after this long. */
export const HIDDEN_CLOSE_MS = 120_000
/** Retry after a refresh was dropped because of a local edit or drag. */
export const STALE_RETRY_MS = 1_000
/** Reopen after the browser gave up on the stream (non-stream response). */
export const REOPEN_MS = 30_000

/**
 * `applied`: the board now shows the server's tickets (and their version).
 * `stale`: dropped so it would not undo a local change in flight.
 * `failed`: the request failed or there was nothing to refresh.
 */
export type RefreshResult = "applied" | "stale" | "failed"

/** One answer from `GET /api/live?once=1`. */
export type VersionCheck =
  | { kind: "version"; version: string }
  | { kind: "gone" }
  | { kind: "failed" }

/** The parts of `EventSource` the live updates use. */
export type LiveStream = {
  readonly readyState: number
  addEventListener(type: string, listener: (event: MessageEvent) => void): void
  close(): void
}

/** `EventSource.CLOSED`, without needing `EventSource` on the server. */
const STREAM_CLOSED = 2

export type LiveEnvironment = {
  document: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">
  openStream: (url: string) => LiveStream
  fetchVersion: (url: string) => Promise<VersionCheck>
}

type LiveOptions = {
  projectKey: string
  /** The project row id; a project recreated under the same key is `gone`. */
  projectId: string
  mode: LiveMode
  /** Refetches the board's tickets with their version. */
  refresh: () => Promise<RefreshResult>
  /** The version of the tickets the board shows, or null while not loaded. */
  shownVersion: () => string | null
  /** The project no longer exists for this user. */
  onGone: () => void
  env: LiveEnvironment
}

function liveQuery(projectKey: string, projectId: string) {
  return `project=${encodeURIComponent(projectKey)}&id=${encodeURIComponent(projectId)}`
}

export function liveStreamUrl(projectKey: string, projectId: string) {
  return `/api/live?${liveQuery(projectKey, projectId)}`
}

export function liveVersionUrl(projectKey: string, projectId: string) {
  return `/api/live?${liveQuery(projectKey, projectId)}&once=1`
}

/** The version from a `version` event's data, or null when malformed. */
export function parseVersion(data: unknown): string | null {
  if (typeof data !== "string") return null
  try {
    return versionOf(JSON.parse(data))
  } catch {
    return null
  }
}

function versionOf(body: unknown): string | null {
  if (!body || typeof body !== "object") return null
  const version = (body as { version?: unknown }).version
  return typeof version === "string" && /^\d+$/.test(version) ? version : null
}

/** Whether decimal version `a` is newer than `b`. */
export function isNewerVersion(a: string, b: string) {
  return BigInt(a) > BigInt(b)
}

/**
 * Keeps one project's board current (contract: notes/plans/agi-18). The
 * server's latest version comes from the stream (stream mode) or a version
 * check every 5 s (poll mode, and stream mode while the stream is down). The
 * tickets are refetched only while that version is newer than the one the
 * board shows. Returns the cleanup.
 */
export function startLiveUpdates({
  projectKey,
  projectId,
  mode,
  refresh,
  shownVersion,
  onGone,
  env,
}: LiveOptions): () => void {
  const { document } = env
  let stopped = false

  // The newest version the server reported.
  let lastVersion: string | null = null
  // One refresh at a time; when it ends the version is compared again.
  let refreshing = false
  let retryTimer: ReturnType<typeof setTimeout> | null = null

  function scheduleRetry(ms: number) {
    if (retryTimer !== null || stopped) return
    retryTimer = setTimeout(() => {
      retryTimer = null
      checkBoard()
    }, ms)
  }

  /** Refreshes when the server is ahead of what the board shows. */
  function checkBoard() {
    if (stopped || refreshing || lastVersion === null) return
    const shown = shownVersion()
    if (shown === null) {
      // The board is still loading; compare once it has a version.
      scheduleRetry(STALE_RETRY_MS)
      return
    }
    if (isNewerVersion(lastVersion, shown)) void runRefresh()
  }

  async function runRefresh() {
    refreshing = true
    let result: RefreshResult = "failed"
    try {
      result = await refresh()
    } catch {
      result = "failed"
    }
    refreshing = false
    if (stopped) return
    if (result === "applied") {
      // A version reported meanwhile may still be ahead.
      checkBoard()
    } else {
      // Dropped for a local change (soon over) or failed: try again later.
      scheduleRetry(result === "stale" ? STALE_RETRY_MS : POLL_INTERVAL_MS)
    }
  }

  function noteVersion(version: string) {
    if (lastVersion === null || isNewerVersion(version, lastVersion)) {
      lastVersion = version
    }
    checkBoard()
  }

  function gone() {
    if (stopped) return
    stopAll()
    onGone()
  }

  const isVisible = () => document.visibilityState === "visible"

  // Version check: poll mode, and stream mode's fallback.
  let checking = false
  async function pollVersion() {
    if (stopped || checking) return
    checking = true
    let answer: VersionCheck = { kind: "failed" }
    try {
      answer = await env.fetchVersion(liveVersionUrl(projectKey, projectId))
    } catch {
      answer = { kind: "failed" }
    }
    checking = false
    if (stopped) return
    if (answer.kind === "gone") gone()
    else if (answer.kind === "version") noteVersion(answer.version)
  }

  let pollTimer: ReturnType<typeof setInterval> | null = null
  function startPolling() {
    if (pollTimer !== null || !isVisible()) return
    pollTimer = setInterval(() => void pollVersion(), POLL_INTERVAL_MS)
  }
  function stopPolling() {
    if (pollTimer === null) return
    clearInterval(pollTimer)
    pollTimer = null
  }

  let stream: LiveStream | null = null
  let connected = false
  let hiddenTimer: ReturnType<typeof setTimeout> | null = null
  let reopenTimer: ReturnType<typeof setTimeout> | null = null

  function openStream() {
    if (stream || stopped) return
    const source = env.openStream(liveStreamUrl(projectKey, projectId))
    stream = source
    connected = false

    // Every (re)connect sends the current version first, so a change made
    // while disconnected is caught by comparing it with the board's.
    source.addEventListener("open", () => {
      if (stream !== source) return
      connected = true
      stopPolling()
    })
    source.addEventListener("version", (event) => {
      if (stream !== source) return
      const version = parseVersion(event.data)
      if (version !== null) noteVersion(version)
    })
    source.addEventListener("gone", () => {
      if (stream !== source) return
      gone()
    })
    source.addEventListener("error", () => {
      if (stream !== source) return
      connected = false
      startPolling()
      if (source.readyState === STREAM_CLOSED) {
        // The browser will not retry this one (a non-stream response).
        stream = null
        source.close()
        if (reopenTimer === null) {
          reopenTimer = setTimeout(() => {
            reopenTimer = null
            if (isVisible()) openStream()
          }, REOPEN_MS)
        }
      }
    })
  }

  function closeStream() {
    if (!stream) return
    stream.close()
    stream = null
    connected = false
  }

  function clearTimer(timer: ReturnType<typeof setTimeout> | null) {
    if (timer !== null) clearTimeout(timer)
    return null
  }

  function onVisibilityChange() {
    if (stopped) return
    if (isVisible()) {
      hiddenTimer = clearTimer(hiddenTimer)
      if (mode === "poll") {
        void pollVersion()
        startPolling()
        return
      }
      if (!stream) {
        reopenTimer = clearTimer(reopenTimer)
        // Polls until connected; the stream's first version event checks.
        startPolling()
        openStream()
      } else if (!connected) {
        void pollVersion()
        startPolling()
      }
      return
    }

    stopPolling()
    if (mode === "stream" && hiddenTimer === null) {
      hiddenTimer = setTimeout(() => {
        hiddenTimer = null
        reopenTimer = clearTimer(reopenTimer)
        closeStream()
      }, HIDDEN_CLOSE_MS)
    }
  }

  function stopAll() {
    stopped = true
    stopPolling()
    hiddenTimer = clearTimer(hiddenTimer)
    reopenTimer = clearTimer(reopenTimer)
    retryTimer = clearTimer(retryTimer)
    closeStream()
    document.removeEventListener("visibilitychange", onVisibilityChange)
  }

  document.addEventListener("visibilitychange", onVisibilityChange)
  if (mode === "poll") {
    startPolling()
  } else if (isVisible()) {
    openStream()
  }
  // A hidden tab opens its stream on the first return to it.

  return stopAll
}

async function fetchVersion(url: string): Promise<VersionCheck> {
  const response = await fetch(url, { cache: "no-store" })
  if (response.status === 404) return { kind: "gone" }
  if (!response.ok) return { kind: "failed" }
  const version = versionOf(await response.json())
  return version === null ? { kind: "failed" } : { kind: "version", version }
}

function browserEnvironment(): LiveEnvironment {
  return {
    document: window.document,
    openStream: (url) => new EventSource(url),
    fetchVersion,
  }
}

type UseLiveUpdatesOptions = {
  projectKey: string | null
  projectId: string | null
  mode: LiveMode
  refresh: () => Promise<RefreshResult>
  shownVersion: () => string | null
  onGone: () => void
}

/**
 * Keeps the board current while it is open: version checks or the live
 * stream, per `mode`. Restarts when the project (key or row) or mode changes.
 */
export function useLiveUpdates({
  projectKey,
  projectId,
  mode,
  refresh,
  shownVersion,
  onGone,
}: UseLiveUpdatesOptions) {
  const onRefresh = useEffectEvent(() => refresh())
  const onShownVersion = useEffectEvent(() => shownVersion())
  const onProjectGone = useEffectEvent(() => onGone())

  useEffect(() => {
    if (!projectKey || !projectId) return
    return startLiveUpdates({
      projectKey,
      projectId,
      mode,
      refresh: () => onRefresh(),
      shownVersion: () => onShownVersion(),
      onGone: () => onProjectGone(),
      env: browserEnvironment(),
    })
  }, [projectKey, projectId, mode])
}
