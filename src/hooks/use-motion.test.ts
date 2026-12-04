import { describe, expect, it } from "vitest"

import {
  addedIds,
  flipDeltas,
  isBlankKey,
  relativePoint,
  sameBox,
  sameIds,
  sameMembers,
  swapDuration,
  swapKeyframes,
} from "./use-motion"

describe("swapKeyframes", () => {
  it("fades without travel", () => {
    expect(swapKeyframes("fade", false)).toEqual([{ opacity: 0 }, { opacity: 1 }])
  })

  it("adds travel per variant", () => {
    expect(swapKeyframes("rise", false)[0].transform).toBe("translateY(4px)")
    expect(swapKeyframes("from-right", false)[0].transform).toBe("translateX(12px)")
    expect(swapKeyframes("from-left", false)[0].transform).toBe("translateX(-12px)")
    expect(swapKeyframes("rise", false)[1].transform).toBe("none")
  })

  it("keeps only opacity under reduced motion", () => {
    for (const variant of ["rise", "from-right", "from-left"] as const) {
      expect(swapKeyframes(variant, true)).toEqual([{ opacity: 0 }, { opacity: 1 }])
    }
  })

  it("uses 150ms for fades and 200ms otherwise", () => {
    expect(swapDuration("fade")).toBe(150)
    expect(swapDuration("rise")).toBe(200)
  })
})

describe("isBlankKey", () => {
  it("treats empty string, null and undefined as not known yet", () => {
    expect(isBlankKey("")).toBe(true)
    expect(isBlankKey(null)).toBe(true)
    expect(isBlankKey(undefined)).toBe(true)
    expect(isBlankKey(false)).toBe(false)
    expect(isBlankKey("2026-12-04")).toBe(false)
  })
})

describe("addedIds and sameIds", () => {
  it("returns only ids that are new", () => {
    expect([...addedIds(["a", "b"], ["a", "b", "c"])]).toEqual(["c"])
    expect(addedIds(["a", "b"], ["b"]).size).toBe(0)
  })

  it("compares ordered id lists by value", () => {
    expect(sameIds(["a", "b"], ["a", "b"])).toBe(true)
    expect(sameIds(["a", "b"], ["b", "a"])).toBe(false)
    expect(sameIds(["a"], ["a", "b"])).toBe(false)
  })
})

describe("flipDeltas", () => {
  it("reports survivors that moved more than 1px", () => {
    const before = new Map([
      ["a", { left: 0, top: 0 }],
      ["b", { left: 100, top: 0 }],
      ["c", { left: 0, top: 200 }],
    ])
    const after = new Map([
      ["a", { left: 0.5, top: 0 }],
      ["b", { left: 0, top: 0 }],
      ["d", { left: 0, top: 300 }],
    ])
    expect(flipDeltas(before, after)).toEqual(new Map([["b", { dx: 100, dy: 0 }]]))
  })
})

describe("relativePoint", () => {
  const unscrolled = { clientLeft: 1, clientTop: 1, scrollLeft: 0, scrollTop: 0 }

  it("measures from the container's padding edge", () => {
    expect(relativePoint({ left: 20, top: 300 }, { left: 10, top: 100 }, unscrolled)).toEqual({ left: 9, top: 199 })
  })

  it("cancels page scroll, which moves both rects equally", () => {
    const before = relativePoint({ left: 20, top: 300 }, { left: 10, top: 100 }, unscrolled)
    const after = relativePoint({ left: 20, top: -300 }, { left: 10, top: -500 }, unscrolled)
    expect(after).toEqual(before)
    expect(flipDeltas(new Map([["a", before]]), new Map([["a", after]])).size).toBe(0)
  })

  it("cancels the container's own scroll", () => {
    const before = relativePoint({ left: 20, top: 300 }, { left: 10, top: 100 }, unscrolled)
    const after = relativePoint(
      { left: 20, top: -300 },
      { left: 10, top: 100 },
      { ...unscrolled, scrollTop: 600 }
    )
    expect(after).toEqual(before)
  })

  it("still reports a real move after a scroll", () => {
    const container = { left: 10, top: 100 }
    const before = new Map([["b", relativePoint({ left: 20, top: 500 }, container, unscrolled)]])
    // The list scrolled 600px and card b moved up 200px in layout.
    const after = new Map([
      ["b", relativePoint({ left: 20, top: -300 }, container, { ...unscrolled, scrollTop: 600 })],
    ])
    expect(flipDeltas(before, after)).toEqual(new Map([["b", { dx: 0, dy: 200 }]]))
  })
})

describe("sameMembers", () => {
  it("ignores order, so masonry column reassignment is not an add or delete", () => {
    expect(sameMembers(["a", "b", "c"], ["c", "a", "b"])).toBe(true)
    expect(sameMembers(["a", "b"], ["a", "b", "c"])).toBe(false)
    expect(sameMembers(["a", "b"], ["a", "c"])).toBe(false)
  })
})

describe("sameBox", () => {
  it("is false when either box is missing", () => {
    const box = { x: 1, y: 2, width: 3, height: 4 }
    expect(sameBox(box, { ...box })).toBe(true)
    expect(sameBox(null, box)).toBe(false)
    expect(sameBox(box, { ...box, width: 5 })).toBe(false)
  })
})
