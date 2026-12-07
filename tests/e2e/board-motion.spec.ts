import { expect, test, type SeedTicket, type TicketStatus } from "./fixtures"
import type { Locator, Page } from "@playwright/test"

/*
 * Board motion: projects UI spec checks 16 to 20. These check state, not
 * pixels: which lane a card sits in, the lane counts, and what the board's
 * motion code put in the page.
 *
 * What the motion code leaves behind (src/hooks/use-motion.ts, useLaneGlide):
 * - a glide appends a clone of the card marked `data-glide-clone` to <body>,
 *   flies it to the new lane and removes it;
 * - the Done glow adds the `mt-done-glow` class to the card (or its clone).
 * Both last well under a second, so `recordMotion` installs a
 * MutationObserver that logs them as they happen, and tests read that log.
 */

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768

const LABEL: Record<TicketStatus, string> = {
  backlog: "Backlog",
  todo: "Todo",
  in_progress: "In progress",
  in_review: "In review",
  done: "Done",
}

/** The line each empty lane shows (EMPTY_LANE_TEXT in ticket-card.tsx). */
const EMPTY_LINE: Record<TicketStatus, string> = {
  backlog: "Parked ideas live here",
  todo: "Nothing queued",
  in_progress: "Nothing being worked on",
  in_review: "Nothing waiting for you",
  done: "Finished work lands here",
}

const SEED: SeedTicket[] = [
  { ref: "X-1", title: "Moving task", status: "todo" },
  { ref: "X-2", title: "Staying task", status: "todo" },
]

/** Opens the board; on a phone, the given lane's tab. */
async function openBoard(page: Page, key: string, lane: TicketStatus = "todo") {
  await page.goto(`/projects/${key}?view=board`)
  await showLane(page, lane)
}

async function showLane(page: Page, status: TicketStatus) {
  if (!isPhone(page)) return
  const tab = page.getByRole("tablist", { name: "Status" }).getByRole("tab", { name: new RegExp(`^${LABEL[status]}`) })
  await tab.click()
  await expect(tab).toHaveAttribute("aria-selected", "true")
}

/** A desktop lane's card list (named by its heading). */
function lane(page: Page, status: TicketStatus): Locator {
  return page.getByRole("list", { name: LABEL[status], exact: true })
}

function card(scope: Page | Locator, title: string): Locator {
  // `has` is relative to each card, so it is built from the page, not the scope.
  const page = "goto" in scope ? scope : scope.page()
  return scope.locator("[data-ticket-id]").filter({ has: page.getByText(title, { exact: true }) })
}

function laneCount(page: Page, status: TicketStatus): Locator {
  return page.locator(`[data-lane-count="${status}"]`).filter({ visible: true })
}

/** Checks the card sits in `status` and no longer in `from` (phone: via the lane tabs). */
async function expectInLane(page: Page, title: string, status: TicketStatus, from: TicketStatus) {
  if (isPhone(page)) {
    await showLane(page, from)
    await expect(card(page, title)).toHaveCount(0)
    await showLane(page, status)
    await expect(card(page, title)).toBeVisible()
    return
  }
  await expect(card(lane(page, status), title)).toBeVisible()
  await expect(card(lane(page, from), title)).toHaveCount(0)
}

type MotionLog = { glides: string[]; glows: string[] }

/** Starts logging glide clones (their text) and Done glows (the card's key, or "clone"). */
async function recordMotion(page: Page) {
  await page.evaluate(() => {
    const log: MotionLog = { glides: [], glows: [] }
    ;(window as unknown as { __motion: MotionLog }).__motion = log
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "childList" && record.target === document.body) {
          for (const node of record.addedNodes) {
            if (node instanceof HTMLElement && node.hasAttribute("data-glide-clone")) {
              log.glides.push(node.textContent ?? "")
            }
          }
        }
        const target = record.target
        if (record.type === "attributes" && target instanceof HTMLElement && target.classList.contains("mt-done-glow")) {
          log.glows.push(target.dataset.ticketId ?? "clone")
        }
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] })
  })
}

async function motionLog(page: Page): Promise<MotionLog> {
  return page.evaluate(() => (window as unknown as { __motion: MotionLog }).__motion)
}

async function changeStatusInSheet(page: Page, title: string, status: TicketStatus) {
  const item = card(page, title)
  const key = await item.getAttribute("data-ticket-id")
  await item.getByText(title, { exact: true }).click()
  const sheet = page.getByRole("dialog", { name: `Ticket ${key}` })
  await expect(sheet).toBeVisible()
  await sheet.getByRole("button", { name: /^Status\b/ }).click()
  await page.getByRole("menuitemradio", { name: LABEL[status] }).click()
  await expect(sheet.getByRole("button", { name: /^Status\b/ })).toContainText(LABEL[status])
  return { sheet, key: key! }
}

async function closeSheet(page: Page, sheet: Locator) {
  await sheet.getByRole("button", { name: "Close", exact: true }).click()
  await expect(sheet).toBeHidden()
}

test("check 16: a status change in the sheet moves the card, updates the counts and glows on Done", async ({
  page,
  makeProject,
}) => {
  const project = await makeProject(SEED)
  await openBoard(page, project.key)
  await expect(laneCount(page, "todo")).toHaveText("2")
  await expect(laneCount(page, "done")).toHaveText("0")
  await recordMotion(page)

  const { sheet, key } = await changeStatusInSheet(page, "Moving task", "done")
  await expect(laneCount(page, "todo")).toHaveText("1")
  await expect(laneCount(page, "done")).toHaveText("1")
  if (!isPhone(page)) {
    // The card glides to Done and lands with the glow (the phone board shows one
    // lane at a time, so its Done glow only plays in the Done lane itself).
    await expect.poll(async () => (await motionLog(page)).glides.some((text) => text.includes("Moving task"))).toBe(true)
    await expect.poll(async () => (await motionLog(page)).glows).toContain(key)
  }
  await closeSheet(page, sheet)
  await expectInLane(page, "Moving task", "done", "todo")
  await expectInLane(page, "Staying task", "todo", "done")
})

test("check 17: a status change through the API moves the card on the open board without a reload @smoke", async ({
  page,
  makeProject,
  moveTicket,
}) => {
  const project = await makeProject(SEED)
  await openBoard(page, project.key)
  await expect(card(page, "Moving task")).toBeVisible()
  await recordMotion(page)

  await moveTicket(project, "X-1", "in_progress")
  // Live updates, not a reload: the recorder installed above survives only without one.
  await expect(laneCount(page, "in_progress")).toHaveText("1", { timeout: 30_000 })
  await expect(laneCount(page, "todo")).toHaveText("1")
  if (!isPhone(page)) {
    await expect.poll(async () => (await motionLog(page)).glides.some((text) => text.includes("Moving task"))).toBe(true)
  }
  await expectInLane(page, "Moving task", "in_progress", "todo")
  expect(await motionLog(page), "the page was not reloaded").toBeDefined()
})

/** Drags a card with the mouse into a lane, in small steps so dnd-kit tracks it. */
async function dragTo(page: Page, from: Locator, to: Locator) {
  const start = await from.boundingBox()
  const end = await to.boundingBox()
  if (!start || !end) throw new Error("drag: card or lane not on screen")
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(start.x + start.width / 2 + 10, start.y + start.height / 2, { steps: 3 })
  await page.mouse.move(end.x + end.width / 2, end.y + 30, { steps: 15 })
}

test("check 18: dragging a card to another lane moves it with no glide afterwards", async ({ page, makeProject }) => {
  test.skip(isPhone(page), "The phone board has no drag and drop; it moves cards from the detail sheet.")
  const project = await makeProject(SEED)
  await openBoard(page, project.key)
  await recordMotion(page)

  await dragTo(page, card(lane(page, "todo"), "Moving task"), lane(page, "in_review"))
  await page.mouse.up()
  await expect(card(lane(page, "in_review"), "Moving task")).toBeVisible()
  await expect(laneCount(page, "in_review")).toHaveText("1")
  await expect(laneCount(page, "todo")).toHaveText("1")
  // The drop animation has ended once the drag overlay's copy of the card is gone.
  await expect(card(page, "Moving task")).toHaveCount(1)
  expect((await motionLog(page)).glides).toEqual([])

  // Saved.
  await openBoard(page, project.key)
  await expect(card(lane(page, "in_review"), "Moving task")).toBeVisible()
})

test("check 19: with reduced motion a status change moves the card with no glide", async ({ page, makeProject }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const project = await makeProject(SEED)
  await openBoard(page, project.key)
  await recordMotion(page)

  const { sheet, key } = await changeStatusInSheet(page, "Moving task", "done")
  await expect(laneCount(page, "done")).toHaveText("1")
  await expect(laneCount(page, "todo")).toHaveText("1")
  if (!isPhone(page)) {
    // The Done glow still plays (a fade); the card itself never flies.
    await expect.poll(async () => (await motionLog(page)).glows).toContain(key)
  }
  await closeSheet(page, sheet)
  await expectInLane(page, "Moving task", "done", "todo")
  expect((await motionLog(page)).glides).toEqual([])
})

/*
 * Milestone focus design spec part B, section 6 (B1 to B3). These read every
 * Web Animations call the page makes: `logAnimations` wraps
 * `Element.prototype.animate` before the page loads and records what each
 * call animated, so tests check timing, curve and travel, not pixels.
 */

const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)"

type AnimationKind = "panel" | "clone" | "count" | "card" | "ghost" | "other"
type AnimationCall = { kind: AnimationKind; duration: number; easing: string; travels: boolean }
type AnimationLog = { calls: AnimationCall[]; entered: number }

async function logAnimations(page: Page) {
  await page.addInitScript(() => {
    const log: AnimationLog = { calls: [], entered: 0 }
    ;(window as unknown as { __animations: AnimationLog }).__animations = log
    const animate = Element.prototype.animate
    Element.prototype.animate = function (this: Element, keyframes, options) {
      const frames = (Array.isArray(keyframes) ? keyframes : []) as Keyframe[]
      const timing = typeof options === "number" ? { duration: options } : (options ?? {})
      const el = this as HTMLElement
      const last = frames[frames.length - 1]
      const kind: AnimationKind =
        el.id === "tickets-view-panel"
          ? "panel"
          : el.hasAttribute("data-glide-clone")
            ? "clone"
            : el.hasAttribute("data-lane-count")
              ? "count"
              : el.hasAttribute("data-glide-key") || el.hasAttribute("data-flip-key")
                ? "card"
                : el.getAttribute("aria-hidden") === "true" && last?.opacity === 0
                  ? "ghost"
                  : "other"
      log.calls.push({
        kind,
        duration: Number(timing.duration ?? 0),
        easing: String(timing.easing ?? "linear"),
        travels: frames.some((frame) => frame.transform !== undefined && frame.transform !== "none"),
      })
      return animate.call(this, keyframes, options)
    }
    // Phone arrivals enter with the `.mt-enter` CSS animation, not WAAPI.
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.target instanceof HTMLElement && record.target.classList.contains("mt-enter")) log.entered += 1
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] })
  })
}

async function animationCalls(page: Page, kind?: AnimationKind): Promise<AnimationCall[]> {
  const log = await page.evaluate(() => (window as unknown as { __animations: AnimationLog }).__animations)
  return kind ? log.calls.filter((call) => call.kind === kind) : log.calls
}

async function clearAnimationLog(page: Page) {
  await page.evaluate(() => {
    const log = (window as unknown as { __animations: AnimationLog }).__animations
    log.calls.length = 0
    log.entered = 0
  })
}

async function enteredCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __animations: AnimationLog }).__animations.entered)
}

async function chooseMilestone(page: Page, text: string | RegExp) {
  await page.locator("[data-milestone-switcher]").click()
  await page.getByRole("menuitemradio").filter({ hasText: text }).click()
  await expect(page.getByRole("menu")).toHaveCount(0)
}

const MILESTONE_SEED: SeedTicket[] = [
  { ref: "M1", kind: "milestone", title: "Alpha milestone", milestone: "M1", status: "backlog" },
  { ref: "M2", kind: "milestone", title: "Beta milestone", milestone: "M2", status: "backlog" },
  { ref: "M1-1", title: "Alpha task", milestone: "M1", parent: "M1", status: "todo" },
  { ref: "M1-2", title: "Alpha second", milestone: "M1", parent: "M1", status: "todo" },
  { ref: "M2-1", title: "Beta task", milestone: "M2", parent: "M2", status: "todo" },
]

test("B1: a cross-lane glide eases in and out and takes 240 to 300ms by distance", async ({
  page,
  makeProject,
  moveTicket,
}) => {
  test.skip(isPhone(page), "The phone board shows one lane, so nothing glides across lanes.")
  const project = await makeProject([
    { ref: "X-1", title: "Far task", status: "backlog" },
    { ref: "X-2", title: "Near task", status: "todo" },
  ])
  await logAnimations(page)
  await openBoard(page, project.key)
  await expect(card(page, "Far task")).toBeVisible()

  await moveTicket(project, "X-1", "done")
  await expect(laneCount(page, "done")).toHaveText("1", { timeout: 30_000 })
  await expect.poll(async () => (await animationCalls(page, "clone")).filter((call) => call.travels)).toHaveLength(1)
  const [far] = (await animationCalls(page, "clone")).filter((call) => call.travels)
  expect(far.easing).toBe(EASE_IN_OUT)
  expect(far.duration).toBeGreaterThan(270)
  expect(far.duration).toBeLessThanOrEqual(300)

  await clearAnimationLog(page)
  await moveTicket(project, "X-2", "in_progress")
  await expect(laneCount(page, "in_progress")).toHaveText("1", { timeout: 30_000 })
  await expect.poll(async () => (await animationCalls(page, "clone")).filter((call) => call.travels)).toHaveLength(1)
  const [near] = (await animationCalls(page, "clone")).filter((call) => call.travels)
  expect(near.easing).toBe(EASE_IN_OUT)
  expect(near.duration).toBeGreaterThanOrEqual(240)
  expect(near.duration).toBeLessThan(270)
})

test("B2: loading the board fades the panel once, from skeleton to loaded", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await logAnimations(page)
  await page.goto(`/projects/${project.key}?view=board`)
  await expect(laneCount(page, "todo")).toHaveText("2")
  // Long enough for a second, late fade to show up.
  await page.waitForTimeout(800)
  const panel = await animationCalls(page, "panel")
  expect(panel).toHaveLength(1)
  expect(panel[0]).toMatchObject({ duration: 200, travels: false })
})

test("B3: changing the milestone fades the board once and moves no card, also right after an API move", async ({
  page,
  makeProject,
  moveTicket,
}) => {
  const project = await makeProject(MILESTONE_SEED)
  await logAnimations(page)
  await openBoard(page, project.key)
  await expect(card(page, "Alpha task")).toBeVisible()
  await page.waitForTimeout(400)
  await clearAnimationLog(page)

  await chooseMilestone(page, /Alpha milestone/)
  await expect(card(page, "Beta task")).toHaveCount(0)
  await page.waitForTimeout(400)
  expect(await animationCalls(page, "panel")).toEqual([
    { kind: "panel", duration: 150, easing: expect.any(String), travels: false },
  ])
  expect(await animationCalls(page, "clone")).toEqual([])
  expect(await animationCalls(page, "count")).toEqual([])
  expect((await animationCalls(page, "card")).filter((call) => call.travels)).toEqual([])

  // An agent moves a card that stays shown in the target milestone just
  // before the switch. Its refresh is held until the switch has landed, so
  // the order is fixed: the switch carries no card motion, and the refresh
  // then plays as one ordinary move inside the Beta list.
  await chooseMilestone(page, "All milestones")
  await expect(card(page, "Beta task")).toBeVisible()
  await page.waitForTimeout(400)
  await clearAnimationLog(page)
  const refresh = await holdBoardRefreshWith(page, project.key, "in_progress")
  await moveTicket(project, "M2-1", "in_progress")
  await refresh.caught
  await chooseMilestone(page, /Beta milestone/)
  await expect(card(page, "Alpha task")).toHaveCount(0)
  await expect(card(page, "Beta task")).toBeVisible()
  await page.waitForTimeout(400)
  expect(await animationCalls(page, "panel")).toHaveLength(1)
  expect(await animationCalls(page, "clone")).toEqual([])
  expect(await animationCalls(page, "count")).toEqual([])
  expect(await animationCalls(page, "ghost")).toEqual([])
  expect((await animationCalls(page, "card")).filter((call) => call.travels)).toEqual([])

  await clearAnimationLog(page)
  refresh.release()
  await expect(laneCount(page, "in_progress")).toHaveText("1", { timeout: 30_000 })
  await page.waitForTimeout(600)
  expect(await animationCalls(page, "panel"), "the refresh is no second switch").toEqual([])
  if (isPhone(page)) {
    // The Todo lane shows: the card leaves it as one ghost.
    expect(await animationCalls(page, "ghost")).toHaveLength(1)
  } else {
    expect((await animationCalls(page, "clone")).filter((call) => call.travels)).toHaveLength(1)
  }
})

/**
 * Holds the board's live refreshes that carry a ticket in `status` (server
 * action POSTs) until `release()`. `caught` resolves when the first arrives.
 */
async function holdBoardRefreshWith(page: Page, projectKey: string, status: TicketStatus) {
  let release!: () => void
  let caught!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  const arrived = new Promise<void>((resolve) => (caught = resolve))
  await page.route(
    (url) => url.pathname === `/projects/${projectKey}`,
    async (route) => {
      const request = route.request()
      if (request.method() !== "POST" || request.headers()["next-action"] === undefined) return route.fallback()
      const response = await route.fetch()
      const body = await response.text()
      if (body.includes(`"status":"${status}"`)) {
        caught()
        await gate
      }
      await route.fulfill({ response, body })
    }
  )
  return { caught: arrived, release }
}

test("phone: an API move out of the lane ghosts out and ticks the count, a move in enters", async ({
  page,
  makeProject,
  moveTicket,
}) => {
  test.skip(!isPhone(page), "Phone board only: one lane visible.")
  const project = await makeProject([
    { ref: "X-1", title: "Leaving task", status: "todo" },
    { ref: "X-2", title: "Staying task", status: "todo" },
    { ref: "X-3", title: "Arriving task", status: "backlog" },
  ])
  await logAnimations(page)
  await openBoard(page, project.key, "todo")
  await expect(card(page, "Leaving task")).toBeVisible()
  await page.waitForTimeout(400)
  await clearAnimationLog(page)

  await moveTicket(project, "X-1", "done")
  await expect(card(page, "Leaving task")).toHaveCount(0, { timeout: 30_000 })
  await expect.poll(async () => (await animationCalls(page, "ghost")).length).toBe(1)
  expect((await animationCalls(page, "count")).length).toBeGreaterThan(0)

  await moveTicket(project, "X-3", "todo")
  await expect(card(page, "Arriving task")).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => enteredCount(page)).toBeGreaterThan(0)
})

test("reduced motion: API moves fade the card in place and the switcher fades without travel", async ({
  page,
  makeProject,
  moveTicket,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const project = await makeProject(MILESTONE_SEED)
  await logAnimations(page)
  await openBoard(page, project.key, "in_progress")
  await expect(laneCount(page, "todo")).toHaveText("3")
  await page.waitForTimeout(400)
  await clearAnimationLog(page)

  await moveTicket(project, "M1-1", "in_progress")
  await expect(laneCount(page, "in_progress")).toHaveText("1", { timeout: 30_000 })
  await expect.poll(async () => (await animationCalls(page, "card")).filter((call) => call.duration === 150)).toHaveLength(1)
  expect((await animationCalls(page, "card")).filter((call) => call.travels)).toEqual([])
  expect(await animationCalls(page, "clone")).toEqual([])

  await clearAnimationLog(page)
  await chooseMilestone(page, /Beta milestone/)
  await expect(laneCount(page, "in_progress")).toHaveText("0")
  await page.waitForTimeout(400)
  const panel = await animationCalls(page, "panel")
  expect(panel).toHaveLength(1)
  expect(panel[0].travels).toBe(false)
  expect(await animationCalls(page, "clone")).toEqual([])
})

test("check 20: each empty lane shows its line, and dragging over one shows the drop hint", async ({
  page,
  makeProject,
}) => {
  const project = await makeProject([{ ref: "X-1", title: "Moving task", status: "todo" }])
  await openBoard(page, project.key)
  for (const status of ["backlog", "in_progress", "in_review", "done"] as const) {
    await showLane(page, status)
    const scope = isPhone(page) ? page : lane(page, status)
    await expect(scope.getByText(EMPTY_LINE[status], { exact: true })).toBeVisible()
  }
  if (isPhone(page)) return // The phone board has no drag and drop, so no drop hint.

  const target = lane(page, "done")
  await dragTo(page, card(lane(page, "todo"), "Moving task"), target)
  await expect(target.getByText("Drop to move here", { exact: true })).toBeVisible()
  await expect(target.getByText(EMPTY_LINE.done, { exact: true })).toHaveCount(0)
  // Cancel: nothing moves and the line comes back.
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await expect(target.getByText(EMPTY_LINE.done, { exact: true })).toBeVisible()
  await expect(card(lane(page, "todo"), "Moving task")).toBeVisible()
  await expect(laneCount(page, "done")).toHaveText("0")
})
