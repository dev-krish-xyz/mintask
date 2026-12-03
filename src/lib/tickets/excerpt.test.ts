import { describe, expect, it } from "vitest"

import { plainExcerpt, ticketExcerpt } from "@/lib/tickets/excerpt"

describe("plainExcerpt", () => {
  it("is null for empty or Markdown-only bodies", () => {
    expect(plainExcerpt(null)).toBeNull()
    expect(plainExcerpt("")).toBeNull()
    expect(plainExcerpt("   \n\n ")).toBeNull()
    expect(plainExcerpt("---\n![shot](a.png)")).toBeNull()
  })

  it("strips headings, lists, quotes and emphasis", () => {
    const body = [
      "## Goal",
      "",
      "> **Important**: keep _it_ short",
      "",
      "- [ ] first item",
      "* second ~~old~~ item",
      "1. third",
    ].join("\n")
    expect(plainExcerpt(body)).toBe(
      "Goal Important: keep it short first item second old item third"
    )
  })

  it("keeps link text and code, drops images and HTML", () => {
    const body =
      "See [the docs](https://x.dev) and `npm test`.\n\n```ts\nconst a = 1\n```\n<b>bold</b> ![img](a.png) <https://example.com>"
    expect(plainExcerpt(body)).toBe(
      "See the docs and npm test. const a = 1 bold https://example.com"
    )
  })

  it("leaves underscores inside words alone", () => {
    expect(plainExcerpt("rename due_date to *due*")).toBe(
      "rename due_date to due"
    )
  })

  it("cuts on a word boundary with an ellipsis", () => {
    const body = "alpha beta gamma delta epsilon"
    expect(plainExcerpt(body, 20)).toBe("alpha beta gamma…")
    expect(plainExcerpt(body, 100)).toBe(body)
  })

  it("cuts long words hard", () => {
    expect(plainExcerpt("a".repeat(30), 10)).toBe(`${"a".repeat(10)}…`)
  })
})

describe("ticketExcerpt", () => {
  it("caches per ticket object", () => {
    const ticket = { body: "**hi** there" }
    expect(ticketExcerpt(ticket)).toBe("hi there")
    expect(ticketExcerpt(ticket)).toBe("hi there")
    expect(ticketExcerpt({ body: null })).toBeNull()
  })
})
