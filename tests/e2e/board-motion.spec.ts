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
