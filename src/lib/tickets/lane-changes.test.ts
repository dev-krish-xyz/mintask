import { describe, expect, it } from "vitest"

import { detectLaneChanges } from "./lane-changes"

describe("detectLaneChanges", () => {
  it("reports a card whose status changed between two lists", () => {
    const result = detectLaneChanges(
      [
        { id: "a", status: "todo" },
        { id: "b", status: "todo" },
      ],
      [
        { id: "a", status: "in_progress" },
        { id: "b", status: "todo" },
      ]
    )
    expect(result.moved).toEqual([{ id: "a", from: "todo", to: "in_progress" }])
    expect(result.intoDone).toEqual([])
  })

  it("lists cards that moved into Done", () => {
    const result = detectLaneChanges(
      [
        { id: "a", status: "in_review" },
        { id: "b", status: "backlog" },
        { id: "c", status: "done" },
      ],
      [
        { id: "a", status: "done" },
        { id: "b", status: "todo" },
        { id: "c", status: "done" },
      ]
    )
    expect(result.moved).toEqual([
      { id: "a", from: "in_review", to: "done" },
      { id: "b", from: "backlog", to: "todo" },
    ])
    expect(result.intoDone).toEqual(["a"])
  })

  it("leaves out the card a local drag just dropped", () => {
    const result = detectLaneChanges(
      [
        { id: "a", status: "todo" },
        { id: "b", status: "in_progress" },
      ],
      [
        { id: "a", status: "done" },
        { id: "b", status: "done" },
      ],
      ["a"]
    )
    expect(result.moved).toEqual([{ id: "b", from: "in_progress", to: "done" }])
    expect(result.intoDone).toEqual(["b"])
  })

  it("ignores cards that appear, disappear or only reorder", () => {
    const result = detectLaneChanges(
      [
        { id: "a", status: "todo" },
        { id: "b", status: "todo" },
        { id: "gone", status: "in_review" },
      ],
      [
        { id: "b", status: "todo" },
        { id: "a", status: "todo" },
        { id: "new", status: "done" },
      ]
    )
    expect(result).toEqual({ moved: [], intoDone: [] })
  })
})
