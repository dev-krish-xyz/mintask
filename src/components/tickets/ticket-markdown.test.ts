import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { safeMarkdownUrl, TicketMarkdown } from "./ticket-markdown"

function render(markdown: string) {
  return renderToStaticMarkup(createElement(TicketMarkdown, null, markdown))
}

describe("TicketMarkdown", () => {
  it("renders task list items as read-only checkboxes without bullets", () => {
    const html = render("- [ ] open item\n- [x] done item")
    expect(html).toContain('role="checkbox" aria-checked="false"')
    expect(html).toContain('role="checkbox" aria-checked="true"')
    expect(html).toContain("list-none")
    expect(html).not.toContain("[ ]")
    expect(html).not.toContain("<input")
  })

  it("keeps bullets on plain lists", () => {
    const html = render("- one\n- two")
    expect(html).toContain("list-disc")
    expect(html).not.toContain("list-none")
  })

  it("renders tables and strikethrough", () => {
    const html = render("~~old~~\n\n| a | b |\n| --- | --- |\n| 1 | 2 |")
    expect(html).toContain("<del")
    expect(html).toContain("<table")
    expect(html).toContain("<td")
  })

  it("still drops raw HTML, images and unsafe links", () => {
    const html = render(
      '<b>raw</b> ![x](https://example.com/x.png) [bad](javascript:alert(1)) https://example.com/ok'
    )
    expect(html).not.toContain("<b>")
    expect(html).not.toContain("<img")
    expect(html).not.toContain("javascript:")
    expect(html).toContain('href="https://example.com/ok"')
  })

  it("blocks unsafe links in reference definitions and footnotes", () => {
    const html = render(
      "[ref][x] and a note[^1]\n\n[x]: javascript:alert(1)\n\n[^1]: see [here](javascript:alert(2))"
    )
    expect(html).not.toContain("javascript:")
  })
})

describe("safeMarkdownUrl", () => {
  it("keeps http, https and mailto, and blanks anything else", () => {
    expect(safeMarkdownUrl("https://a.dev")).toBe("https://a.dev")
    expect(safeMarkdownUrl("mailto:a@b.c")).toBe("mailto:a@b.c")
    expect(safeMarkdownUrl("javascript:alert(1)")).toBe("")
    expect(safeMarkdownUrl("data:text/html,x")).toBe("")
  })
})
