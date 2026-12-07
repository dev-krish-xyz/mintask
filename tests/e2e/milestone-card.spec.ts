import { expect, test, type SeedTicket } from "./fixtures"
import type { Locator, Page } from "@playwright/test"

/*
 * The milestone card mark on the Board: milestone focus spec check 8 and
 * design spec section 2. Every milestone card carries a 3px progress line on
 * its bottom edge, green when complete; no other kind has it.
 *
 * Open milestones and the loose task sit in Todo, so the phone shows them in
 * one lane (?lane=todo); the done milestone is checked on desktop.
 */
const SEED: SeedTicket[] = [
  { ref: "M1", kind: "milestone", title: "Three quarters", milestone: "M1", status: "todo" },
  { ref: "M1-1", title: "Part one", milestone: "M1", parent: "M1", status: "done" },
  { ref: "M1-2", title: "Part two", milestone: "M1", parent: "M1", status: "done" },
  { ref: "M1-3", title: "Part three", milestone: "M1", parent: "M1", status: "done" },
  { ref: "M1-4", title: "Part four", milestone: "M1", parent: "M1", status: "todo" },
  { ref: "M2", kind: "milestone", title: "Empty milestone", milestone: "M2", status: "todo" },
  { ref: "M3", kind: "milestone", title: "Finished milestone", milestone: "M3", status: "done" },
  { ref: "M3-1", title: "Finished part", milestone: "M3", parent: "M3", status: "done" },
  { ref: "B-1", kind: "brief", title: "A brief", status: "todo" },
]

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768

const card = (page: Page, title: string) =>
  page.getByRole("tabpanel", { name: "Board" }).locator("[data-ticket-id]").filter({
    has: page.getByText(title, { exact: true }),
  })

const mark = (item: Locator) => item.locator("[data-milestone-mark]")

/** The fill's width as a fraction of the track's. */
async function fillRatio(item: Locator) {
  return mark(item).evaluate((track) => {
    const fill = track.firstElementChild as HTMLElement
    return fill.getBoundingClientRect().width / track.getBoundingClientRect().width
  })
}

/** The complete-state green, read from a probe with the same classes (emerald-500, dark emerald-400). */
async function completeGreen(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("div")
    probe.className = "bg-emerald-500 dark:bg-emerald-400"
    document.body.append(probe)
    const color = getComputedStyle(probe).backgroundColor
    probe.remove()
    return color
  })
}

async function fillColor(item: Locator) {
  return mark(item).evaluate(
    (track) => getComputedStyle(track.firstElementChild as HTMLElement).backgroundColor
  )
}

test("check 8: milestone cards carry the bottom progress line; other kinds do not", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}?view=board&lane=todo`)

  const partial = card(page, "Three quarters")
  await expect(mark(partial)).toBeVisible()
  // 3 of 4 done: three quarters wide, not green, sitting on the card's bottom edge.
  await expect.poll(() => fillRatio(partial)).toBeCloseTo(0.75, 1)
  expect(await fillColor(partial)).not.toBe(await completeGreen(page))
  const [cardBox, markBox] = await Promise.all([partial.boundingBox(), mark(partial).boundingBox()])
  expect(markBox!.height).toBeCloseTo(3, 0)
  expect(Math.abs(cardBox!.y + cardBox!.height - (markBox!.y + markBox!.height))).toBeLessThan(1)

  // No children: the bare track, no fill and no ring.
  const empty = card(page, "Empty milestone")
  await expect(mark(empty)).toBeVisible()
  expect(await fillRatio(empty)).toBe(0)
  await expect(empty.getByRole("img", { name: /children done/ })).toHaveCount(0)

  // Other kinds never carry it.
  await expect(mark(card(page, "A brief"))).toHaveCount(0)
  await expect(mark(card(page, "Part four"))).toHaveCount(0)

  // The line never takes clicks: clicking where it sits opens the card.
  const box = (await mark(partial).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + 1)
  await expect(page.getByRole("dialog")).toContainText("Three quarters")
})

test("check 8: a complete milestone's line is full and green @smoke", async ({ page, makeProject }) => {
  test.skip(isPhone(page), "the Done lane is checked on desktop")
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}?view=board`)

  const finished = card(page, "Finished milestone")
  await expect(mark(finished)).toBeVisible()
  await expect.poll(() => fillRatio(finished)).toBeCloseTo(1, 2)
  expect(await fillColor(finished)).toBe(await completeGreen(page))
})
