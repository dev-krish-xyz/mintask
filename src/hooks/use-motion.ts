"use client"

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react"

import {
  EASE_IN_OUT,
  EASE_OUT,
  ghostExit,
  isKeyboardIntent,
  isRecentKeyboardIntent,
  playDoneGlow,
  prefersReducedMotion,
} from "@/lib/motion"
import { detectLaneChanges, type LaneChanges, type LaneEntry } from "@/lib/tickets/lane-changes"

/**
 * Motion hooks.
 * Pure helpers are exported for unit tests.
 */

export type SwapVariant = "fade" | "rise" | "from-right" | "from-left"

const INDICATOR_TRANSITION = ["transform", "width", "height"]
  .map((property) => `${property} var(--mt-dur-move) var(--mt-ease-in-out)`)
  .join(", ")

function subscribeNothing(): () => void {
  return () => {}
}

/** False on the server and during hydration, true afterwards (and on client-only mounts). */
function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  )
}

type Box = { x: number; y: number; width: number; height: number }

/** Offset of `element` inside `ancestor`, from offsets (not client rects) so scrolling never skews it. */
function offsetBox(element: HTMLElement, ancestor: HTMLElement): Box {
  let x = 0
  let y = 0
  let node: HTMLElement | null = element
  while (node && node !== ancestor) {
    x += node.offsetLeft
    y += node.offsetTop
    const parent = node.offsetParent as HTMLElement | null
    // Offsets of a child are relative to the parent's padding edge; add the parent's border.
    if (parent && parent !== ancestor) {
      x += parent.clientLeft
      y += parent.clientTop
    }
    node = parent
  }
  return { x, y, width: element.offsetWidth, height: element.offsetHeight }
}

export function sameBox(a: Box | null, b: Box | null): boolean {
  return !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

type IndicatorState = {
  list: HTMLElement | null
  indicator: HTMLSpanElement | null
  tab: HTMLElement | null
  key: string | null
  fixed: boolean
  box: Box | null
  observer: ResizeObserver | null
  /** Every tab currently observed, so a sibling changing width re-measures the selected one. */
  observed: Set<HTMLElement>
}

function writeIndicator(s: IndicatorState, animate: boolean): void {
  if (!s.list || !s.indicator || !s.tab) return
  const anchor = s.tab.querySelector<HTMLElement>("[data-indicator-anchor]") ?? s.tab
  const box = offsetBox(anchor, s.list)
  if (sameBox(box, s.box)) return
  const first = s.box === null
  s.box = box
  const style = s.indicator.style
  style.transition =
    animate && !first && !isKeyboardIntent() && !prefersReducedMotion() ? INDICATOR_TRANSITION : "none"
  style.transform = `translate3d(${box.x}px, ${box.y}px, 0)`
  if (!s.fixed) {
    style.width = `${box.width}px`
    style.height = `${box.height}px`
  }
}

/** Makes `observer` watch exactly `next` (plus whatever else it observes outside `observed`). */
function syncObserved(observer: ResizeObserver, observed: Set<HTMLElement>, next: readonly HTMLElement[]): void {
  const wanted = new Set(next)
  for (const element of observed) {
    if (!wanted.has(element)) {
      observer.unobserve(element)
      observed.delete(element)
    }
  }
  for (const element of wanted) {
    if (!observed.has(element)) {
      observer.observe(element)
      observed.add(element)
    }
  }
}

/**
 * A single pill that slides between tabs. Tabs carry `data-indicator-key`;
 * the indicator span is rendered as the tablist's first child. `ready` is
 * false on the server and the first client render, so selected tabs keep
 * their own background until the indicator can take over.
 */
export function useSlidingIndicator(
  listRef: RefObject<HTMLElement | null>,
  selectedKey: string,
  opts?: { size?: "measure" | "fixed" }
): { indicatorRef: RefObject<HTMLSpanElement | null>; ready: boolean } {
  const indicatorRef = useRef<HTMLSpanElement | null>(null)
  const state = useRef<IndicatorState>({
    list: null,
    indicator: null,
    tab: null,
    key: null,
    fixed: false,
    box: null,
    observer: null,
    observed: new Set(),
  })
  const ready = useHydrated()
  const fixed = opts?.size === "fixed"

  // Runs every commit (a tablist that mounts later, after an empty state, is
  // still measured) and re-measures every time; `sameBox` makes an unchanged
  // box a no-op. Only a change of the selected key slides.
  useLayoutEffect(() => {
    const s = state.current
    const list = listRef.current
    const indicator = indicatorRef.current
    if (list !== s.list || indicator !== s.indicator) {
      s.observer?.disconnect()
      s.observer = null
      s.observed.clear()
      s.tab = null
      s.box = null
      s.key = null
      s.list = list
      s.indicator = indicator
    }
    const keyChanged = s.key !== null && s.key !== selectedKey
    s.key = selectedKey
    s.fixed = fixed
    if (!list || !indicator) return

    const tabs = Array.from(list.querySelectorAll<HTMLElement>("[data-indicator-key]"))
    if (!s.observer) {
      // Fonts loading, counts changing a sibling's width, container resizes: re-measure without a slide.
      s.observer = new ResizeObserver(() => writeIndicator(s, false))
      s.observer.observe(list)
    }
    syncObserved(s.observer, s.observed, tabs)
    s.tab = tabs.find((tab) => tab.dataset.indicatorKey === selectedKey) ?? null
    writeIndicator(s, keyChanged)
  })

  useEffect(() => {
    const s = state.current
    return () => {
      s.observer?.disconnect()
      s.observer = null
      s.observed.clear()
      s.list = null
      s.indicator = null
      s.tab = null
      s.box = null
      s.key = null
    }
  }, [])

  return { indicatorRef, ready }
}

/** `""`, `null` and `undefined` mean "not known yet" (for example the server `today`). */
export function isBlankKey(key: unknown): boolean {
  return key === "" || key === null || key === undefined
}

export function swapKeyframes(variant: SwapVariant, reduced: boolean): Keyframe[] {
  const from: Keyframe = { opacity: 0 }
  const to: Keyframe = { opacity: 1 }
  if (!reduced && variant !== "fade") {
    from.transform =
      // Literal values: --mt-rise and --mt-lane-shift, which WAAPI keyframes cannot reference reliably.
      variant === "rise" ? "translateY(4px)" : variant === "from-right" ? "translateX(12px)" : "translateX(-12px)"
    to.transform = "none"
  }
  return [from, to]
}

export function swapDuration(variant: SwapVariant): number {
  return variant === "fade" ? 150 : 200
}

/**
 * Fades (and optionally slides) `ref` in when `key` changes. The first run,
 * a blank previous key and keyboard intent are instant; a swap that starts
 * while the previous one still runs finishes it and skips, so flicking
 * through keys never queues fades.
 */
export function useSwapIn<K>(
  ref: RefObject<HTMLElement | null>,
  key: K,
  opts?: { variant?: SwapVariant | ((prev: K, next: K) => SwapVariant); duration?: number }
): void {
  const previousKey = useRef(key)
  const running = useRef<Animation | null>(null)
  const variant = opts?.variant ?? "fade"
  const duration = opts?.duration

  useLayoutEffect(() => {
    const previous = previousKey.current
    previousKey.current = key
    if (Object.is(previous, key) || isBlankKey(previous)) return
    const element = ref.current
    if (!element) return

    const last = running.current
    if (last && last.playState === "running") {
      last.finish()
      running.current = null
      return
    }
    if (isKeyboardIntent()) return

    const resolved = typeof variant === "function" ? variant(previous, key) : variant
    running.current = element.animate(swapKeyframes(resolved, prefersReducedMotion()), {
      duration: duration ?? swapDuration(resolved),
      easing: EASE_OUT,
      fill: "backwards",
    })
  }, [key, ref, variant, duration])
}

const EMPTY_IDS: ReadonlySet<string> = new Set()

/** Ids in `next` that were not in `previous`. */
export function addedIds(previous: readonly string[], next: readonly string[]): ReadonlySet<string> {
  const before = new Set(previous)
  const added = next.filter((id) => !before.has(id))
  return added.length === 0 ? EMPTY_IDS : new Set(added)
}

export function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

/**
 * Ids that appeared since the previous id list within the same `scopeKey`,
 * for an `mt-enter` class. The set is recomputed only when the ids change, so
 * the class stays put (and never replays) across unrelated re-renders.
 */
export function useEnterIds(ids: readonly string[], scopeKey: string): ReadonlySet<string> {
  const [previous, setPrevious] = useState({ ids, scopeKey, entering: EMPTY_IDS })

  if (previous.scopeKey !== scopeKey || !sameIds(previous.ids, ids)) {
    const entering =
      previous.scopeKey !== scopeKey || isKeyboardIntent() ? EMPTY_IDS : addedIds(previous.ids, ids)
    setPrevious({ ids, scopeKey, entering })
    return entering
  }
  return previous.entering
}

type FlipPoint = { left: number; top: number }

/**
 * Position of a client rect inside a container's scrollable content box.
 * Page scroll moves both rects equally and the container's own scroll is
 * added back, so neither kind of scrolling shows up as movement.
 */
export function relativePoint(
  rect: FlipPoint,
  containerRect: FlipPoint,
  container: { clientLeft: number; clientTop: number; scrollLeft: number; scrollTop: number }
): FlipPoint {
  return {
    left: rect.left - containerRect.left - container.clientLeft + container.scrollLeft,
    top: rect.top - containerRect.top - container.clientTop + container.scrollTop,
  }
}

/** Same keys regardless of order. DOM order is not visual order in the masonry grid. */
export function sameMembers(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return b.every((key) => set.has(key))
}

/** Keys whose position moved by more than 1px, with the delta to play from. */
export function flipDeltas(
  before: ReadonlyMap<string, FlipPoint>,
  after: ReadonlyMap<string, FlipPoint>
): Map<string, { dx: number; dy: number }> {
  const deltas = new Map<string, { dx: number; dy: number }>()
  for (const [key, rect] of after) {
    const old = before.get(key)
    if (!old) continue
    const dx = old.left - rect.left
    const dy = old.top - rect.top
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) deltas.set(key, { dx, dy })
  }
  return deltas
}

type FlipSnapshot = { resetKey: string; keys: string[]; points: Map<string, FlipPoint> }

type FlipState = {
  container: HTMLElement | null
  observer: ResizeObserver | null
  frame: number
  snapshot: FlipSnapshot | null
}

/** Every `[data-flip-key]` descendant: masonry nests cards inside column wrappers. */
function flipTargets(container: HTMLElement): { elements: HTMLElement[]; keys: string[] } {
  const elements = Array.from(container.querySelectorAll<HTMLElement>("[data-flip-key]"))
  return { elements, keys: elements.map((element) => element.dataset.flipKey ?? "") }
}

function measureFlip(container: HTMLElement, elements: HTMLElement[], keys: string[]): Map<string, FlipPoint> {
  const box = container.getBoundingClientRect()
  return new Map(
    elements.map((element, index) => [keys[index], relativePoint(element.getBoundingClientRect(), box, container)])
  )
}

/** True while any target runs an animation or transition whose transform would skew its rect. */
function anyMoving(elements: HTMLElement[]): boolean {
  return elements.some(
    (element) =>
      typeof element.getAnimations === "function" &&
      element.getAnimations().some((animation) => animation.playState === "running")
  )
}

/**
 * Re-measures the baseline without animating, so layout-only changes (resize,
 * container-query column switch, masonry reassignment) never glide on the next
 * add or delete. Waits for running glides and enters so it records rest positions.
 */
function rebaselineFlip(f: FlipState): void {
  cancelAnimationFrame(f.frame)
  f.frame = 0
  const container = f.container
  const snapshot = f.snapshot
  if (!container || !snapshot) return
  const { elements, keys } = flipTargets(container)
  if (anyMoving(elements)) {
    f.frame = requestAnimationFrame(() => rebaselineFlip(f))
    return
  }
  f.snapshot = { ...snapshot, points: measureFlip(container, elements, keys) }
}

/**
 * FLIP for a list whose descendants carry `data-flip-key`: when keys are added
 * or removed (and `resetKey` did not change), survivors glide from their old
 * spot. Positions are container-relative, so scrolling never reads as movement.
 * Never use on dnd-kit lists; dnd-kit owns those transforms.
 */
export function useFlipList(
  containerRef: RefObject<HTMLElement | null>,
  opts: { resetKey: string; disabled?: boolean }
): void {
  const flip = useRef<FlipState>({ container: null, observer: null, frame: 0, snapshot: null })
  const animations = useRef(new Set<Animation>())
  const { resetKey, disabled = false } = opts

  useLayoutEffect(() => {
    const f = flip.current
    const container = containerRef.current
    if (container !== f.container) {
      f.observer?.disconnect()
      f.observer = null
      cancelAnimationFrame(f.frame)
      f.frame = 0
      f.snapshot = null
      f.container = container
      if (container) {
        f.observer = new ResizeObserver(() => rebaselineFlip(f))
        f.observer.observe(container)
      }
    }
    if (!container) return

    const { elements, keys } = flipTargets(container)
    const previous = f.snapshot
    const animate =
      !!previous &&
      !disabled &&
      previous.resetKey === resetKey &&
      !sameMembers(previous.keys, keys) &&
      !prefersReducedMotion() &&
      !isKeyboardIntent()

    if (!animate) {
      f.snapshot = { resetKey, keys, points: previous?.points ?? new Map() }
      rebaselineFlip(f)
      return
    }

    // Measure true layout positions, not ones offset by a glide still in flight.
    cancelAnimationFrame(f.frame)
    f.frame = 0
    for (const animation of animations.current) animation.cancel()
    const points = measureFlip(container, elements, keys)
    f.snapshot = { resetKey, keys, points }

    const deltas = flipDeltas(previous.points, points)
    elements.forEach((element, index) => {
      const delta = deltas.get(keys[index])
      if (!delta || element.classList.contains("mt-enter") || element.classList.contains("mt-enter-down")) return
      const animation = element.animate(
        [{ transform: `translate(${delta.dx}px, ${delta.dy}px)` }, { transform: "none" }],
        { duration: 220, easing: EASE_IN_OUT }
      )
      animations.current.add(animation)
      const forget = () => animations.current.delete(animation)
      animation.addEventListener("finish", forget)
      animation.addEventListener("cancel", forget)
    })
  })

  useEffect(() => {
    const f = flip.current
    return () => {
      f.observer?.disconnect()
      f.observer = null
      cancelAnimationFrame(f.frame)
      f.frame = 0
      f.container = null
      f.snapshot = null
    }
  }, [])
}

export type Span = { start: number; end: number }

/** True when the two spans share any length. */
export function overlaps(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end
}

/**
 * Where a gliding clone lands on the vertical axis: its real spot when that
 * is fully inside the visible part of the lane, otherwise the nearest visible
 * edge, fading out on the way (no auto-scroll).
 */
export function glideLanding(top: number, height: number, visible: Span): { top: number; fade: boolean } {
  if (top >= visible.start && top + height <= visible.end) return { top, fade: false }
  if (top < visible.start) return { top: visible.start, fade: true }
  return { top: Math.max(visible.start, visible.end - height), fade: true }
}

/** More crossing cards than this in one update (a big agent batch) move instantly. */
export const MAX_GLIDES = 6

const GLIDE_MS = 300
const SIBLING_MS = 220
const FADE_MS = 150
const ENTER_MS = 200
const TICK_MS = 200

/** A card's place inside its lane's scroll content, from offsets, so scrolling and transforms never skew it. */
type CardSpot = { lane: string; x: number; y: number }

type BoardDom = { cards: Map<string, HTMLElement>; spots: Map<string, CardSpot> }

/**
 * Board DOM contract: each lane scroller is `[data-lane-scroller][data-lane]`
 * and positioned (so it is its cards' offsetParent); each card carries
 * `data-glide-key`; each lane count carries `data-lane-count`.
 */
function measureBoard(board: HTMLElement): BoardDom {
  const cards = new Map<string, HTMLElement>()
  const spots = new Map<string, CardSpot>()
  for (const element of board.querySelectorAll<HTMLElement>("[data-lane-scroller] [data-glide-key]")) {
    const lane = element.closest<HTMLElement>("[data-lane-scroller]")?.dataset.lane
    const key = element.dataset.glideKey
    if (!lane || !key) continue
    cards.set(key, element)
    spots.set(key, { lane, x: element.offsetLeft, y: element.offsetTop })
  }
  return { cards, spots }
}

function laneScroller(board: HTMLElement, lane: string): HTMLElement | null {
  return board.querySelector<HTMLElement>(`[data-lane-scroller][data-lane="${CSS.escape(lane)}"]`)
}

type ViewRect = { left: number; top: number; width: number; height: number }

/** The visible part of a lane: its scroller, below its sticky header, inside the window. */
function visibleArea(scroller: HTMLElement): { x: Span; y: Span } {
  const rect = scroller.getBoundingClientRect()
  const header = scroller.closest("section")?.querySelector("header")
  const headerBottom = header ? header.getBoundingClientRect().bottom : rect.top
  return {
    x: { start: Math.max(rect.left, 0), end: Math.min(rect.right, window.innerWidth) },
    y: {
      start: Math.max(rect.top + scroller.clientTop, headerBottom, 0),
      end: Math.min(rect.bottom - scroller.clientTop, window.innerHeight),
    },
  }
}

/** Rebuilds a viewport rect from a lane-content spot and the lane's current rect and scroll. */
function spotRect(spot: CardSpot, scroller: HTMLElement, size: { width: number; height: number }): ViewRect {
  const rect = scroller.getBoundingClientRect()
  return {
    left: rect.left + scroller.clientLeft + spot.x - scroller.scrollLeft,
    top: rect.top + scroller.clientTop + spot.y - scroller.scrollTop,
    ...size,
  }
}

function laneCounts(entries: readonly LaneEntry[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { status } of entries) counts.set(status, (counts.get(status) ?? 0) + 1)
  return counts
}

type GlideState = {
  entries: readonly LaneEntry[] | null
  spots: Map<string, CardSpot>
  /** Ends every running glide at its final frame (clones removed, cards shown). */
  stops: Set<() => void>
  observer: ResizeObserver | null
  board: HTMLElement | null
}

function stopAll(s: GlideState): void {
  for (const stop of [...s.stops]) stop()
}

/**
 * Card motion on the desktop board (projects UI spec section 7): when cards
 * change lane without a drag (detail sheet, live updates from agents), each
 * glides from its old spot to its new lane as a fixed clone, its new lane
 * siblings and old lane siblings close and open the gap with FLIP, lane
 * counts tick, and moves into Done glow. Cards in `droppedRef` were just
 * dropped by a local drag: dnd-kit owns that motion, so that commit neither
 * glides nor FLIPs. Recent keyboard intent moves instantly; reduced motion
 * fades the card in place. The Done glow plays in every case.
 *
 * Returns `finishGlides`, for a drag that starts mid-glide.
 */
export function useLaneGlide(
  boardRef: RefObject<HTMLElement | null>,
  entries: readonly LaneEntry[],
  droppedRef: RefObject<Set<string>>
): { finishGlides: () => void } {
  const state = useRef<GlideState>({ entries: null, spots: new Map(), stops: new Set(), observer: null, board: null })

  useLayoutEffect(() => {
    const s = state.current
    const board = boardRef.current
    const previous = s.entries
    s.entries = entries
    const dropped = [...droppedRef.current]
    droppedRef.current.clear()
    stopAll(s)

    if (board !== s.board) {
      s.observer?.disconnect()
      s.observer = null
      s.board = board
      if (board) {
        // Resizes move cards without a list change: re-measure quietly.
        s.observer = new ResizeObserver(() => {
          if (s.stops.size === 0 && s.board) s.spots = measureBoard(s.board).spots
        })
        s.observer.observe(board)
      }
    }
    if (!board) {
      s.spots = new Map()
      return
    }

    const oldSpots = s.spots
    const { cards, spots } = measureBoard(board)
    s.spots = spots
    if (!previous) return

    const changes = detectLaneChanges(previous, entries, dropped)
    if (changes.moved.length === 0) return

    // Card fades, enters and sibling moves: a new list mid-move cancels them, so
    // the next measure reads true layout positions.
    const track = (animation: Animation) => {
      const stop = () => {
        s.stops.delete(stop)
        animation.cancel()
      }
      const done = () => s.stops.delete(stop)
      s.stops.add(stop)
      animation.addEventListener("finish", done)
      animation.addEventListener("cancel", done)
    }
    const glowIds = new Set(changes.intoDone)
    const glowFull = (element: HTMLElement) => {
      if (glowIds.has(element.dataset.glideKey ?? "")) playDoneGlow(element)
    }

    const reduced = prefersReducedMotion()
    if (reduced || isRecentKeyboardIntent(performance.now()) || changes.moved.length > MAX_GLIDES) {
      for (const { id } of changes.moved) {
        const element = cards.get(id)
        if (!element) continue
        if (reduced) {
          track(element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: EASE_OUT }))
        }
        glowFull(element)
      }
      return
    }

    const movedIds = new Set(changes.moved.map((change) => change.id))

    // Lane counts tick on the lanes a card left or entered.
    for (const lane of tickedLanes(previous, entries, changes)) {
      const count = board.querySelector<HTMLElement>(`[data-lane-count="${CSS.escape(lane)}"]`)
      count?.animate(swapKeyframes("rise", false), { duration: TICK_MS, easing: EASE_OUT })
    }

    // Siblings in their own lane close or open the gap in place. A commit that
    // also carries a drop skips this: dnd-kit already moved them.
    if (dropped.length === 0) {
      const oldPoints = new Map<string, FlipPoint>()
      const newPoints = new Map<string, FlipPoint>()
      for (const [id, spot] of spots) {
        const old = oldSpots.get(id)
        if (movedIds.has(id) || !old || old.lane !== spot.lane) continue
        oldPoints.set(id, { left: old.x, top: old.y })
        newPoints.set(id, { left: spot.x, top: spot.y })
      }
      for (const [id, { dx, dy }] of flipDeltas(oldPoints, newPoints)) {
        const element = cards.get(id)
        if (!element) continue
        track(
          element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
            duration: SIBLING_MS,
            easing: EASE_IN_OUT,
          })
        )
      }
    }

    // Crossing cards. Hidden by filters or in a hidden lane: siblings only.
    for (const { id, from } of changes.moved) {
      const element = cards.get(id)
      const spot = spots.get(id)
      if (!element || !spot) continue
      const old = oldSpots.get(id)
      const oldScroller = laneScroller(board, old?.lane ?? from)
      const newScroller = laneScroller(board, spot.lane)
      const size = { width: element.offsetWidth, height: element.offsetHeight }
      const oldRect = old && oldScroller ? spotRect(old, oldScroller, size) : null
      const oldArea = oldScroller ? visibleArea(oldScroller) : null
      const onScreen =
        oldRect &&
        oldArea &&
        overlaps({ start: oldRect.top, end: oldRect.top + oldRect.height }, oldArea.y) &&
        overlaps({ start: oldRect.left, end: oldRect.left + oldRect.width }, oldArea.x)

      if (!oldRect || !onScreen || !newScroller) {
        track(
          element.animate(
            [
              { opacity: 0, transform: "translateY(6px) scale(0.98)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: ENTER_MS, easing: EASE_OUT }
          )
        )
        glowFull(element)
        continue
      }

      const newRect = element.getBoundingClientRect()
      const area = visibleArea(newScroller)
      const landing = glideLanding(newRect.top, newRect.height, area.y)
      const fade = landing.fade || newRect.left < area.x.start || newRect.right > area.x.end
      const clone = element.cloneNode(true) as HTMLElement
      for (const name of ["data-glide-key", "data-ticket-id", "id", "tabindex", "role", "aria-describedby", "aria-roledescription"]) {
        clone.removeAttribute(name)
      }
      clone.setAttribute("aria-hidden", "true")
      // Marks the flying copy, for browser tests (tests/e2e/board-motion.spec.ts).
      clone.setAttribute("data-glide-clone", "")
      clone.inert = true
      clone.classList.remove("mt-enter", "mt-done-glow")
      Object.assign(clone.style, {
        position: "fixed",
        left: `${newRect.left}px`,
        top: `${landing.top}px`,
        width: `${newRect.width}px`,
        height: `${newRect.height}px`,
        margin: "0",
        zIndex: "40",
        pointerEvents: "none",
        animation: "none",
        transition: "none",
        transform: "none",
        visibility: "visible",
      })
      document.body.appendChild(clone)
      element.style.visibility = "hidden"
      const glows = glowIds.has(id)
      if (glows) playDoneGlow(clone, "in")

      const dx = oldRect.left - newRect.left
      const dy = oldRect.top - landing.top
      const start = { transform: `translate(${dx}px, ${dy}px)`, opacity: 1 }
      const keyframes: Keyframe[] = fade
        ? [start, { opacity: 1, offset: 0.6 }, { transform: "none", opacity: 0 }]
        : [start, { transform: "none", opacity: 1 }]
      const animation = clone.animate(keyframes, { duration: GLIDE_MS, easing: EASE_OUT, fill: "forwards" })
      let landed = false
      const land = () => {
        if (landed) return
        landed = true
        s.stops.delete(land)
        // Same frame: the clone goes and the real card shows.
        clone.remove()
        element.style.visibility = ""
        if (glows) playDoneGlow(element, "out")
      }
      s.stops.add(land)
      animation.addEventListener("finish", land)
      animation.addEventListener("cancel", land)
    }
  }, [boardRef, entries, droppedRef])

  useEffect(() => {
    const s = state.current
    return () => {
      stopAll(s)
      s.observer?.disconnect()
      s.observer = null
      s.board = null
      s.entries = null
      s.spots = new Map()
    }
  }, [])

  return { finishGlides: () => stopAll(state.current) }
}

export type VisibleLaneMotion = {
  /** Cards that left the visible lane. */
  exits: string[]
  /** Cards that arrived in the visible lane. */
  enters: string[]
  /** Arriving cards whose new lane is Done. */
  glows: string[]
}

/** What the phone board (one lane visible) plays for a set of lane changes. */
export function visibleLaneMotion(changes: LaneChanges, lane: string): VisibleLaneMotion {
  const exits: string[] = []
  const enters: string[] = []
  for (const { id, from, to } of changes.moved) {
    if (from === lane) exits.push(id)
    else if (to === lane) enters.push(id)
  }
  const intoDone = new Set(changes.intoDone)
  return { exits, enters, glows: enters.filter((id) => intoDone.has(id)) }
}

/** Lanes a move left or entered whose count changed, in first-touched order. */
export function tickedLanes(
  previous: readonly LaneEntry[],
  next: readonly LaneEntry[],
  changes: LaneChanges
): string[] {
  const before = laneCounts(previous)
  const after = laneCounts(next)
  const touched = new Set(changes.moved.flatMap((change) => [change.from, change.to]))
  return [...touched].filter((lane) => (before.get(lane) ?? 0) !== (after.get(lane) ?? 0))
}

type PhoneLaneState = {
  scroller: HTMLElement | null
  lane: string | null
  entries: readonly LaneEntry[] | null
  /** Each visible card's wrapper, kept after unmount so a leaving card can be ghosted. */
  items: Map<string, HTMLElement>
  spots: Map<string, LaneSpot>
  stops: Set<() => void>
  observer: ResizeObserver | null
}

/** A card wrapper's place in the lane's scroll content, from offsets, so scrolling and transforms never skew it. */
type LaneSpot = FlipPoint & { width: number }

function measureLane(scroller: HTMLElement): { items: Map<string, HTMLElement>; spots: Map<string, LaneSpot> } {
  const items = new Map<string, HTMLElement>()
  const spots = new Map<string, LaneSpot>()
  for (const element of scroller.querySelectorAll<HTMLElement>("[data-flip-key]")) {
    const key = element.dataset.flipKey
    if (!key) continue
    items.set(key, element)
    spots.set(key, { left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth })
  }
  return { items, spots }
}

/**
 * Card motion on the phone board (projects UI spec 7.2), where one lane is
 * visible: a card leaving that lane without a drag exits with `ghostExit`,
 * siblings close the gap with FLIP, an arriving card gets `.mt-enter`, lane
 * counts tick, and arrivals in Done glow (no-glide timing). Recent keyboard
 * intent and big batches are instant; reduced motion fades arrivals in. The
 * Done glow plays in every case.
 *
 * DOM contract inside `rootRef`: the lane scroller is `[data-lane-scroller]`
 * and positioned (its cards' offsetParent); each card wrapper carries
 * `data-flip-key`; each lane count carries `data-lane-count`.
 */
export function usePhoneLaneMotion(
  rootRef: RefObject<HTMLElement | null>,
  lane: string,
  entries: readonly LaneEntry[]
): void {
  const state = useRef<PhoneLaneState>({
    scroller: null,
    lane: null,
    entries: null,
    items: new Map(),
    spots: new Map(),
    stops: new Set(),
    observer: null,
  })

  useLayoutEffect(() => {
    const s = state.current
    const scroller = rootRef.current?.querySelector<HTMLElement>("[data-lane-scroller]") ?? null
    const previous = s.entries
    const sameScope = scroller !== null && scroller === s.scroller && lane === s.lane
    s.entries = entries
    s.lane = lane
    for (const stop of [...s.stops]) stop()

    if (scroller !== s.scroller) {
      s.observer?.disconnect()
      s.observer = null
      s.scroller = scroller
      if (scroller) {
        // Rotation and resizes move cards without a list change: re-measure quietly.
        s.observer = new ResizeObserver(() => {
          if (s.stops.size === 0 && s.scroller) s.spots = measureLane(s.scroller).spots
        })
        s.observer.observe(scroller)
      }
    }
    const oldItems = s.items
    const oldSpots = s.spots
    if (!scroller) {
      s.items = new Map()
      s.spots = new Map()
      return
    }
    const { items, spots } = measureLane(scroller)
    s.items = items
    s.spots = spots
    if (!previous || !sameScope) return

    const changes = detectLaneChanges(previous, entries)
    if (changes.moved.length === 0) return
    const motion = visibleLaneMotion(changes, lane)
    const cardOf = (id: string) => items.get(id)?.firstElementChild as HTMLElement | null | undefined
    const track = (animation: Animation) => {
      const stop = () => {
        s.stops.delete(stop)
        animation.cancel()
      }
      const done = () => s.stops.delete(stop)
      s.stops.add(stop)
      animation.addEventListener("finish", done)
      animation.addEventListener("cancel", done)
    }

    const reduced = prefersReducedMotion()
    const instant = reduced || isRecentKeyboardIntent(performance.now()) || changes.moved.length > MAX_GLIDES
    if (!instant) {
      // Leaving cards: put the unmounted wrapper back at its old spot for one
      // synchronous moment so ghostExit can clone it, then take it out again.
      for (const id of motion.exits) {
        const element = oldItems.get(id)
        const spot = oldSpots.get(id)
        if (!element || !spot || element.isConnected) continue
        Object.assign(element.style, {
          position: "absolute",
          left: `${spot.left}px`,
          top: `${spot.top}px`,
          width: `${spot.width}px`,
          margin: "0",
        })
        scroller.appendChild(element)
        ghostExit(scroller, id)
        element.remove()
      }

      // Siblings close or open the gap in place.
      const oldPoints = new Map<string, LaneSpot>()
      for (const id of spots.keys()) {
        const old = oldSpots.get(id)
        if (old && !motion.enters.includes(id)) oldPoints.set(id, old)
      }
      for (const [id, { dx, dy }] of flipDeltas(oldPoints, spots)) {
        const element = items.get(id)
        if (!element) continue
        track(
          element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
            duration: SIBLING_MS,
            easing: EASE_IN_OUT,
          })
        )
      }

      for (const id of motion.enters) {
        const element = items.get(id)
        if (!element) continue
        element.classList.add("mt-enter")
        const clear = () => element.classList.remove("mt-enter")
        element.addEventListener("animationend", clear, { once: true })
        element.addEventListener("animationcancel", clear, { once: true })
      }

      const root = rootRef.current
      for (const ticked of tickedLanes(previous, entries, changes)) {
        const count = root?.querySelector<HTMLElement>(`[data-lane-count="${CSS.escape(ticked)}"]`)
        count?.animate(swapKeyframes("rise", false), { duration: TICK_MS, easing: EASE_OUT })
      }
    } else if (reduced) {
      for (const id of motion.enters) {
        const element = items.get(id)
        if (element) track(element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: EASE_OUT }))
      }
    }

    for (const id of motion.glows) {
      const card = cardOf(id)
      if (card) playDoneGlow(card)
    }
  }, [rootRef, lane, entries])

  useEffect(() => {
    const s = state.current
    return () => {
      for (const stop of [...s.stops]) stop()
      s.observer?.disconnect()
      s.observer = null
      s.scroller = null
      s.entries = null
      s.items = new Map()
      s.spots = new Map()
    }
  }, [])
}

/**
 * Plays the Done glow on rows that moved into Done (List view, where rows
 * reorder instantly). Rows carry `data-glide-key` inside `containerRef`.
 */
export function useDoneGlow(containerRef: RefObject<HTMLElement | null>, entries: readonly LaneEntry[]): void {
  const previous = useRef<readonly LaneEntry[] | null>(null)
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = entries
    const container = containerRef.current
    if (!before || !container) return
    for (const id of detectLaneChanges(before, entries).intoDone) {
      const row = container.querySelector<HTMLElement>(`[data-glide-key="${CSS.escape(id)}"]`)
      if (row) playDoneGlow(row)
    }
  }, [containerRef, entries])
}
