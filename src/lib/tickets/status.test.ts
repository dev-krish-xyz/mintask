import { describe, expect, it } from "vitest"

import { isTicketStatus, normalizeStatus } from "@/lib/tickets/status"

describe("normalizeStatus", () => {
  it.each([
    ["in_progress", "in_progress"],
    ["in-progress", "in_progress"],
    ["In Progress", "in_progress"],
    ["IN-REVIEW", "in_review"],
    ["  done ", "done"],
    ["Backlog", "backlog"],
    ["todo", "todo"],
  ])("%j -> %s", (input, expected) => {
    expect(normalizeStatus(input)).toBe(expected)
  })

  it.each(["", "doing", "in progres", "finished"])("returns null for %j", (input) => {
    expect(normalizeStatus(input)).toBeNull()
  })

  it("isTicketStatus only accepts canonical values", () => {
    expect(isTicketStatus("in_progress")).toBe(true)
    expect(isTicketStatus("in-progress")).toBe(false)
    expect(isTicketStatus(3)).toBe(false)
  })
})
