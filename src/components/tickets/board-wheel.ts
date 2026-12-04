import { useEffect, type RefObject } from "react"

/** The scroll numbers the routing needs; an HTMLElement satisfies it. */
export type ScrollBox = {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
}

export type WheelRoute =
  /** Let the browser scroll the lane under the cursor. */
  | { kind: "lane" }
  /** Scroll the page. */
  | { kind: "page" }
  /** Scroll these lanes together by the wheel delta. */
  | { kind: "lanes"; lanes: ScrollBox[] }
  /** Nothing moves (a hovered lane at its end, or everything at its end). */
  | { kind: "none" }

function overflows(box: ScrollBox) {
  return box.scrollHeight - box.clientHeight > 1
}

export function canScroll(box: ScrollBox, dy: number) {
  return dy > 0
    ? box.scrollTop + box.clientHeight < box.scrollHeight - 1
    : box.scrollTop > 0
}

/**
 * Board wheel rules (desktop):
 * - With the cursor on a ticket card in a lane that has more cards than fit,
 *   only that lane scrolls, and it never hands off to the page at its ends.
 * - Anywhere else, including the gaps between and around cards inside a lane,
 *   the board scrolls as a page. Down: the page first, then, once it is at its
 *   end, every lane that can still move, together. Up: the lanes first, then
 *   the page, so the header comes back last.
 *
 * `cardLane` is the lane of the card under the cursor, or null when the cursor
 * is not on a card.
 */
export function routeBoardWheel({
  dy,
  cardLane,
  page,
  lanes,
}: {
  dy: number
  cardLane: ScrollBox | null
  page: ScrollBox | null
  lanes: ScrollBox[]
}): WheelRoute {
  if (dy === 0) return { kind: "none" }
  if (cardLane && overflows(cardLane)) {
    return canScroll(cardLane, dy) ? { kind: "lane" } : { kind: "none" }
  }
  const pageCanMove = page !== null && canScroll(page, dy)
  const movable = lanes.filter((lane) => canScroll(lane, dy))
  if (dy > 0) {
    if (pageCanMove) return { kind: "page" }
    return movable.length > 0 ? { kind: "lanes", lanes: movable } : { kind: "none" }
  }
  if (movable.length > 0) return { kind: "lanes", lanes: movable }
  return pageCanMove ? { kind: "page" } : { kind: "none" }
}

const LANE_SELECTOR = "[data-lane-scroller]"
const CARD_SELECTOR = "[data-board-card]"

function scrollParent(element: HTMLElement) {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node
  }
  return null
}

/** Applies {@link routeBoardWheel} to wheel events inside the board grid. */
export function useBoardWheel(gridRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    const page = scrollParent(grid)

    function onWheel(event: WheelEvent) {
      // Pinch zoom and sideways scrolling stay with the browser.
      if (event.ctrlKey || event.defaultPrevented) return
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? (page ?? grid!).clientHeight
            : 1
      const dy = event.deltaY * unit
      const target = event.target instanceof Element ? event.target : null
      const inLane = target?.closest<HTMLElement>(LANE_SELECTOR) ?? null
      const onCard = target?.closest(CARD_SELECTOR) != null
      const route = routeBoardWheel({
        dy,
        cardLane: onCard ? inLane : null,
        page,
        lanes: [...grid!.querySelectorAll<HTMLElement>(LANE_SELECTOR)],
      })

      if (route.kind === "lane") return
      // Outside every lane the browser already scrolls the page, smoothly.
      if (route.kind === "page" && !inLane) return
      // Inside a lane the browser would scroll the lane, so move the page here.
      event.preventDefault()
      // Keep the sideways part of a diagonal swipe on a too-wide board.
      if (page && event.deltaX !== 0) page.scrollLeft += event.deltaX * unit
      if (route.kind === "page" && page) page.scrollTop += dy
      if (route.kind === "lanes") {
        for (const lane of route.lanes) lane.scrollTop += dy
      }
    }

    grid.addEventListener("wheel", onWheel, { passive: false })
    return () => grid.removeEventListener("wheel", onWheel)
  }, [gridRef])
}
