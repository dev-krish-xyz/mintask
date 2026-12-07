"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react"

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
import {
  detectSectionChanges,
  holdDoneLabel,
  type SectionChanges,
  type SectionEntry,
} from "@/lib/tickets/milestone-changes"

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
  opts?: {
    variant?: SwapVariant | ((prev: K, next: K) => SwapVariant)
    duration?: number | ((prev: K, next: K) => number)
  }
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
      duration: typeof duration === "function" ? duration(previous, key) : (duration ?? swapDuration(resolved)),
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

/**
 * How long a cross-lane glide takes for a trip of `distance` px (design spec
 * B1): about 250ms for one lane, never under 240ms nor over 300ms.
 */
export function glideDuration(distance: number): number {
  return Math.min(300, Math.max(240, 200 + distance * 0.1))
}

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
  resetKey: string | null
  spots: Map<string, CardSpot>
  /** Ends every running glide at its final frame (clones removed, cards shown). */
  stops: Set<() => void>
  observer: ResizeObserver | null
  board: HTMLElement | null
}

/**
 * The lane changes since the last commit, or null when there is nothing to
 * compare: the first commit, or a `resetKey` change (the milestone switcher),
 * even when the list changed in the same commit.
 */
export function laneChangesInScope(
  previous: { entries: readonly LaneEntry[] | null; resetKey: string | null },
  entries: readonly LaneEntry[],
  resetKey: string,
  droppedIds: Iterable<string> = []
): LaneChanges | null {
  if (!previous.entries || previous.resetKey !== resetKey) return null
  return detectLaneChanges(previous.entries, entries, droppedIds)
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
 * A commit whose `resetKey` changed (the Board milestone switcher) shows a
 * list that is not comparable to the last one: it stops running motion and
 * only re-measures, with no glide, FLIP, count tick or glow.
 *
 * Returns `finishGlides`, for a drag that starts mid-glide.
 */
export function useLaneGlide(
  boardRef: RefObject<HTMLElement | null>,
  entries: readonly LaneEntry[],
  droppedRef: RefObject<Set<string>>,
  resetKey: string
): { finishGlides: () => void } {
  const state = useRef<GlideState>({
    entries: null,
    resetKey: null,
    spots: new Map(),
    stops: new Set(),
    observer: null,
    board: null,
  })

  useLayoutEffect(() => {
    const s = state.current
    const board = boardRef.current
    const previous = s.entries
    const previousKey = s.resetKey
    s.entries = entries
    s.resetKey = resetKey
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
    const changes = laneChangesInScope({ entries: previous, resetKey: previousKey }, entries, resetKey, dropped)
    if (!previous || !changes || changes.moved.length === 0) return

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
      // In-out: a card crossing the screen while visible eases in and out (motion spec 1.2).
      const animation = clone.animate(keyframes, {
        duration: glideDuration(Math.hypot(dx, dy)),
        easing: EASE_IN_OUT,
        fill: "forwards",
      })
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
  }, [boardRef, entries, droppedRef, resetKey])

  useEffect(() => {
    const s = state.current
    return () => {
      stopAll(s)
      s.observer?.disconnect()
      s.observer = null
      s.board = null
      s.entries = null
      s.resetKey = null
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
  resetKey: string | null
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
 * Done glow plays in every case. A commit whose `resetKey` changed (the
 * milestone switcher) only re-measures, like `useLaneGlide`.
 *
 * DOM contract inside `rootRef`: the lane scroller is `[data-lane-scroller]`
 * and positioned (its cards' offsetParent); each card wrapper carries
 * `data-flip-key`; each lane count carries `data-lane-count`.
 */
export function usePhoneLaneMotion(
  rootRef: RefObject<HTMLElement | null>,
  lane: string,
  entries: readonly LaneEntry[],
  resetKey: string
): void {
  const state = useRef<PhoneLaneState>({
    scroller: null,
    lane: null,
    resetKey: null,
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
    const previousKey = s.resetKey
    const sameView = scroller !== null && scroller === s.scroller && lane === s.lane
    s.entries = entries
    s.lane = lane
    s.resetKey = resetKey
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
    if (!sameView) return
    const changes = laneChangesInScope({ entries: previous, resetKey: previousKey }, entries, resetKey)
    if (!previous || !changes || changes.moved.length === 0) return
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
  }, [rootRef, lane, entries, resetKey])

  useEffect(() => {
    const s = state.current
    return () => {
      for (const stop of [...s.stops]) stop()
      s.observer?.disconnect()
      s.observer = null
      s.scroller = null
      s.entries = null
      s.resetKey = null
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

export type SectionMotionPlan = {
  /** Some row changed place, so rows and sections FLIP. */
  moves: boolean
  /** More row changes than `MAX_GLIDES` (a big agent batch): layout changes apply instantly. */
  overBudget: boolean
  /** Section keys that do not glide in this refresh: milestones that just completed (held, or landing at once). */
  frozen: ReadonlySet<string>
  /** The milestone that plays the completion sequence (design 5.3): the first one completed, within budget. */
  sequence: string | null
  /** Anything shown changed; a refresh of identical data is not a change and interrupts nothing. */
  changed: boolean
}

/** How one Milestones view refresh moves (milestone focus design 5.2, 5.4). Siblings are free, as on the board. */
export function planSectionMotion(changes: SectionChanges): SectionMotionPlan {
  const count = changes.reordered.length + changes.arrived.length + changes.departed.length
  const overBudget = count > MAX_GLIDES
  return {
    moves: count > 0,
    overBudget,
    frozen: new Set(changes.completed),
    sequence: overBudget ? null : (changes.completed[0] ?? null),
    changed: Object.values(changes).some((list) => list.length > 0),
  }
}

/** A row wrapper's place: content-relative to the container (`abs`) and to its section (`rel`). */
type SectionRowSpot = { section: string; abs: LaneSpot; rel: FlipPoint; hidden: boolean }

type SectionLayout = {
  rows: Map<string, HTMLElement>
  rowSpots: Map<string, SectionRowSpot>
  sections: Map<string, HTMLElement>
  sectionSpots: Map<string, FlipPoint>
}

const EMPTY_LAYOUT: SectionLayout = { rows: new Map(), rowSpots: new Map(), sections: new Map(), sectionSpots: new Map() }

/** Offsets, not client rects, so page scroll, the phone's inner scroll and running FLIPs never skew a spot. */
function measureSections(container: HTMLElement): SectionLayout {
  const sections = new Map<string, HTMLElement>()
  const sectionSpots = new Map<string, FlipPoint>()
  for (const element of container.querySelectorAll<HTMLElement>("[data-section-key]")) {
    const key = element.dataset.sectionKey
    if (!key) continue
    const box = offsetBox(element, container)
    sections.set(key, element)
    sectionSpots.set(key, { left: box.x, top: box.y })
  }
  const rows = new Map<string, HTMLElement>()
  const rowSpots = new Map<string, SectionRowSpot>()
  for (const element of container.querySelectorAll<HTMLElement>("[data-flip-key]")) {
    const key = element.dataset.flipKey
    const section = element.parentElement?.closest<HTMLElement>("[data-section-key]")?.dataset.sectionKey
    if (!key || !section) continue
    const box = offsetBox(element, container)
    const base = sectionSpots.get(section) ?? { left: 0, top: 0 }
    rows.set(key, element)
    rowSpots.set(key, {
      section,
      abs: { left: box.x, top: box.y, width: box.width },
      rel: { left: box.x - base.left, top: box.y - base.top },
      // Rows of a folded section stay in the DOM, inert and clipped.
      hidden: element.closest("[inert]") !== null,
    })
  }
  return { rows, rowSpots, sections, sectionSpots }
}

/** How the held milestone's release plays (design 5.3). */
type SectionRelease =
  /** The sequence ran to its end: sections glide from their spots just before release. */
  | { mode: "glide"; from: SectionLayout }
  /** Interrupted by a fold toggle: jump to the released state. */
  | { mode: "instant" }
  /** The hold failed a DOM condition: play the refresh as if nothing had been held. */
  | { mode: "deferred"; old: SectionLayout; changes: SectionChanges }

type MilestonesMotionState = {
  container: HTMLElement | null
  resetKey: string | null
  entries: readonly SectionEntry[] | null
  /** The milestone held at the last commit. */
  held: string | null
  release: SectionRelease | null
  layout: SectionLayout
  stops: Set<() => void>
  timers: number[]
  observer: ResizeObserver | null
  observed: Set<HTMLElement>
  /**
   * The element holding focus inside the container, with its section key, to
   * hand focus on when a refresh removes it. Cleared once focus moves
   * elsewhere while the element stays in the page.
   */
  focused: { element: Element; section: string } | null
  onFocusIn: ((event: FocusEvent) => void) | null
  onFocusOut: ((event: FocusEvent) => void) | null
}

export type MilestoneCompleting = { id: string; phase: "glow" | "fold" }

type HoldState = { entries: readonly SectionEntry[]; resetKey: string; completing: MilestoneCompleting | null }

/** Completion sequence timeline (design 5.3), from the refresh. */
const HEADER_GLOW_AT = 300
const FOLD_AT = 700
const RELEASE_AT = 840

/**
 * The milestone to hold for a new render, from the conditions known in
 * render; the DOM ones (header in view, focus outside) are checked after
 * commit. A refresh with no visible change keeps the running hold; any other
 * change ends it.
 */
function nextCompleting(hold: HoldState, entries: readonly SectionEntry[], resetKey: string): MilestoneCompleting | null {
  if (hold.resetKey !== resetKey) return null
  const plan = planSectionMotion(detectSectionChanges(hold.entries, entries))
  if (!plan.changed) return hold.completing
  if (plan.sequence === null || prefersReducedMotion() || isRecentKeyboardIntent(performance.now())) return null
  return { id: plan.sequence, phase: "glow" }
}

/** True when `element` shows inside the container's visible area (the phone's inner scroller or the page viewport). */
function inVisibleArea(element: HTMLElement, container: HTMLElement): boolean {
  const box = element.getBoundingClientRect()
  const area = container.getBoundingClientRect()
  const top = Math.max(area.top, 0)
  const bottom = Math.min(area.bottom, window.innerHeight)
  return box.height > 0 && box.bottom > top && box.top < bottom
}

function sectionElement(container: HTMLElement, key: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(`[data-section-key="${CSS.escape(key)}"]`)
}

function stopMilestones(s: MilestonesMotionState): void {
  for (const stop of [...s.stops]) stop()
  for (const timer of s.timers) window.clearTimeout(timer)
  s.timers = []
}

function trackAnimation(s: MilestonesMotionState, animation: Animation): void {
  const stop = () => {
    s.stops.delete(stop)
    animation.cancel()
  }
  const done = () => s.stops.delete(stop)
  s.stops.add(stop)
  animation.addEventListener("finish", done)
  animation.addEventListener("cancel", done)
}

function flipElement(s: MilestonesMotionState, element: HTMLElement, dx: number, dy: number): void {
  trackAnimation(
    s,
    element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
      duration: SIBLING_MS,
      easing: EASE_IN_OUT,
    })
  )
}

function tickCounts(s: MilestonesMotionState, container: HTMLElement, ids: readonly string[]): void {
  for (const id of ids) {
    for (const count of container.querySelectorAll<HTMLElement>(`[data-section-count="${CSS.escape(id)}"]`)) {
      trackAnimation(s, count.animate(swapKeyframes("rise", false), { duration: TICK_MS, easing: EASE_OUT }))
    }
  }
}

function enter(element: HTMLElement): void {
  element.classList.add("mt-enter")
  const clear = () => element.classList.remove("mt-enter")
  element.addEventListener("animationend", clear, { once: true })
  element.addEventListener("animationcancel", clear, { once: true })
}

/**
 * One refresh's motion (design 5.2): leaving rows fade in place, sections and
 * rows FLIP, arriving rows enter, counts tick, rows reaching Done glow.
 * Keys in `frozen` land without a glide; `freezeSections` lands every
 * section at once (a hold the refresh interrupted jumps to its release).
 */
function playSectionRefresh(
  s: MilestonesMotionState,
  container: HTMLElement,
  old: SectionLayout,
  layout: SectionLayout,
  changes: SectionChanges,
  extra: { frozen?: string | null; freezeSections?: boolean } = {}
): void {
  const plan = planSectionMotion(changes)
  const instant = plan.overBudget || isRecentKeyboardIntent(performance.now())
  const frozen = new Set(plan.frozen)
  if (extra.frozen) frozen.add(extra.frozen)

  if (!instant && plan.moves) {
    const arrived = new Set(changes.arrived)

    // Leaving rows: put the unmounted wrapper back at its old spot for one
    // synchronous moment so ghostExit can clone it, then take it out again.
    // A temporary key keeps it apart from the same row arriving elsewhere.
    for (const id of changes.departed) {
      const element = old.rows.get(id)
      const spot = old.rowSpots.get(id)
      if (!element || !spot || spot.hidden || element.isConnected) continue
      const ghostKey = `ghost:${id}`
      element.dataset.flipKey = ghostKey
      Object.assign(element.style, {
        position: "absolute",
        left: `${spot.abs.left}px`,
        top: `${spot.abs.top}px`,
        width: `${spot.abs.width}px`,
        margin: "0",
      })
      container.appendChild(element)
      ghostExit(container, ghostKey)
      element.remove()
    }

    // Sections close or open the gap; rows glide inside their section.
    if (!extra.freezeSections) {
      const oldSections = new Map<string, FlipPoint>()
      for (const [key, point] of old.sectionSpots) if (!frozen.has(key)) oldSections.set(key, point)
      for (const [key, { dx, dy }] of flipDeltas(oldSections, layout.sectionSpots)) {
        const element = layout.sections.get(key)
        if (element) flipElement(s, element, dx, dy)
      }
    }
    const oldRows = new Map<string, FlipPoint>()
    const newRows = new Map<string, FlipPoint>()
    for (const [id, spot] of layout.rowSpots) {
      const before = old.rowSpots.get(id)
      if (spot.hidden || arrived.has(id) || !before || before.hidden || before.section !== spot.section) continue
      oldRows.set(id, before.rel)
      newRows.set(id, spot.rel)
    }
    for (const [id, { dx, dy }] of flipDeltas(oldRows, newRows)) {
      const element = layout.rows.get(id)
      if (element) flipElement(s, element, dx, dy)
    }

    for (const id of changes.arrived) {
      const element = layout.rows.get(id)
      if (element && !layout.rowSpots.get(id)?.hidden) enter(element)
    }
  }

  if (!instant) tickCounts(s, container, changes.ticked)

  for (const id of changes.intoDone) {
    const wrapper = layout.rows.get(id)
    if (!wrapper || layout.rowSpots.get(id)?.hidden) continue
    playDoneGlow(wrapper.querySelector<HTMLElement>("[data-glide-key]") ?? wrapper)
  }
}

/** Release at the end of the sequence (840ms): every section glides from its spot just before, the Done label enters if new, `Done N` ticks. */
function playSectionRelease(s: MilestonesMotionState, container: HTMLElement, from: SectionLayout, layout: SectionLayout): void {
  for (const [key, { dx, dy }] of flipDeltas(from.sectionSpots, layout.sectionSpots)) {
    const element = layout.sections.get(key)
    if (element) flipElement(s, element, dx, dy)
  }
  const label = layout.sections.get("done-label")
  if (label && !from.sections.has("done-label")) enter(label)
  tickCounts(s, container, ["done-label"])
}

/**
 * Keeps focus off `body` when a section that held it is replaced (a
 * completed milestone becomes its folded row): focus moves to the folded
 * row's fold toggle, or the section title when it lands unfolded. Only when
 * the focused element was really removed and focus fell to `body`; focus the
 * user moved elsewhere is left alone.
 */
function handOffFocus(s: MilestonesMotionState, container: HTMLElement, replaced: readonly string[]): void {
  const focused = s.focused
  const active = document.activeElement
  if (!focused || focused.element.isConnected || !replaced.includes(focused.section)) return
  if (active !== null && active !== document.body) return
  s.focused = null
  const element = sectionElement(container, focused.section)
  const target =
    element?.tagName === "SECTION"
      ? element.querySelector<HTMLElement>("h2 button")
      : element?.querySelector<HTMLElement>("button[aria-expanded]")
  target?.focus()
}

function removeFocusListeners(s: MilestonesMotionState): void {
  if (s.container && s.onFocusIn) s.container.removeEventListener("focusin", s.onFocusIn)
  if (s.container && s.onFocusOut) s.container.removeEventListener("focusout", s.onFocusOut)
  s.onFocusIn = null
  s.onFocusOut = null
  s.focused = null
}

const releaseHold = (hold: HoldState): HoldState => (hold.completing ? { ...hold, completing: null } : hold)

/**
 * Live row motion on the Milestones view (milestone focus design 5): when the
 * ticket list changes (live updates, the detail sheet), rows that re-sort
 * glide (FLIP), arriving rows enter, leaving rows fade out in place while
 * siblings and sections close the gap, rows reaching Done glow, and section
 * counts tick. Never on the first commit, a `resetKey` change (project or
 * filters), fold toggles (the list did not change), recent keyboard intent,
 * more than `MAX_GLIDES` row changes, or reduced motion (which also drops the
 * glow).
 *
 * A milestone reaching Done plays the completion sequence (design 5.3):
 * `completing` holds it in its open slot (the view renders it there), its
 * header glows at 300ms, `phase` turns "fold" at 700ms, and at 840ms it is
 * released and every section glides to its new spot. It lands at once
 * instead when its header is out of view, focus is inside it (focus then
 * moves to its folded row), the refresh is over budget, or another
 * completion runs in the same refresh. A new change, a scope change or
 * `finish()` (call it on fold toggles) ends a running hold at once.
 *
 * DOM contract inside `containerRef` (positioned): each section block or
 * folded row carries `data-section-key`, each row wrapper `data-flip-key`,
 * each count `data-section-count`, and each section header `data-section-header`.
 */
export function useMilestonesMotion(
  containerRef: RefObject<HTMLElement | null>,
  entries: readonly SectionEntry[],
  opts: { resetKey: string }
): { completing: MilestoneCompleting | null; finish: () => void } {
  const { resetKey } = opts
  // Previous-value-in-state (as `useEnterIds`): the view needs the hold in
  // the same render to place the held section.
  const [hold, setHold] = useState<HoldState>({ entries, resetKey, completing: null })
  let completing = hold.completing
  if (hold.entries !== entries || hold.resetKey !== resetKey) {
    completing = nextCompleting(hold, entries, resetKey)
    setHold({ entries, resetKey, completing })
  }
  const heldId = completing?.id ?? null

  const state = useRef<MilestonesMotionState>({
    container: null,
    resetKey: null,
    entries: null,
    held: null,
    release: null,
    layout: EMPTY_LAYOUT,
    stops: new Set(),
    timers: [],
    observer: null,
    observed: new Set(),
    focused: null,
    onFocusIn: null,
    onFocusOut: null,
  })

  const finish = useCallback(() => {
    const s = state.current
    if (!s.held) return
    for (const timer of s.timers) window.clearTimeout(timer)
    s.timers = []
    s.release = { mode: "instant" }
    setHold(releaseHold)
  }, [])

  useLayoutEffect(() => {
    const s = state.current
    const container = containerRef.current
    const previous = s.entries
    const sameScope = container !== null && container === s.container && resetKey === s.resetKey
    const refreshed = !sameScope || entries !== previous
    const changes = refreshed && previous && sameScope ? detectSectionChanges(previous, entries) : null
    const changed = changes ? planSectionMotion(changes).changed : refreshed
    const wasHeld = s.held
    const release = s.release
    s.entries = entries
    s.resetKey = resetKey
    s.held = heldId
    s.release = null
    // A real change or a new scope ends whatever is playing.
    if (changed) stopMilestones(s)

    if (container !== s.container) {
      s.observer?.disconnect()
      s.observed.clear()
      s.observer = null
      removeFocusListeners(s)
      s.container = container
      if (container) {
        // Fold toggles and resizes move rows without a list change: re-measure quietly.
        s.observer = new ResizeObserver(() => {
          if (s.container) s.layout = measureSections(s.container)
        })
        s.onFocusIn = (event) => {
          const target = event.target instanceof Element ? event.target : null
          const section = target?.closest<HTMLElement>("[data-section-key]")?.dataset.sectionKey
          s.focused = target && section ? { element: target, section } : null
        }
        // Focus leaving the element (to the sheet, another control, or empty
        // space) forgets it once the move settles; a removed element is kept
        // for `handOffFocus`. A move inside the container is a new focusin.
        s.onFocusOut = () => {
          const focused = s.focused
          window.setTimeout(() => {
            if (s.focused === focused && focused?.element.isConnected) s.focused = null
          }, 0)
        }
        container.addEventListener("focusin", s.onFocusIn)
        container.addEventListener("focusout", s.onFocusOut)
      }
    }
    if (!container) {
      s.layout = EMPTY_LAYOUT
      return
    }
    const old = s.layout
    const layout = measureSections(container)
    s.layout = layout
    if (s.observer) syncObserved(s.observer, s.observed, [container, ...layout.sections.values()])
    const reduced = prefersReducedMotion()

    if (!refreshed) {
      // Same list: the held milestone changed phase (the fold is CSS) or was released.
      if (wasHeld && !heldId) {
        if (release?.mode === "deferred" && !reduced) playSectionRefresh(s, container, release.old, layout, release.changes)
        else if (release?.mode === "glide" && !reduced) playSectionRelease(s, container, release.from, layout)
        handOffFocus(s, container, [wasHeld])
      }
      return
    }
    if (!changes || !previous) {
      // New scope: re-measure only; a hold left from the old scope ends
      // (a new container; a new resetKey never holds).
      if (heldId) s.timers.push(window.setTimeout(() => setHold(releaseHold), 0))
      return
    }
    if (!changed) return

    if (heldId) {
      const section = layout.sections.get(heldId)
      const header = section?.querySelector<HTMLElement>("[data-section-header]")
      if (reduced || !section || !header || !inVisibleArea(header, container) || section.contains(document.activeElement)) {
        // Land at once: the release commit plays this refresh as if nothing were held.
        s.release = { mode: "deferred", old, changes: detectSectionChanges(holdDoneLabel(previous, wasHeld), entries) }
        setHold(releaseHold)
        return
      }
    }
    // Counts as shown: the held milestone is not in `Done N` until its release ticks it.
    const shown = wasHeld || heldId ? detectSectionChanges(holdDoneLabel(previous, wasHeld), holdDoneLabel(entries, heldId)) : changes
    if (!reduced) playSectionRefresh(s, container, old, layout, shown, { frozen: wasHeld, freezeSections: wasHeld !== null })
    handOffFocus(s, container, wasHeld ? [...changes.completed, wasHeld] : changes.completed)
    if (!heldId) return

    const id = heldId
    s.timers.push(
      window.setTimeout(() => {
        const header = sectionElement(container, id)?.querySelector<HTMLElement>("[data-section-header]")
        const glow = header ? playDoneGlow(header) : null
        if (glow) trackAnimation(s, glow)
      }, HEADER_GLOW_AT),
      window.setTimeout(() => {
        setHold((current) =>
          current.completing?.id === id ? { ...current, completing: { id, phase: "fold" } } : current
        )
      }, FOLD_AT),
      window.setTimeout(() => {
        s.timers = []
        s.release = { mode: "glide", from: measureSections(container) }
        setHold(releaseHold)
      }, RELEASE_AT)
    )

  }, [containerRef, entries, resetKey, heldId, completing?.phase])

  useEffect(() => {
    const s = state.current
    return () => {
      stopMilestones(s)
      s.observer?.disconnect()
      s.observer = null
      s.observed.clear()
      removeFocusListeners(s)
      s.container = null
      s.entries = null
      s.held = null
      s.release = null
      s.layout = EMPTY_LAYOUT
    }
  }, [])

  return { completing, finish }
}
