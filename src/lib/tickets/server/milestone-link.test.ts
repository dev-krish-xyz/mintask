import { describe, expect, it } from "vitest"

import { syncMilestoneLink } from "@/lib/tickets/server/milestone-link"

const milestones = new Map([
  ["m0", "M0"],
  ["m1", "M1"],
])
const sync = (
  current: { parentId: string | null; milestone: string | null },
  patch: { parentId?: string | null; milestone?: string | null },
  kind = "task"
) => syncMilestoneLink({ kind, current, patch, milestones })
const none = { parentId: null, milestone: null }

describe("syncMilestoneLink", () => {
  it("a milestone parent sets the label", () => {
    expect(sync(none, { parentId: "m0" })).toEqual({ parentId: "m0", milestone: "M0" })
  })

  it("rejects a milestone parent with a different label", () => {
    expect(() => sync(none, { parentId: "m0", milestone: "M1" })).toThrow(/milestone/)
    expect(() =>
      sync({ parentId: "m1", milestone: "M1" }, { parentId: "m0", milestone: "M1" })
    ).toThrow(/milestone/)
  })

  it("an empty label with a milestone parent takes the parent's label", () => {
    expect(sync(none, { parentId: "m0", milestone: null })).toEqual({ parentId: "m0", milestone: "M0" })
    expect(sync(none, { parentId: "m0", milestone: "" })).toEqual({ parentId: "m0", milestone: "M0" })
    expect(sync(none, { parentId: "m0", milestone: "M0" })).toEqual({ parentId: "m0", milestone: "M0" })
    expect(
      sync({ parentId: "m1", milestone: "M1" }, { parentId: "m0", milestone: null })
    ).toEqual({ parentId: "m0", milestone: "M0" })
  })

  it("a label naming a milestone sets the parent unless it is not a milestone", () => {
    expect(sync(none, { milestone: "M1" })).toEqual({ parentId: "m1", milestone: "M1" })
    expect(sync({ parentId: "m0", milestone: "M0" }, { milestone: "M1" })).toEqual({
      parentId: "m1",
      milestone: "M1",
    })
    expect(sync({ parentId: "brief", milestone: "M0" }, { milestone: "M1" })).toEqual({
      parentId: "brief",
      milestone: "M1",
    })
  })

  it("a label matching no milestone, or none at all, leaves the milestone", () => {
    expect(sync({ parentId: "m0", milestone: "M0" }, { milestone: "later" })).toEqual({
      parentId: null,
      milestone: "later",
    })
    expect(sync({ parentId: "m0", milestone: "M0" }, { milestone: null })).toEqual(none)
    expect(sync({ parentId: "brief", milestone: "M0" }, { milestone: null })).toEqual({
      parentId: "brief",
      milestone: null,
    })
  })

  it("clearing a milestone parent clears the label that named it", () => {
    expect(sync({ parentId: "m0", milestone: "M0" }, { parentId: null })).toEqual(none)
  })

  it("clearing a non-milestone parent makes the milestone the label names the parent", () => {
    expect(sync({ parentId: "brief", milestone: "M0" }, { parentId: null })).toEqual({
      parentId: "m0",
      milestone: "M0",
    })
    expect(sync({ parentId: null, milestone: "M1" }, { parentId: null })).toEqual({
      parentId: "m1",
      milestone: "M1",
    })
    expect(sync({ parentId: "brief", milestone: "later" }, { parentId: null })).toEqual({
      parentId: null,
      milestone: "later",
    })
  })

  it("a null parent with a label naming a milestone moves a brief's child into that milestone", () => {
    expect(sync({ parentId: "brief", milestone: null }, { parentId: null, milestone: "M1" })).toEqual({
      parentId: "m1",
      milestone: "M1",
    })
    expect(sync({ parentId: "brief", milestone: "M0" }, { parentId: null, milestone: "M1" })).toEqual({
      parentId: "m1",
      milestone: "M1",
    })
  })

  it("rejects a null parent with a label naming a milestone when there is no parent or a milestone parent", () => {
    expect(() => sync(none, { parentId: null, milestone: "M0" })).toThrow(/parent/)
    expect(() =>
      sync({ parentId: "m1", milestone: "M1" }, { parentId: null, milestone: "M1" })
    ).toThrow(/parent/)
    expect(sync({ parentId: "m0", milestone: "M0" }, { parentId: null, milestone: "later" })).toEqual({
      parentId: null,
      milestone: "later",
    })
  })

  it("a non-milestone parent leaves the label alone", () => {
    expect(sync({ parentId: "m0", milestone: "M0" }, { parentId: "brief" })).toEqual({
      parentId: "brief",
      milestone: "M0",
    })
  })

  it("leaves milestone tickets alone", () => {
    expect(sync(none, { milestone: "M0" }, "milestone")).toEqual({ parentId: null, milestone: "M0" })
  })
})
