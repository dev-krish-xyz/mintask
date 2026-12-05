import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createHub, type FetchVersions } from "./hub"

/** A fake versions table the hub reads from. */
function fakeTable(initial: Record<string, string>) {
  const rows = new Map(Object.entries(initial))
  const fetchVersions = vi.fn<FetchVersions>(async (ids) => {
    const result = new Map<string, string>()
    for (const id of ids) {
      const version = rows.get(id)
      if (version !== undefined) result.set(id, version)
    }
    return result
  })
  return { rows, fetchVersions }
}

describe("live hub", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("does nothing while nobody watches", async () => {
    const { fetchVersions } = fakeTable({ a: "1" })
    createHub({ fetchVersions })
    await vi.advanceTimersByTimeAsync(3_000)
    expect(fetchVersions).not.toHaveBeenCalled()
  })

  it("checks every watched project in one query and notifies only on change", async () => {
    const { rows, fetchVersions } = fakeTable({ a: "1", b: "5" })
    const hub = createHub({ fetchVersions })
    const onA = vi.fn()
    const onB = vi.fn()
    hub.watch("a", onA, "1")
    hub.watch("b", onB)

    await vi.advanceTimersByTimeAsync(300)
    expect(fetchVersions).toHaveBeenCalledTimes(1)
    expect(fetchVersions.mock.calls[0][0].sort()).toEqual(["a", "b"])
    expect(onA).not.toHaveBeenCalled() // already known
    expect(onB).toHaveBeenCalledWith("5") // nothing known yet

    await vi.advanceTimersByTimeAsync(900)
    expect(fetchVersions).toHaveBeenCalledTimes(4)
    expect(onA).not.toHaveBeenCalled()
    expect(onB).toHaveBeenCalledTimes(1)

    rows.set("a", "2")
    await vi.advanceTimersByTimeAsync(300)
    expect(onA).toHaveBeenCalledExactlyOnceWith("2")
    expect(onB).toHaveBeenCalledTimes(1)
  })

  it("reports a missing project as gone once and drops its watchers", async () => {
    const { rows, fetchVersions } = fakeTable({ a: "1" })
    const hub = createHub({ fetchVersions })
    const onA = vi.fn()
    const unsubscribe = hub.watch("a", onA, "1")
    rows.delete("a")
    await vi.advanceTimersByTimeAsync(300)
    expect(onA).toHaveBeenCalledExactlyOnceWith(null)
    expect(hub.size()).toBe(0)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(fetchVersions).toHaveBeenCalledTimes(1)
    unsubscribe() // still safe
  })

  it("stops checking once the last watcher leaves", async () => {
    const { fetchVersions } = fakeTable({ a: "1" })
    const hub = createHub({ fetchVersions })
    const first = hub.watch("a", vi.fn(), "1")
    const second = hub.watch("a", vi.fn(), "1")
    expect(hub.size()).toBe(2)
    await vi.advanceTimersByTimeAsync(300)
    first()
    first() // idempotent
    expect(hub.size()).toBe(1)
    await vi.advanceTimersByTimeAsync(300)
    expect(fetchVersions).toHaveBeenCalledTimes(2)
    second()
    expect(hub.size()).toBe(0)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(fetchVersions).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it("survives database errors, logging once per failure streak", async () => {
    const { rows, fetchVersions } = fakeTable({ a: "1" })
    const log = vi.fn()
    const hub = createHub({ fetchVersions, log })
    const onA = vi.fn()
    hub.watch("a", onA, "1")
    fetchVersions.mockRejectedValueOnce(new Error("boom"))
    fetchVersions.mockRejectedValueOnce(new Error("boom"))
    await vi.advanceTimersByTimeAsync(600)
    expect(log).toHaveBeenCalledTimes(1)
    rows.set("a", "2")
    await vi.advanceTimersByTimeAsync(300)
    expect(onA).toHaveBeenCalledExactlyOnceWith("2")
    expect(log).toHaveBeenCalledTimes(1)
  })
})
