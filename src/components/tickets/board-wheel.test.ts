import { describe, expect, it } from "vitest"

import { canScroll, routeBoardWheel, type ScrollBox } from "./board-wheel"

const box = (scrollTop: number, clientHeight: number, scrollHeight: number): ScrollBox => ({
  scrollTop,
  clientHeight,
  scrollHeight,
})

describe("canScroll", () => {
  it("knows each end", () => {
    expect(canScroll(box(0, 100, 300), 10)).toBe(true)
    expect(canScroll(box(0, 100, 300), -10)).toBe(false)
    expect(canScroll(box(200, 100, 300), 10)).toBe(false)
    expect(canScroll(box(200, 100, 300), -10)).toBe(true)
  })
})

describe("routeBoardWheel", () => {
  const longLane = box(0, 600, 1200)
  const shortLane = box(0, 300, 300)
  const pageMid = box(50, 700, 850)
  const pageEnd = box(150, 700, 850)
  const pageTop = box(0, 700, 850)

  it("scrolls only the lane when the cursor is on one of its cards", () => {
    expect(
      routeBoardWheel({ dy: 40, cardLane: longLane, page: pageMid, lanes: [longLane, shortLane] })
    ).toEqual({ kind: "lane" })
  })

  it("does not hand off from a card's lane at its end", () => {
    const atEnd = box(600, 600, 1200)
    expect(
      routeBoardWheel({ dy: 40, cardLane: atEnd, page: pageMid, lanes: [atEnd] })
    ).toEqual({ kind: "none" })
  })

  it("scrolls the page when the cursor is in a lane but not on a card", () => {
    // The hook passes cardLane null for gaps and padding inside a lane.
    expect(
      routeBoardWheel({ dy: 40, cardLane: null, page: pageMid, lanes: [longLane] })
    ).toEqual({ kind: "page" })
  })

  it("treats a card in a lane whose cards all fit like empty space", () => {
    expect(
      routeBoardWheel({ dy: 40, cardLane: shortLane, page: pageMid, lanes: [longLane, shortLane] })
    ).toEqual({ kind: "page" })
  })

  it("scrolls the page down first, then the long lanes together", () => {
    expect(
      routeBoardWheel({ dy: 40, cardLane: null, page: pageEnd, lanes: [longLane, shortLane] })
    ).toEqual({ kind: "lanes", lanes: [longLane] })
  })

  it("scrolls the lanes up first, then the page", () => {
    const scrolled = box(200, 600, 1200)
    expect(
      routeBoardWheel({ dy: -40, cardLane: null, page: pageEnd, lanes: [scrolled, shortLane] })
    ).toEqual({ kind: "lanes", lanes: [scrolled] })
    expect(
      routeBoardWheel({ dy: -40, cardLane: null, page: pageEnd, lanes: [longLane, shortLane] })
    ).toEqual({ kind: "page" })
  })

  it("moves nothing when everything is at its end", () => {
    expect(
      routeBoardWheel({ dy: -40, cardLane: null, page: pageTop, lanes: [longLane] })
    ).toEqual({ kind: "none" })
  })
})
