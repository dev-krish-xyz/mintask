import { expect, test, type SeedTicket } from "./fixtures"
import type { Locator, Page } from "@playwright/test"

/* Milestone percent display: build spec checks 9 and 10 (design spec section 3). */

const children = (milestone: string, done: number, total: number): SeedTicket[] =>
  Array.from({ length: total }, (_, index) => ({
    ref: `${milestone}-${index + 1}`,
    title: `${milestone} task ${index + 1}`,
    milestone,
    parent: milestone,
    status: index < done ? "done" : "todo",
  }))

/* Alpha: 4 of 7 done. Gamma: done, 3 of 3. One loose ticket of 1 (none done). */
const SEED: SeedTicket[] = [
  { ref: "M1", kind: "milestone", title: "Alpha milestone", milestone: "M1", status: "in_progress", due_date: "2030-03-14" },
  { ref: "M3", kind: "milestone", title: "Gamma milestone", milestone: "M3", status: "done" },
  ...children("M1", 4, 7),
  ...children("M3", 3, 3),
  { ref: "X-1", title: "Loose task", status: "todo" },
]

function panel(page: Page) {
  return page.getByRole("tabpanel")
}

function section(page: Page, name: string): Locator {
  return panel(page).getByRole("region", { name, exact: true })
}

/** True when the element's text sits on one line and nothing is cut off. */
async function onOneLine(locator: Locator) {
  return locator.evaluate((element) => {
    const lineHeight = parseFloat(getComputedStyle(element).lineHeight) || 20
    return element.scrollWidth <= element.clientWidth && element.getBoundingClientRect().height < lineHeight * 1.5
  })
}

/** The rendered fill colour of a children bar. */
async function barColor(bar: Locator) {
  return bar.locator("span").evaluate((fill) => getComputedStyle(fill).backgroundColor)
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

test("check 9: a milestone header shows done, total and percent", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}`)
  await expect(section(page, "Alpha milestone").locator("header").getByText("4 of 7 · 57%", { exact: true })).toBeVisible()
})

test("check 9: No milestone keeps counts without a percent", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}`)
  const header = section(page, "No milestone").locator("header")
  await expect(header.getByText("0 of 1", { exact: true })).toBeVisible()
  await expect(header).not.toContainText("%")
})

test("check 9: a folded done milestone reads 100%", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}`)
  const unfold = panel(page).getByRole("button", { name: "Unfold M3 Gamma milestone" })
  await expect(unfold.locator("..").getByText("3 of 3 · 100%", { exact: true })).toBeVisible()
})

test("check 9: with a filter at 1280 the counts read '· N shown' on one line", async ({ page, makeProject }, testInfo) => {
  test.skip(testInfo.project.name === "phone", "A desktop width check.")
  await page.setViewportSize({ width: 1280, height: 900 })
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}?status=todo`)
  const counts = section(page, "Alpha milestone").locator("header").getByText("4 of 7 · 57% · 3 shown", { exact: true })
  await expect(counts).toBeVisible()
  expect(await onOneLine(counts), "counts fit on one line, untruncated").toBe(true)
})

test("check 9: on a phone the header counts and due date share one line, no sideways scroll", async ({ page, makeProject }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "A phone (390 wide) check.")
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}?status=todo`)
  const header = section(page, "Alpha milestone").locator("header")
  const counts = header.getByText("4 of 7 · 57% · 3 shown", { exact: true })
  await expect(counts).toBeVisible()
  expect(await onOneLine(counts), "counts fit on one line, untruncated").toBe(true)

  const countsBox = (await counts.boundingBox())!
  const dueBox = (await header.getByText(/Mar\s*14|14\s*Mar/).boundingBox())!
  expect(Math.abs(countsBox.y + countsBox.height / 2 - (dueBox.y + dueBox.height / 2)), "same line").toBeLessThan(4)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow, "no horizontal scroll").toBeLessThanOrEqual(0)
})

test("check 10: the detail sheet shows children done, total and percent; the bar is green at 100%", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}`)

  await section(page, "Alpha milestone").getByRole("button", { name: "Alpha milestone", exact: true }).click()
  let sheet = page.getByRole("dialog")
  const progress = sheet.getByRole("progressbar", { name: "4 of 7 children done" })
  await expect(sheet.getByText("4 of 7 · 57%", { exact: true })).toBeVisible()
  expect(await barColor(progress)).not.toBe(await completeGreen(page))
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()

  await panel(page).getByRole("button", { name: "Gamma milestone", exact: true }).click()
  sheet = page.getByRole("dialog")
  await expect(sheet.getByText("3 of 3 · 100%", { exact: true })).toBeVisible()
  const full = sheet.getByRole("progressbar", { name: "3 of 3 children done" })
  expect(await barColor(full)).toBe(await completeGreen(page))
})
