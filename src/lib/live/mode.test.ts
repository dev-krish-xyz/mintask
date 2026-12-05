import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type ModeModule = typeof import("./mode")

/** A fresh module (its in-memory fallback) over a stubbed window. */
async function load(storage: Partial<Storage>) {
  vi.resetModules()
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })
  return (await import("./mode")) as ModeModule
}

function memoryStorage(): Partial<Storage> {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  }
}

const blocked: Partial<Storage> = {
  getItem: () => {
    throw new Error("SecurityError")
  },
  setItem: () => {
    throw new Error("SecurityError")
  },
  removeItem: () => {
    throw new Error("SecurityError")
  },
}

beforeEach(() => {
  vi.unstubAllGlobals()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("serverLiveMode", () => {
  it("uses MINTASK_LIVE_UPDATES when it is a known mode", async () => {
    const { serverLiveMode } = await load(memoryStorage())
    expect(serverLiveMode({ MINTASK_LIVE_UPDATES: "poll" })).toBe("poll")
    expect(serverLiveMode({ MINTASK_LIVE_UPDATES: "stream", VERCEL: "1" })).toBe(
      "stream"
    )
  })

  it("defaults to poll on Vercel and stream elsewhere", async () => {
    const { serverLiveMode } = await load(memoryStorage())
    expect(serverLiveMode({ VERCEL: "1" })).toBe("poll")
    expect(serverLiveMode({})).toBe("stream")
    expect(serverLiveMode({ MINTASK_LIVE_UPDATES: "sometimes" })).toBe("stream")
  })
})

describe("effectiveLiveMode", () => {
  it("follows the server default only for auto", async () => {
    const { effectiveLiveMode } = await load(memoryStorage())
    expect(effectiveLiveMode("auto", "poll")).toBe("poll")
    expect(effectiveLiveMode("stream", "poll")).toBe("stream")
    expect(effectiveLiveMode("poll", "stream")).toBe("poll")
  })
})

describe("browser choice", () => {
  it("is auto when unset or invalid", async () => {
    const storage = memoryStorage()
    const mode = await load(storage)
    expect(mode.readLiveChoice()).toBe("auto")
    storage.setItem!(mode.LIVE_CHOICE_KEY, "fast")
    expect(mode.readLiveChoice()).toBe("auto")
  })

  it("saves and reads back a choice; auto clears it", async () => {
    const storage = memoryStorage()
    const mode = await load(storage)
    mode.writeLiveChoice("poll")
    expect(storage.getItem!(mode.LIVE_CHOICE_KEY)).toBe("poll")
    expect(mode.readLiveChoice()).toBe("poll")
    mode.writeLiveChoice("auto")
    expect(storage.getItem!(mode.LIVE_CHOICE_KEY)).toBeNull()
    expect(mode.readLiveChoice()).toBe("auto")
  })

  it("falls back to auto when storage is blocked", async () => {
    const mode = await load(blocked)
    expect(mode.readLiveChoice()).toBe("auto")
  })

  it("keeps a choice for this tab when storage cannot save it", async () => {
    const mode = await load(blocked)
    expect(() => mode.writeLiveChoice("stream")).not.toThrow()
    expect(mode.readLiveChoice()).toBe("stream")
  })
})
