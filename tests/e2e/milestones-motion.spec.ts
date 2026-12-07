import { expect, test, type SeedTicket, type TestProject } from "./fixtures"
import type { Page } from "@playwright/test"

/*
 * Milestones view live motion: milestone focus design 5.5. These check what
 * the motion code started, not pixels. An init script wraps
 * `Element.prototype.animate` and watches classes, logging:
 * - "flip": a row wrapper (`data-flip-key`) gliding;
 * - "section": a section block, folded row or Done label (`data-section-key`) gliding;
 * - "count": a section count (`data-section-count`) ticking;
 * - "ghost": the faded clone of a leaving row (inert, appended by ghostExit);
 * - "glow": the Done glow (`::after` overlay);
 * - "enter": a row given the `mt-enter` class.
 * Each entry keeps the text it moved, so tests name rows by title.
 */

type Motion = { kind: string; text: string; t: number }

const SEED: SeedTicket[] = [
  { ref: "M1", kind: "milestone", title: "Alpha milestone", milestone: "M1", status: "in_progress" },
  { ref: "M1-1", title: "First row", milestone: "M1", parent: "M1", status: "todo" },
  { ref: "M1-2", title: "Second row", milestone: "M1", parent: "M1", status: "todo" },
  { ref: "M1-3", title: "Third row", milestone: "M1", parent: "M1", status: "todo", blocked_by: ["M1-1"] },
  { ref: "X-1", title: "Loose row", status: "todo" },
]

const RECORDER = () => {
  const log: { kind: string; text: string; t: number }[] = []
  // Fold toggles closing (aria-expanded turning false) and opening (turning
  // true), kept apart from the motion log.
  const folds: { text: string; t: number }[] = []
  const opens: { text: string; t: number }[] = []
  ;(window as unknown as { __folds: typeof folds }).__folds = folds
  ;(window as unknown as { __opens: typeof opens }).__opens = opens
  ;(window as unknown as { __motion: typeof log }).__motion = log
  const text = (element: Element) => (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 120)
  const animate = Element.prototype.animate
  Element.prototype.animate = function (this: Element, keyframes, options) {
    const element = this as HTMLElement
    const pseudo = typeof options === "object" && options?.pseudoElement === "::after"
    const kind = pseudo
      ? "glow"
      : element.inert
        ? "ghost"
        : element.dataset.flipKey
          ? "flip"
          : element.dataset.sectionKey
            ? "section"
            : element.dataset.sectionCount
              ? "count"
              : null
    if (kind) log.push({ kind, text: text(element), t: performance.now() })
    return animate.call(this, keyframes, options)
  }
  const watch = () =>
    new MutationObserver((records) => {
      for (const record of records) {
        const target = record.target
        if (!(target instanceof HTMLElement)) continue
        if (record.attributeName === "aria-expanded") {
          const entry = { text: target.getAttribute("aria-label") ?? "", t: performance.now() }
          if (target.getAttribute("aria-expanded") === "false") folds.push(entry)
          else opens.push(entry)
        } else if (target.classList.contains("mt-enter") && (target.dataset.flipKey || target.dataset.sectionKey)) {
          log.push({ kind: "enter", text: text(target), t: performance.now() })
        }
      }
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["class", "aria-expanded"] })
  if (document.documentElement) watch()
  else addEventListener("DOMContentLoaded", watch)
}

async function openMilestones(page: Page, project: TestProject) {
  await page.addInitScript(RECORDER)
  await page.goto(`/projects/${project.key}`)
  await expect(page.getByRole("region", { name: "Alpha milestone", exact: true })).toBeVisible()
}

async function motion(page: Page): Promise<Motion[]> {
  return page.evaluate(() => (window as unknown as { __motion: Motion[] }).__motion)
}

async function clearMotion(page: Page) {
  await page.evaluate(() => {
    ;(window as unknown as { __motion: Motion[] }).__motion.length = 0
  })
}

const kinds = (log: Motion[], kind: string) => log.filter((entry) => entry.kind === kind).map((entry) => entry.text)

function rows(page: Page) {
  return page.getByRole("region", { name: "Alpha milestone", exact: true }).getByRole("listitem")
}

function ticketPath(project: TestProject, ref: string) {
  return `/api/v1/tickets/${encodeURIComponent(`${project.key}:${ref}`)}`
}

async function send(request: Promise<{ ok(): boolean; text(): Promise<string> }>) {
  const res = await request
  expect(res.ok(), await res.text()).toBe(true)
}

/** Waits past every motion of one refresh (glow 400ms, glides 220ms). */
async function settle(page: Page) {
  await page.waitForTimeout(600)
}

// Live updates arrive over SSE or a 5s poll.
const LIVE = { timeout: 30_000 }

test("a status change re-sorts the row with a glide, and nothing else moves", async ({ page, makeProject, moveTicket }) => {
  const project = await makeProject(SEED)
  await openMilestones(page, project)
  await expect(rows(page)).toHaveText([/First row/, /Second row/, /Third row/])
  await clearMotion(page)

  await moveTicket(project, "M1-3", "in_progress")
  await expect(rows(page)).toHaveText([/Third row/, /First row/, /Second row/], LIVE)
  await settle(page)
  const log = await motion(page)
  const flips = kinds(log, "flip")
  expect(flips.some((text) => text.includes("Third row"))).toBe(true)
  expect(flips.some((text) => text.includes("First row"))).toBe(true)
  expect(flips.some((text) => text.includes("Loose row")), "rows in other sections stay put").toBe(false)
  expect(kinds(log, "section"), "sections stay put").toEqual([])
  expect(kinds(log, "enter")).toEqual([])
  expect(kinds(log, "ghost")).toEqual([])
})

test("a created ticket enters its section once", async ({ page, makeProject, api }) => {
  const project = await makeProject(SEED)
  await openMilestones(page, project)
  await clearMotion(page)

  await send(api.post("/api/v1/tickets", { data: { project: project.key, title: "Brand new row", parent: "M1", status: "in_progress" } }))
  await expect(rows(page).first()).toContainText("Brand new row", LIVE)
  await settle(page)
  const log = await motion(page)
  expect(kinds(log, "enter").filter((text) => text.includes("Brand new row"))).toHaveLength(1)
  // The rows below slide down to make room.
  expect(kinds(log, "flip").some((text) => text.includes("First row"))).toBe(true)
  expect(kinds(log, "count").length).toBeGreaterThan(0)
})

test("a deleted ticket fades out in place while the rows below close the gap", async ({ page, makeProject, api }) => {
  const project = await makeProject(SEED)
  await openMilestones(page, project)
  await clearMotion(page)

  await send(api.delete(ticketPath(project, "M1-1")))
  await expect(rows(page)).toHaveText([/Second row/, /Third row/], LIVE)
  await settle(page)
  const log = await motion(page)
  expect(kinds(log, "ghost").some((text) => text.includes("First row"))).toBe(true)
  expect(kinds(log, "flip").some((text) => text.includes("Second row"))).toBe(true)
  // The ghost is gone and left no gap.
  await expect(page.locator("[inert][aria-hidden=true]").filter({ hasText: "First row" })).toHaveCount(0)
})

test("a row reaching Done glows once and the counts tick", async ({ page, makeProject, moveTicket }) => {
  const project = await makeProject(SEED)
  await openMilestones(page, project)
  await clearMotion(page)

  await moveTicket(project, "M1-1", "done")
  const section = page.getByRole("region", { name: "Alpha milestone", exact: true })
  await expect(section.locator("[data-section-count]").filter({ visible: true }).first()).toContainText("1 of 3", LIVE)
  await settle(page)
  const log = await motion(page)
  expect(kinds(log, "glow").filter((text) => text.includes("First row"))).toHaveLength(1)
  expect(kinds(log, "count").some((text) => text.includes("1 of 3"))).toBe(true)
  // It re-sorts to the end of its section as it glows.
  await expect(rows(page)).toHaveText([/Second row/, /Third row/, /First row/])
  expect(kinds(log, "flip").some((text) => text.includes("First row"))).toBe(true)
})

test("first load, a filter change and fold toggles never glide", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await openMilestones(page, project)
  await settle(page)
  expect(await motion(page), "first load").toEqual([])

  // Ready hides Third row (blocked by First row).
  await page.getByRole("button", { name: /^Filters/ }).click()
  await page.getByRole("menuitemradio", { name: "Ready", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(rows(page)).toHaveText([/First row/, /Second row/])
  await settle(page)
  expect(await motion(page), "filter change").toEqual([])

  const panel = page.getByRole("tabpanel")
  await panel.getByRole("button", { name: "Fold M1 Alpha milestone" }).click()
  await expect(panel.getByRole("button", { name: "Unfold M1 Alpha milestone" })).toHaveAttribute("aria-expanded", "false")
  await panel.getByRole("button", { name: "Unfold M1 Alpha milestone" }).click()
  await expect(panel.getByRole("button", { name: "Fold M1 Alpha milestone" })).toHaveAttribute("aria-expanded", "true")
  await settle(page)
  expect(await motion(page), "fold toggles").toEqual([])
})

/*
 * Completion sequence (design 5.3). Every M1 row is done; moving M1 itself
 * to Done completes it. (Import never changes a status, so the last row and
 * the milestone cannot move in one write; the row's own glow is covered by
 * "a row reaching Done glows once".)
 */
const NEARLY_DONE: SeedTicket[] = [
  { ref: "M1", kind: "milestone", title: "Alpha milestone", milestone: "M1", status: "in_progress" },
  { ref: "M1-1", title: "First row", milestone: "M1", parent: "M1", status: "done" },
  { ref: "M1-2", title: "Second row", milestone: "M1", parent: "M1", status: "done" },
  { ref: "M1-3", title: "Third row", milestone: "M1", parent: "M1", status: "done" },
  { ref: "M2", kind: "milestone", title: "Beta milestone", milestone: "M2", status: "todo" },
  { ref: "M2-1", title: "Beta row", milestone: "M2", parent: "M2", status: "todo" },
]

const alphaFolded = (page: Page) => page.getByRole("tabpanel").getByRole("button", { name: "Unfold M1 Alpha milestone" })
const doneCount = (page: Page) => page.locator('[data-section-count="done-label"]')
const headerGlows = (log: Motion[], title: string) =>
  log.filter((entry) => entry.kind === "glow" && entry.text.includes(title))

async function folds(page: Page): Promise<{ text: string; t: number }[]> {
  return page.evaluate(() => (window as unknown as { __folds: { text: string; t: number }[] }).__folds)
}

async function opens(page: Page): Promise<{ text: string; t: number }[]> {
  return page.evaluate(() => (window as unknown as { __opens: { text: string; t: number }[] }).__opens)
}

/** NEARLY_DONE with a Done group already there (one done milestone). */
const WITH_DONE: SeedTicket[] = [
  { ref: "M0", kind: "milestone", title: "Zero milestone", milestone: "M0", status: "done" },
  { ref: "M0-1", title: "Zero row", milestone: "M0", parent: "M0", status: "done" },
  ...NEARLY_DONE,
]

/** `Done N` count ticks (its text is the bare number). */
const doneTicks = (log: Motion[]) => kinds(log, "count").filter((text) => /^\d+$/.test(text))

test("a milestone reaching done glows, folds and glides into the Done group", async ({ page, makeProject, moveTicket }) => {
  const project = await makeProject(NEARLY_DONE)
  await openMilestones(page, project)
  await clearMotion(page)

  await moveTicket(project, "M1", "done")
  await expect(alphaFolded(page)).toBeVisible(LIVE)
  await expect(doneCount(page)).toHaveText("1")
  await settle(page)
  const log = await motion(page)
  const headerGlow = headerGlows(log, "Alpha milestone")
  const glide = log.find((entry) => entry.kind === "section" && entry.text.includes("Alpha milestone"))
  const fold = (await folds(page)).find((entry) => entry.text.includes("Alpha milestone"))
  expect(headerGlow, "the header glows once").toHaveLength(1)
  expect(fold, "then the section folds").toBeDefined()
  expect(glide, "then it glides into Done").toBeDefined()
  expect(fold!.t - headerGlow[0].t).toBeGreaterThan(300)
  expect(glide!.t).toBeGreaterThan(fold!.t)
  // The header glows at 300ms; the glide (220ms) ends within about 1.2s of the refresh.
  expect(glide!.t + 220 - (headerGlow[0].t - 300)).toBeLessThan(1200)
  // The Beta section below closes the gap.
  expect(kinds(log, "section").some((text) => text.includes("Beta milestone"))).toBe(true)
  // The Done group is new: its label enters and its count ticks.
  expect(kinds(log, "enter").some((text) => text.startsWith("Done"))).toBe(true)
  expect(kinds(log, "count").some((text) => text === "1")).toBe(true)
  // The header kept its sticky position while it glowed.
  await expect(page.locator('[data-section-key] [data-section-header]').first()).toHaveCSS("position", "sticky")
})

test("a milestone completing into an existing Done group ticks `Done N` once, at the release", async ({
  page,
  makeProject,
  moveTicket,
}) => {
  const project = await makeProject(WITH_DONE)
  await openMilestones(page, project)
  await expect(doneCount(page)).toHaveText("1")
  await clearMotion(page)

  await moveTicket(project, "M1", "done")
  await expect(alphaFolded(page)).toBeVisible(LIVE)
  await expect(doneCount(page)).toHaveText("2")
  await settle(page)
  const log = await motion(page)
  expect(headerGlows(log, "Alpha milestone"), "the sequence played").toHaveLength(1)
  expect(doneTicks(log)).toEqual(["2"])
  const glide = log.find((entry) => entry.kind === "section" && entry.text.includes("Alpha milestone"))
  const tick = log.find((entry) => entry.kind === "count" && entry.text === "2")
  expect(tick!.t, "the count ticks with the release, not before").toBeGreaterThanOrEqual(glide!.t - 50)
})

test("a milestone the user folded completes without opening and lands folded in Done", async ({
  page,
  makeProject,
  moveTicket,
}) => {
  const project = await makeProject(WITH_DONE)
  await openMilestones(page, project)
  const panel = page.getByRole("tabpanel")
  await panel.getByRole("button", { name: "Fold M1 Alpha milestone" }).click()
  await expect(alphaFolded(page)).toHaveAttribute("aria-expanded", "false")
  await settle(page)
  await clearMotion(page)
  const opensBefore = (await opens(page)).length

  await moveTicket(project, "M1", "done")
  await expect(doneCount(page)).toHaveText("2", LIVE)
  await settle(page)
  const opened = (await opens(page)).slice(opensBefore).filter((entry) => entry.text.includes("Alpha milestone"))
  expect(opened, "it never opens").toEqual([])
  // It lands folded, inside the Done group (after the Done label).
  await expect(alphaFolded(page)).toHaveAttribute("aria-expanded", "false")
  const order = await page
    .locator("[data-section-key]")
    .evaluateAll((elements) => elements.map((element) => (element as HTMLElement).dataset.sectionKey))
  const alphaKey = await alphaFolded(page).evaluate((button) => button.closest<HTMLElement>("[data-section-key]")!.dataset.sectionKey)
  expect(order.indexOf(alphaKey!)).toBeGreaterThan(order.indexOf("done-label"))
})

test("a completion leaves focus alone once the user moved it off the milestone", async ({ page, makeProject, moveTicket }) => {
  const project = await makeProject(NEARLY_DONE)
  await openMilestones(page, project)
  const isPhone = (page.viewportSize()?.width ?? 0) < 768

  // Open a row's sheet, close it (focus returns to the row), then click empty space.
  await rows(page).filter({ hasText: "First row" }).getByRole("button").first().click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await page.mouse.click(isPhone ? 4 : 8, (page.viewportSize()?.height ?? 600) - 4)
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
  const scrolls = () =>
    // The page (desktop) and every inner scroller (the phone's card).
    page.evaluate(() => [
      window.scrollY,
      [...document.querySelectorAll("*")].reduce((sum, element) => sum + element.scrollTop, 0),
    ])
  const scrollBefore = await scrolls()
  await settle(page)

  await moveTicket(project, "M1", "done")
  await expect(alphaFolded(page)).toBeVisible(LIVE)
  await settle(page)
  expect(await page.evaluate(() => document.activeElement === document.body), "focus stays on body").toBe(true)
  expect(await scrolls(), "no scroll jump").toEqual(scrollBefore)
})

test("a milestone completing out of view lands at once", async ({ page, makeProject, moveTicket }) => {
  const filler: SeedTicket[] = Array.from({ length: 24 }, (_, index) => ({
    ref: `M0-${index + 1}`,
    title: `Filler row ${index + 1}`,
    milestone: "M0",
    parent: "M0",
    status: "todo" as const,
  }))
  const project = await makeProject([
    { ref: "M0", kind: "milestone", title: "Zero milestone", milestone: "M0", status: "todo" },
    ...filler,
    ...NEARLY_DONE,
  ])
  await page.addInitScript(RECORDER)
  await page.goto(`/projects/${project.key}`)
  await expect(page.getByRole("region", { name: "Zero milestone", exact: true })).toBeVisible()
  await expect(page.getByRole("region", { name: "Alpha milestone", exact: true }).locator("[data-section-header]")).not.toBeInViewport()
  await clearMotion(page)

  await moveTicket(project, "M1", "done")
  await expect(alphaFolded(page)).toBeAttached(LIVE)
  await settle(page)
  const log = await motion(page)
  expect(headerGlows(log, "Alpha milestone")).toEqual([])
  expect(kinds(log, "section").filter((text) => text.includes("Alpha milestone"))).toEqual([])
})

test("a milestone completing with focus inside lands at once and focus moves to its folded row", async ({ page, makeProject, moveTicket }) => {
  const project = await makeProject(NEARLY_DONE)
  await openMilestones(page, project)
  await rows(page).filter({ hasText: "First row" }).getByRole("button").first().focus()
  await clearMotion(page)

  await moveTicket(project, "M1", "done")
  await expect(alphaFolded(page)).toBeVisible(LIVE)
  await expect(alphaFolded(page)).toBeFocused()
  await settle(page)
  const log = await motion(page)
  expect(headerGlows(log, "Alpha milestone")).toEqual([])
  expect(kinds(log, "section").filter((text) => text.includes("Alpha milestone"))).toEqual([])
})

test("seven or more changes in one refresh apply at once", async ({ page, makeProject, api }) => {
  const project = await makeProject(NEARLY_DONE)
  await openMilestones(page, project)
  await clearMotion(page)

  const created: SeedTicket[] = Array.from({ length: 7 }, (_, index) => ({
    ref: `M2-${index + 2}`,
    title: `Batch row ${index + 1}`,
    milestone: "M2",
    parent: "M2",
    status: "todo" as const,
  }))
  await send(api.post("/api/v1/tickets/import", { data: { project: project.key, tickets: created } }))
  await expect(page.getByRole("region", { name: "Beta milestone", exact: true }).getByRole("listitem")).toHaveCount(8, LIVE)
  await settle(page)
  const log = await motion(page)
  expect(kinds(log, "section")).toEqual([])
  expect(kinds(log, "flip")).toEqual([])
  expect(kinds(log, "enter")).toEqual([])
})

test("a status change from the detail sheet with the keyboard does not glide", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await openMilestones(page, project)
  await rows(page).filter({ hasText: "Third row" }).getByRole("button").first().click()
  const status = page.getByRole("dialog").getByRole("button", { name: /^Status/ })
  await status.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menuitemradio", { name: "In progress", exact: true })).toBeVisible()
  await clearMotion(page)
  await page.getByRole("menuitemradio", { name: "In progress", exact: true }).focus()
  await page.keyboard.press("Enter")
  // The open sheet hides the page from the accessibility tree, so read the DOM.
  await expect(page.locator('[data-section-key] [data-flip-key]').first()).toContainText("Third row")
  await settle(page)
  const log = await motion(page)
  expect(kinds(log, "flip")).toEqual([])
  expect(kinds(log, "section")).toEqual([])
})

test("with reduced motion a milestone reaching done lands at once", async ({ page, makeProject, moveTicket }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const project = await makeProject(NEARLY_DONE)
  await openMilestones(page, project)
  await clearMotion(page)

  await moveTicket(project, "M1", "done")
  await expect(alphaFolded(page)).toBeVisible(LIVE)
  await settle(page)
  expect(await motion(page)).toEqual([])
})

test("with reduced motion every change applies instantly, with no glow", async ({ page, makeProject, moveTicket, api }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const project = await makeProject(SEED)
  await openMilestones(page, project)
  await clearMotion(page)

  await moveTicket(project, "M1-1", "done")
  await send(api.delete(ticketPath(project, "M1-2")))
  await expect(rows(page)).toHaveText([/Third row/, /First row/], LIVE)
  await settle(page)
  expect(await motion(page)).toEqual([])
})
