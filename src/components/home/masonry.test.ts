import { describe, expect, it } from "vitest"

import { masonryColumns, shortestColumn } from "./masonry"

describe("masonryColumns", () => {
  it("puts each item into the shortest column, first column on ties", () => {
    // 300 | 100, then 120 goes right (100 < 300), then 80 goes right (220 < 300).
    expect(masonryColumns([300, 100, 120, 80], 2)).toEqual([[0], [1, 2, 3]])
  })

  it("alternates equal heights left to right", () => {
    expect(masonryColumns([100, 100, 100, 100], 2)).toEqual([
      [0, 2],
      [1, 3],
    ])
  })

  it("keeps everything in one column when asked for one", () => {
    expect(masonryColumns([10, 20, 30], 1)).toEqual([[0, 1, 2]])
  })

  it("returns empty columns for no items", () => {
    expect(masonryColumns([], 2)).toEqual([[], []])
  })
})

describe("shortestColumn", () => {
  it("picks the column with the least total height", () => {
    const heights = [300, 100, 120]
    expect(shortestColumn(heights, masonryColumns(heights, 2))).toBe(1)
    expect(shortestColumn([100, 300], [[0], [1]])).toBe(0)
  })
})
