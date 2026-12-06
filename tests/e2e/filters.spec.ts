import { expect, test, type SeedTicket } from "./fixtures"
import type { Page } from "@playwright/test"

/* The Blocked and Ready filters: projects UI spec check 13. */

/*
 * "Waiting task" is blocked by "Blocker task". Ready means todo and not
 * blocked, so the Blocker and Free tasks are ready; the Working task is
 * neither. All but one sit in Todo so the phone board shows them in one lane.
 */
const SEED: SeedTicket[] = [
  { ref: "X-1", title: "Blocker task", status: "todo" },
  { ref: "X-2", title: "Waiting task", status: "todo", blocked_by: ["X-1"] },
  { ref: "X-3", title: "Free task", status: "todo" },
  { ref: "X-4", title: "Working task", status: "in_progress" },
]
const ALL = SEED.map((ticket) => ticket.title)

const CASES = [
  { filter: "Blocked", param: "blocked", shown: ["Waiting task"] },
  { filter: "Ready", param: "ready", shown: ["Blocker task", "Free task"] },
] as const

const VIEWS = ["Milestones", "Board", "List", "Table"] as const

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768

async function openView(page: Page, view: (typeof VIEWS)[number]) {
  await page.getByRole("tablist", { name: "View" }).getByRole("tab", { name: view, exact: true }).click()
  await expect(page.getByRole("tab", { name: view, exact: true })).toHaveAttribute("aria-selected", "true")
  // The phone board shows one lane at a time; every filtered ticket is in Todo.
  if (view === "Board" && isPhone(page)) {
    await page.getByRole("tablist", { name: "Status" }).getByRole("tab", { name: /^Todo/ }).click()
  }
}

async function expectShown(page: Page, shown: readonly string[]) {
  const panel = page.getByRole("tabpanel", { name: /^(Milestones|Board|List|Table)$/ })
  for (const title of ALL) {
    const item = panel.getByText(title, { exact: true })
    if (shown.includes(title)) await expect(item, `${title} shown`).toBeVisible()
    else await expect(item, `${title} hidden`).toHaveCount(0)
  }
}

/** Desktop shows a chip per filter; the phone shows a "Filtered:" line instead. */
async function expectChip(page: Page, label: string) {
  if (isPhone(page)) {
    await expect(page.getByText(`Filtered: ${label}`, { exact: true })).toBeVisible()
  } else {
    await expect(page.getByRole("button", { name: "Remove blockers filter" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Remove blockers filter" }).locator("..")).toContainText(`Blockers${label}`)
  }
}

async function chooseFilter(page: Page, label: string) {
  await page.getByRole("button", { name: /^Filters/ }).click()
  await page.getByRole("menuitemradio", { name: label, exact: true }).click()
  await page.keyboard.press("Escape")
}

for (const { filter, param, shown } of CASES) {
  test(`check 13: the ${filter} filter works in every view, shows a chip and survives reload`, async ({ page, makeProject }) => {
    const project = await makeProject(SEED)
    await page.goto(`/projects/${project.key}`)
    await chooseFilter(page, filter)
    await expect(page).toHaveURL(new RegExp(`[?&]blockers=${param}`))
    await expectChip(page, filter)

    for (const view of VIEWS) {
      await openView(page, view)
      await expectShown(page, shown)
      await expectChip(page, filter)
    }

    await page.reload()
    await expectChip(page, filter)
    for (const view of VIEWS) {
      await openView(page, view)
      await expectShown(page, shown)
    }
  })
}

for (const view of ["List", "Table"] as const) {
  test(`check 13: Clear filters in the ${view} view brings every ticket back`, async ({ page, makeProject }) => {
    const project = await makeProject(SEED)
    await page.goto(`/projects/${project.key}?blockers=blocked`)
    await openView(page, view)
    await expectShown(page, ["Waiting task"])

    await page.getByRole("button", { name: /^Filters/ }).click()
    await page.getByRole("menuitem", { name: "Clear filters" }).click()
    await page.keyboard.press("Escape")
    await expect(page).not.toHaveURL(/blockers=/)
    await expect(page.getByRole("button", { name: "Remove blockers filter" })).toHaveCount(0)
    await expect(page.getByText(/^Filtered:/)).toHaveCount(0)
    await expectShown(page, ALL)
  })
}
