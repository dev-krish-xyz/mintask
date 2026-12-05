import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { LiveMode } from "@/lib/live/mode"

import {
  HIDDEN_CLOSE_MS,
  isNewerVersion,
  liveStreamUrl,
  liveVersionUrl,
  parseVersion,
  POLL_INTERVAL_MS,
  REOPEN_MS,
  STALE_RETRY_MS,
  startLiveUpdates,
  type LiveStream,
  type RefreshResult,
  type VersionCheck,
} from "./use-live-updates"

class FakeStream implements LiveStream {
  readyState = 0
  closed = false
  private listeners = new Map<string, ((event: MessageEvent) => void)[]>()

  constructor(readonly url: string) {}

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  close() {
    this.closed = true
    this.readyState = 2
  }

  emit(type: string, data?: string) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ data } as MessageEvent)
    }
  }

  open() {
    this.readyState = 1
    this.emit("open")
  }

  version(value: string) {
    this.emit("version", JSON.stringify({ version: value }))
  }

  drop(readyState = 0) {
    this.readyState = readyState
    this.emit("error")
  }
}

/**
 * `server` is the project's version, `shown` the version of the tickets on
 * the board (null while loading). An applied refresh shows `server`.
 */
function setup(
  mode: LiveMode,
  options: { hidden?: boolean; shown?: string | null } = {}
) {
  let visibility: DocumentVisibilityState = options.hidden ? "hidden" : "visible"
  const visibilityListeners = new Set<() => void>()
  const streams: FakeStream[] = []
  const state = {
    server: "7",
    shown: options.shown === undefined ? "7" : options.shown,
  } as { server: string; shown: string | null }
  const results: RefreshResult[] = []
  const checks: VersionCheck[] = []
  const refresh = vi.fn(async (): Promise<RefreshResult> => {
    const result = results.shift() ?? "applied"
    if (result === "applied") state.shown = state.server
    return result
  })
  const fetchVersion = vi.fn<(url: string) => Promise<VersionCheck>>(
    async () => checks.shift() ?? { kind: "version", version: state.server }
  )
  const onGone = vi.fn()

  const stop = startLiveUpdates({
    projectKey: "AGI",
    projectId: "p1",
    mode,
    refresh,
    shownVersion: () => state.shown,
    onGone,
    env: {
      document: {
        get visibilityState() {
          return visibility
        },
        addEventListener: (_type: string, listener: () => void) =>
          visibilityListeners.add(listener),
        removeEventListener: (_type: string, listener: () => void) =>
          visibilityListeners.delete(listener),
      } as unknown as Document,
      openStream: (url) => {
        const stream = new FakeStream(url)
        streams.push(stream)
        return stream
      },
      fetchVersion,
    },
  })

  function setVisible(visible: boolean) {
    visibility = visible ? "visible" : "hidden"
    for (const listener of visibilityListeners) listener()
  }

  return {
    state,
    refresh,
    results,
    checks,
    fetchVersion,
    onGone,
    streams,
    stop,
    setVisible,
    visibilityListeners,
    latest: () => streams[streams.length - 1],
  }
}

/** Advances fake time and lets refresh promises settle. */
async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("helpers", () => {
  it("builds the URLs with the project key and id encoded", () => {
    expect(liveStreamUrl("AGI", "p1")).toBe("/api/live?project=AGI&id=p1")
    expect(liveStreamUrl("A B", "p 1")).toBe("/api/live?project=A%20B&id=p%201")
    expect(liveVersionUrl("AGI", "p1")).toBe(
      "/api/live?project=AGI&id=p1&once=1"
    )
  })

  it("parses version events and rejects malformed data", () => {
    expect(parseVersion('{"version":"42"}')).toBe("42")
    expect(parseVersion('{"version":42}')).toBeNull()
    expect(parseVersion('{"version":"4x"}')).toBeNull()
    expect(parseVersion("nope")).toBeNull()
    expect(parseVersion(undefined)).toBeNull()
  })

  it("compares versions as numbers", () => {
    expect(isNewerVersion("10", "9")).toBe(true)
    expect(isNewerVersion("9", "10")).toBe(false)
    expect(isNewerVersion("9007199254740993", "9007199254740992")).toBe(true)
    expect(isNewerVersion("7", "7")).toBe(false)
  })
})

describe("poll mode", () => {
  it("checks the version every 5 s and refetches only when it moved", async () => {
    const live = setup("poll")
    await advance(POLL_INTERVAL_MS - 1)
    expect(live.fetchVersion).not.toHaveBeenCalled()
    await advance(1)
    expect(live.fetchVersion).toHaveBeenCalledTimes(1)
    expect(live.fetchVersion).toHaveBeenCalledWith(
      "/api/live?project=AGI&id=p1&once=1"
    )
    expect(live.refresh).not.toHaveBeenCalled()

    live.state.server = "8"
    await advance(POLL_INTERVAL_MS)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    expect(live.state.shown).toBe("8")

    await advance(POLL_INTERVAL_MS * 2)
    expect(live.fetchVersion).toHaveBeenCalledTimes(4)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    expect(live.streams).toHaveLength(0)
    live.stop()
  })

  it("pauses while hidden and checks once on return", async () => {
    const live = setup("poll")
    live.setVisible(false)
    live.state.server = "8"
    await advance(POLL_INTERVAL_MS * 10)
    expect(live.fetchVersion).not.toHaveBeenCalled()

    live.setVisible(true)
    await advance(0)
    expect(live.fetchVersion).toHaveBeenCalledTimes(1)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    await advance(POLL_INTERVAL_MS)
    expect(live.fetchVersion).toHaveBeenCalledTimes(2)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    live.stop()
  })

  it("never runs two refreshes at once and catches up afterwards", async () => {
    let finish: (result: RefreshResult) => void = () => {}
    const live = setup("poll")
    live.refresh.mockImplementationOnce(
      () => new Promise<RefreshResult>((resolve) => (finish = resolve))
    )
    live.state.server = "8"
    await advance(POLL_INTERVAL_MS)
    await advance(POLL_INTERVAL_MS)
    expect(live.fetchVersion).toHaveBeenCalledTimes(2)
    expect(live.refresh).toHaveBeenCalledTimes(1)

    // The hanging refresh applied an older list: the board is still behind.
    live.state.shown = "8"
    live.state.server = "9"
    await advance(POLL_INTERVAL_MS)
    finish("applied")
    await advance(0)
    expect(live.refresh).toHaveBeenCalledTimes(2)
    expect(live.state.shown).toBe("9")
    live.stop()
  })

  it("waits for the board's first load before comparing", async () => {
    const live = setup("poll", { shown: null })
    live.state.server = "8"
    await advance(POLL_INTERVAL_MS)
    expect(live.refresh).not.toHaveBeenCalled()
    // The first load came back at 7: behind the server.
    live.state.shown = "7"
    await advance(STALE_RETRY_MS)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    live.stop()
  })

  it("retries a failed refresh on the poll cadence", async () => {
    const live = setup("poll")
    live.results.push("failed")
    live.state.server = "8"
    await advance(POLL_INTERVAL_MS)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    await advance(POLL_INTERVAL_MS)
    expect(live.refresh).toHaveBeenCalledTimes(2)
    await advance(POLL_INTERVAL_MS * 3)
    expect(live.refresh).toHaveBeenCalledTimes(2)
    live.stop()
  })

  it("reports a missing project once and stops", async () => {
    const live = setup("poll")
    live.checks.push({ kind: "gone" })
    await advance(POLL_INTERVAL_MS)
    expect(live.onGone).toHaveBeenCalledTimes(1)
    await advance(POLL_INTERVAL_MS * 3)
    expect(live.fetchVersion).toHaveBeenCalledTimes(1)
    expect(live.visibilityListeners.size).toBe(0)
    live.stop()
  })

  it("ignores a failed check", async () => {
    const live = setup("poll")
    live.checks.push({ kind: "failed" })
    live.fetchVersion.mockRejectedValueOnce(new Error("offline"))
    await advance(POLL_INTERVAL_MS * 2)
    expect(live.refresh).not.toHaveBeenCalled()
    expect(live.onGone).not.toHaveBeenCalled()
    live.stop()
  })

  it("stops on cleanup", async () => {
    const live = setup("poll")
    live.stop()
    await advance(POLL_INTERVAL_MS * 3)
    expect(live.fetchVersion).not.toHaveBeenCalled()
    expect(live.visibilityListeners.size).toBe(0)
  })
})

describe("stream mode", () => {
  it("refreshes only when the version is newer than the board's", async () => {
    const live = setup("stream")
    const stream = live.latest()
    expect(stream.url).toBe("/api/live?project=AGI&id=p1")
    stream.open()
    // The first event matches the loaded board: nothing to fetch.
    stream.version("7")
    await advance(0)
    expect(live.refresh).not.toHaveBeenCalled()

    live.state.server = "8"
    stream.version("8")
    await advance(0)
    expect(live.refresh).toHaveBeenCalledTimes(1)

    // A late, older event changes nothing.
    stream.version("6")
    await advance(0)
    expect(live.refresh).toHaveBeenCalledTimes(1)

    // No version checks while the stream is up.
    await advance(POLL_INTERVAL_MS * 4)
    expect(live.fetchVersion).not.toHaveBeenCalled()
    live.stop()
    expect(stream.closed).toBe(true)
  })

  it("refreshes on first connect when the board loaded an older version", async () => {
    const live = setup("stream", { shown: "6" })
    live.latest().open()
    live.latest().version("7")
    await advance(0)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    live.stop()
  })

  it("checks the version while down and refreshes after reconnecting only on change", async () => {
    const live = setup("stream")
    const stream = live.latest()
    stream.open()
    stream.version("7")

    stream.drop()
    await advance(POLL_INTERVAL_MS * 2)
    expect(live.fetchVersion).toHaveBeenCalledTimes(2)
    expect(live.refresh).not.toHaveBeenCalled()

    // Reconnected with nothing new.
    stream.open()
    stream.version("7")
    await advance(POLL_INTERVAL_MS * 2)
    expect(live.fetchVersion).toHaveBeenCalledTimes(2)
    expect(live.refresh).not.toHaveBeenCalled()

    // Changed while down, between checks.
    stream.drop()
    live.state.server = "9"
    stream.open()
    stream.version("9")
    await advance(0)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    expect(live.streams).toHaveLength(1)
    live.stop()
  })

  it("picks up a change found by the fallback check", async () => {
    const live = setup("stream")
    live.latest().open()
    live.latest().version("7")
    live.latest().drop()
    live.state.server = "8"
    await advance(POLL_INTERVAL_MS)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    live.stop()
  })

  it("retries a reconnect refresh dropped by a local change", async () => {
    const live = setup("stream")
    const stream = live.latest()
    stream.open()
    stream.version("7")
    stream.drop()
    live.state.server = "8"
    live.results.push("stale")
    stream.open()
    stream.version("8")
    await advance(0)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    expect(live.state.shown).toBe("7")
    await advance(STALE_RETRY_MS)
    expect(live.refresh).toHaveBeenCalledTimes(2)
    expect(live.state.shown).toBe("8")
    await advance(STALE_RETRY_MS * 3)
    expect(live.refresh).toHaveBeenCalledTimes(2)
    live.stop()
  })

  it("reopens a stream the browser gave up on", async () => {
    const live = setup("stream")
    live.latest().open()
    live.latest().drop(2)
    expect(live.latest().closed).toBe(true)
    await advance(REOPEN_MS)
    expect(live.streams).toHaveLength(2)
    live.stop()
  })

  it("closes after 2 minutes hidden, then reopens and catches up when visible", async () => {
    const live = setup("stream")
    const first = live.latest()
    first.open()
    first.version("7")

    live.setVisible(false)
    await advance(HIDDEN_CLOSE_MS - 1)
    expect(first.closed).toBe(false)
    await advance(1)
    expect(first.closed).toBe(true)
    live.state.server = "8"
    await advance(POLL_INTERVAL_MS * 4)
    expect(live.refresh).not.toHaveBeenCalled()
    expect(live.fetchVersion).not.toHaveBeenCalled()

    live.setVisible(true)
    expect(live.streams).toHaveLength(2)
    live.latest().open()
    live.latest().version("8")
    await advance(0)
    expect(live.refresh).toHaveBeenCalledTimes(1)
    live.stop()
  })

  it("keeps the stream when the tab comes back within 2 minutes", async () => {
    const live = setup("stream")
    live.latest().open()
    live.setVisible(false)
    await advance(HIDDEN_CLOSE_MS / 2)
    live.setVisible(true)
    await advance(HIDDEN_CLOSE_MS)
    expect(live.streams).toHaveLength(1)
    expect(live.latest().closed).toBe(false)
    expect(live.refresh).not.toHaveBeenCalled()
    live.stop()
  })

  it("waits to open until the tab is visible", async () => {
    const live = setup("stream", { hidden: true })
    expect(live.streams).toHaveLength(0)
    live.setVisible(true)
    live.latest().open()
    live.latest().version("7")
    await advance(0)
    expect(live.refresh).not.toHaveBeenCalled()
    live.stop()
  })

  it("reports a gone project once and stops", async () => {
    const live = setup("stream")
    const stream = live.latest()
    stream.open()
    stream.emit("gone")
    expect(stream.closed).toBe(true)
    expect(live.onGone).toHaveBeenCalledTimes(1)
    stream.drop()
    live.setVisible(false)
    live.setVisible(true)
    await advance(REOPEN_MS + POLL_INTERVAL_MS * 2)
    expect(live.refresh).not.toHaveBeenCalled()
    expect(live.fetchVersion).not.toHaveBeenCalled()
    expect(live.streams).toHaveLength(1)
    expect(live.onGone).toHaveBeenCalledTimes(1)
    live.stop()
  })
})
