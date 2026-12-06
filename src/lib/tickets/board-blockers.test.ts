import { describe, expect, it } from "vitest"

import { blockerLists, blockerState } from "./board-blockers"
import type { TicketStatus } from "./status"

function board(
  ...items: { key: string; title: string; status: TicketStatus }[]
) {
  return new Map(items.map((item) => [item.key, item]))
}

describe("blockerState", () => {
  it("is not blocked without blockers, whatever the server said", () => {
    expect(blockerState({ blocked_by: [], blocked: false }, board())).toEqual({
      blocked: false,
      open: [],
    })
  })

  it("is blocked by an open blocker on the board and lists it", () => {
    const state = blockerState(
      { blocked_by: ["AGI-1", "AGI-2"], blocked: false },
      board(
        { key: "AGI-1", title: "Schema", status: "in_progress" },
        { key: "AGI-2", title: "API", status: "done" }
      )
    )
    expect(state).toEqual({
      blocked: true,
      open: [{ key: "AGI-1", title: "Schema" }],
    })
  })

  it("clears once every blocker on the board is in review or done, even if the server said blocked", () => {
    const state = blockerState(
      { blocked_by: ["AGI-1", "AGI-2"], blocked: true },
      board(
        { key: "AGI-1", title: "Schema", status: "in_review" },
        { key: "AGI-2", title: "API", status: "done" }
      )
    )
    expect(state).toEqual({ blocked: false, open: [] })
  })

  it("falls back to the server for a blocker missing from the board", () => {
    const known = board({ key: "AGI-1", title: "Schema", status: "done" })
    expect(
      blockerState({ blocked_by: ["AGI-1", "AGI-9"], blocked: true }, known)
    ).toEqual({ blocked: true, open: [{ key: "AGI-9", title: null }] })
    expect(
      blockerState({ blocked_by: ["AGI-1", "AGI-9"], blocked: false }, known)
    ).toEqual({ blocked: false, open: [] })
  })

  it("stays blocked by a known open blocker even when another is missing", () => {
    const state = blockerState(
      { blocked_by: ["AGI-1", "AGI-9"], blocked: false },
      board({ key: "AGI-1", title: "Schema", status: "todo" })
    )
    expect(state).toEqual({
      blocked: true,
      open: [{ key: "AGI-1", title: "Schema" }],
    })
  })
})

describe("blockerLists", () => {
  function ticket(number: number, blocked_by: string[] = []) {
    return { id: `id-${number}`, key: `AGI-${number}`, number, blocked_by }
  }
  const keys = (list: { key: string }[]) => list.map((item) => item.key)

  it("reads both lists from the board when the ticket is on it", () => {
    const shown = ticket(5, ["AGI-2", "AGI-1"])
    const lists = blockerLists(
      shown,
      [ticket(1), ticket(2), shown, ticket(9, ["AGI-5"]), ticket(7, ["AGI-1", "AGI-5"])],
      { blockers: [], blocks: [] }
    )
    expect(keys(lists.blockedBy)).toEqual(["AGI-2", "AGI-1"])
    expect(keys(lists.blocks)).toEqual(["AGI-7", "AGI-9"])
  })

  it("uses the board copy of the ticket, so a live change to its blockers shows", () => {
    const stale = ticket(5, ["AGI-1"])
    const lists = blockerLists(stale, [ticket(1), ticket(2), ticket(5, ["AGI-2"])], {
      blockers: [ticket(1)],
      blocks: [],
    })
    expect(keys(lists.blockedBy)).toEqual(["AGI-2"])
  })

  it("fills a blocker missing from the board from the detail payload", () => {
    const shown = ticket(5, ["AGI-1", "AGI-3"])
    const lists = blockerLists(shown, [ticket(1), shown], {
      blockers: [ticket(1), ticket(3)],
      blocks: [],
    })
    expect(keys(lists.blockedBy)).toEqual(["AGI-1", "AGI-3"])
  })

  it("uses the detail payload when the ticket is not on the board", () => {
    const lists = blockerLists(ticket(5, ["AGI-1"]), [ticket(1)], {
      blockers: [ticket(1)],
      blocks: [ticket(8)],
    })
    expect(keys(lists.blockedBy)).toEqual(["AGI-1"])
    expect(keys(lists.blocks)).toEqual(["AGI-8"])
  })
})
