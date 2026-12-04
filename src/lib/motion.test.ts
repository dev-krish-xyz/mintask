import { afterEach, describe, expect, it, vi } from "vitest"

import { isKeyboardIntent, prefersReducedMotion, viewTransition } from "./motion"

type FakeTransition = {
  ready: Promise<void>
  finished: Promise<void>
  updateCallbackDone: Promise<void>
}

function stubDocument(options: {
  mtInput?: string
  startViewTransition?: (callback: () => void) => FakeTransition
}) {
  const dataset: Record<string, string> = {}
  if (options.mtInput) dataset.mtInput = options.mtInput
  const documentStub = {
    documentElement: { dataset },
    startViewTransition: options.startViewTransition,
  }
  vi.stubGlobal("document", documentStub)
  return dataset
}

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: reduce }) })
}

function fakeTransition(callback: () => void): FakeTransition {
  callback()
  const settled = Promise.resolve()
  return { ready: settled, finished: settled, updateCallbackDone: settled }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("isKeyboardIntent and prefersReducedMotion", () => {
  it("are false without a DOM", () => {
    expect(isKeyboardIntent()).toBe(false)
    expect(prefersReducedMotion()).toBe(false)
  })

  it("read the input modality attribute and the media query", () => {
    stubDocument({ mtInput: "keyboard" })
    stubReducedMotion(true)
    expect(isKeyboardIntent()).toBe(true)
    expect(prefersReducedMotion()).toBe(true)
  })
})

describe("viewTransition", () => {
  it("runs the update synchronously when startViewTransition is missing", async () => {
    const dataset = stubDocument({})
    stubReducedMotion(false)
    const update = vi.fn()

    const handle = viewTransition(update, { type: "sidebar" })

    expect(update).toHaveBeenCalledTimes(1)
    expect(dataset.mtVt).toBeUndefined()
    await expect(handle.updated).resolves.toBeUndefined()
    await expect(handle.finished).resolves.toBeUndefined()
  })

  it("skips the transition for keyboard intent", async () => {
    const start = vi.fn(fakeTransition)
    const dataset = stubDocument({ mtInput: "keyboard", startViewTransition: start })
    stubReducedMotion(false)
    const update = vi.fn()

    const handle = viewTransition(update, { type: "sidebar" })

    expect(update).toHaveBeenCalledTimes(1)
    expect(start).not.toHaveBeenCalled()
    expect(dataset.mtVt).toBeUndefined()
    await expect(handle.updated).resolves.toBeUndefined()
  })

  it("skips the transition under reduced motion", () => {
    const start = vi.fn(fakeTransition)
    stubDocument({ mtInput: "pointer", startViewTransition: start })
    stubReducedMotion(true)
    const update = vi.fn()

    viewTransition(update)

    expect(update).toHaveBeenCalledTimes(1)
    expect(start).not.toHaveBeenCalled()
  })

  it("runs a typed transition for pointer input and clears the type when finished", async () => {
    const start = vi.fn(fakeTransition)
    const dataset = stubDocument({ mtInput: "pointer", startViewTransition: start })
    stubReducedMotion(false)
    const update = vi.fn()

    const handle = viewTransition(update, { type: "sidebar" })

    expect(start).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(1)
    expect(dataset.mtVt).toBe("sidebar")
    await handle.updated
    await handle.finished
    expect(dataset.mtVt).toBeUndefined()
  })

  it("swallows the AbortError of a skipped transition", async () => {
    const abort = Object.assign(new Error("skipped"), { name: "AbortError" })
    const start = vi.fn((callback: () => void) => {
      callback()
      return {
        ready: Promise.reject(abort),
        finished: Promise.resolve(),
        updateCallbackDone: Promise.reject(abort),
      }
    })
    stubDocument({ startViewTransition: start })
    stubReducedMotion(false)

    const handle = viewTransition(() => {}, { type: "sidebar" })

    await expect(handle.updated).resolves.toBeUndefined()
    await expect(handle.finished).resolves.toBeUndefined()
  })
})
