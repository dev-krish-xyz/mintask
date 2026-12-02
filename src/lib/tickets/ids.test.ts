import { describe, expect, it } from "vitest"

import { formatTicketId, parseTicketAddress } from "@/lib/tickets/ids"

describe("parseTicketAddress", () => {
  it("parses KEY-NUMBER", () => {
    expect(parseTicketAddress("CB-12")).toEqual({ projectKey: "CB", by: "number", number: 12 })
  })

  it("upper-cases the project key", () => {
    expect(parseTicketAddress("cb-12")).toEqual({ projectKey: "CB", by: "number", number: 12 })
  })

  it("parses KEY:ref", () => {
    expect(parseTicketAddress("CB:M0-2")).toEqual({ projectKey: "CB", by: "ref", ref: "M0-2" })
    expect(parseTicketAddress("cb:M1a")).toEqual({ projectKey: "CB", by: "ref", ref: "M1a" })
  })

  it("trims surrounding whitespace", () => {
    expect(parseTicketAddress("  CB-3 ")).toEqual({ projectKey: "CB", by: "number", number: 3 })
  })

  it.each(["CB-0", "C-1", "CBCDEFG-1", "CB:", "CB: x", "", "CB-", "12", "CB-1a", "CB:-x"])(
    "rejects %j",
    (input) => {
      expect(parseTicketAddress(input)).toBeNull()
    }
  )

  it("formats ids", () => {
    expect(formatTicketId("CB", 12)).toBe("CB-12")
  })
})
