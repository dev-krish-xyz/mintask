import { describe, expect, it } from "vitest"

import {
  isTicketPriority,
  isTicketStatus,
  normalizePriority,
  normalizeStatus,
  PRIORITY_LABELS,
  TICKET_PRIORITIES,
} from "@/lib/tickets/status"

describe("normalizePriority", () => {
  it.each([
    ["low", "low"],
    ["Medium", "medium"],
    ["  HIGH ", "high"],
  ])("%j -> %s", (input, expected) => {
    expect(normalizePriority(input)).toBe(expected)
  })

  it.each(["", "urgent", "hi", "med"])("returns null for %j", (input) => {
    expect(normalizePriority(input)).toBeNull()
  })

  it("isTicketPriority only accepts canonical values", () => {
    expect(isTicketPriority("high")).toBe(true)
    expect(isTicketPriority("High")).toBe(false)
    expect(isTicketPriority(null)).toBe(false)
  })

  it("has a label for every priority, lowest first", () => {
    expect(TICKET_PRIORITIES).toEqual(["low", "medium", "high"])
    expect(TICKET_PRIORITIES.map((p) => PRIORITY_LABELS[p])).toEqual(["Low", "Medium", "High"])
  })
})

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
