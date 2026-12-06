import { describe, expect, it } from "vitest"

import {
  blockerCandidates,
  blockerRefusalMessage,
  loopMessage,
} from "./blocker-candidates"
import type { TicketKind, TicketStatus } from "./status"

type Item = {
  id: string
  key: string
  number: number
  project: string
  kind: TicketKind
  title: string
  status: TicketStatus
  blocked_by: string[]
}

function item(
  number: number,
  title: string,
  status: TicketStatus,
  extra: Partial<Item> = {}
): Item {
  return {
    id: `id-${number}`,
    key: `AGI-${number}`,
    number,
    project: "AGI",
    kind: "task",
    title,
    status,
    blocked_by: [],
    ...extra,
  }
}

const keys = (candidates: { ticket: Item }[]) =>
  candidates.map((candidate) => candidate.ticket.key)

describe("blockerCandidates", () => {
  it("lists same-project tickets except the ticket itself, milestones and current blockers", () => {
    const self = item(1, "Picker", "todo", { blocked_by: ["AGI-3"] })
    const board = [
      self,
      item(2, "Schema", "todo"),
      item(3, "API", "todo"),
      item(4, "Projects", "todo", { kind: "milestone" }),
      item(5, "Other project", "todo", { project: "CB", key: "CB-5" }),
      item(6, "Docs", "todo"),
    ]
    expect(keys(blockerCandidates(self, board, self.blocked_by, ""))).toEqual([
      "AGI-2",
      "AGI-6",
    ])
  })

  it("orders by status (in progress, in review, todo, backlog, done), then by number", () => {
    const self = item(1, "Picker", "todo")
    const board = [
      self,
      item(9, "Done thing", "done"),
      item(8, "Parked", "backlog"),
      item(7, "Queued late", "todo"),
      item(3, "Queued early", "todo"),
      item(6, "Waiting", "in_review"),
      item(5, "Working", "in_progress"),
    ]
    expect(keys(blockerCandidates(self, board, [], ""))).toEqual([
      "AGI-5",
      "AGI-6",
      "AGI-3",
      "AGI-7",
      "AGI-8",
      "AGI-9",
    ])
  })

  it("matches the key prefix first, then the title, ignoring case", () => {
    const self = item(1, "Picker", "todo")
    const board = [
      self,
      item(2, "Fix the agi-1 import", "in_progress"),
      item(12, "Search box", "done"),
      item(13, "Unrelated", "todo"),
      item(21, "Ticket copy", "todo"),
    ]
    // Status order still holds inside each group.
    expect(keys(blockerCandidates(self, board, [], " agi-1 "))).toEqual([
      "AGI-13",
      "AGI-12",
      "AGI-2",
    ])
    expect(keys(blockerCandidates(self, board, [], "SEARCH"))).toEqual([
      "AGI-12",
    ])
    expect(blockerCandidates(self, board, [], "nothing like this")).toEqual([])
  })

  it("flags a candidate that would loop with the loop as display keys", () => {
    // AGI-2 waits on AGI-3, which waits on the ticket itself.
    const self = item(1, "Picker", "todo")
    const board = [
      self,
      item(2, "Schema", "todo", { blocked_by: ["AGI-3"] }),
      item(3, "API", "todo", { blocked_by: ["AGI-1"] }),
      item(4, "Docs", "todo"),
    ]
    expect(blockerCandidates(self, board, [], "")).toEqual([
      { ticket: board[1], loop: ["AGI-1", "AGI-2", "AGI-3", "AGI-1"] },
      { ticket: board[2], loop: ["AGI-1", "AGI-3", "AGI-1"] },
      { ticket: board[3], loop: null },
    ])
  })
})

describe("blockerRefusalMessage", () => {
  it("phrases a loop the board found", () => {
    expect(loopMessage(["AGI-59", "AGI-55", "AGI-59"])).toBe(
      "That would create a loop: AGI-59 → AGI-55 → AGI-59."
    )
  })

  it("turns the server's refusals into the picker's copy", () => {
    expect(
      blockerRefusalMessage({
        code: "validation_failed",
        message: "blocked_by: a ticket cannot block itself",
      })
    ).toBe("A ticket can't block itself.")
    expect(
      blockerRefusalMessage({
        code: "validation_failed",
        message: "blocked_by: would create a loop: CB-1 → CB-2 → CB-1",
      })
    ).toBe("That would create a loop: CB-1 → CB-2 → CB-1.")
    expect(
      blockerRefusalMessage({
        code: "validation_failed",
        message: "blocked_by: A ticket can have at most 50 blockers",
      })
    ).toBe("A ticket can have at most 50 blockers.")
  })

  it("falls back to a retry message for anything else", () => {
    expect(
      blockerRefusalMessage({ code: "internal", message: "boom" })
    ).toBe("Couldn't save blockers. Try again.")
    expect(blockerRefusalMessage(null)).toBe("Couldn't save blockers. Try again.")
  })
})
