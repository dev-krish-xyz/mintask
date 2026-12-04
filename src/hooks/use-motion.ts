"use client"

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react"

import { EASE_IN_OUT, EASE_OUT, isKeyboardIntent, prefersReducedMotion } from "@/lib/motion"

/**
 * Motion hooks. Spec: docs/design/motion-spec.md, section 3.4.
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
