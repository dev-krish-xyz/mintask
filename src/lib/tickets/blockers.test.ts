import { describe, expect, it } from "vitest"

import { findBlockerLoop, isBlocked, isCleared, isReady } from "./blockers"

describe("isCleared", () => {
  it("clears a blocker in review or done, and nothing else", () => {
    expect(isCleared("in_review")).toBe(true)
    expect(isCleared("done")).toBe(true)
    expect(isCleared("backlog")).toBe(false)
    expect(isCleared("todo")).toBe(false)
    expect(isCleared("in_progress")).toBe(false)
  })
})

describe("isBlocked", () => {
  it("is not blocked without blockers", () => {
    expect(isBlocked([])).toBe(false)
  })
  it("is blocked while any blocker is not cleared", () => {
    expect(isBlocked(["done", "todo"])).toBe(true)
    expect(isBlocked(["in_progress"])).toBe(true)
    expect(isBlocked(["backlog", "in_review"])).toBe(true)
  })
  it("is not blocked once every blocker is in review or done", () => {
    expect(isBlocked(["in_review", "done"])).toBe(false)
  })
})

describe("isReady", () => {
  it("is ready only for an unblocked todo ticket that is not a milestone", () => {
    expect(isReady({ status: "todo", kind: "task", blocked: false })).toBe(true)
    expect(isReady({ status: "todo", kind: "bug", blocked: true })).toBe(false)
    expect(isReady({ status: "todo", kind: "milestone", blocked: false })).toBe(false)
    expect(isReady({ status: "backlog", kind: "task", blocked: false })).toBe(false)
    expect(isReady({ status: "in_progress", kind: "brief", blocked: false })).toBe(false)
  })
})

describe("findBlockerLoop", () => {
  const edges = (pairs: [string, string[]][]) => new Map(pairs)

  it("finds no loop in a plain chain", () => {
    // C waits on B, B waits on A; making A wait on D is fine.
    const graph = edges([
      ["C", ["B"]],
      ["B", ["A"]],
    ])
    expect(findBlockerLoop(graph, "A", ["D"])).toBeNull()
    expect(findBlockerLoop(graph, "D", ["C"])).toBeNull()
  })

  it("names a two-ticket loop from the ticket back to itself", () => {
    // B waits on A; A waiting on B closes the loop.
    expect(findBlockerLoop(edges([["B", ["A"]]]), "A", ["B"])).toEqual([
      "A",
      "B",
      "A",
    ])
  })

  it("names a longer loop through several tickets", () => {
    const graph = edges([
      ["C", ["B"]],
      ["B", ["A"]],
    ])
    expect(findBlockerLoop(graph, "A", ["X", "C"])).toEqual(["A", "C", "B", "A"])
  })

  it("ignores the ticket's own current blockers, which the new list replaces", () => {
    // A waits on B today; replacing that with C is no loop.
    const graph = edges([["A", ["B"]]])
    expect(findBlockerLoop(graph, "A", ["C"])).toBeNull()
  })

  it("terminates on an existing loop elsewhere", () => {
    const graph = edges([
      ["X", ["Y"]],
      ["Y", ["X"]],
    ])
    expect(findBlockerLoop(graph, "A", ["X"])).toBeNull()
  })
})
