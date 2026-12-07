import { expect, test, type SeedTicket } from "./fixtures"
import type { Page } from "@playwright/test"

/* The Board milestone switcher: milestone focus spec checks 1 to 7. */

/*
 * M1 is half done, M2 has nothing done, M3 is done. Everything open sits in
 * Todo so the phone board shows it in one lane.
 */
const SEED: SeedTicket[] = [
  { ref: "M2", kind: "milestone", title: "Beta milestone", milestone: "M2", status: "todo" },
  { ref: "M1", kind: "milestone", title: "Alpha milestone", milestone: "M1", status: "todo" },
  { ref: "M3", kind: "milestone", title: "Gamma milestone", milestone: "M3", status: "done" },
  { ref: "M1-1", title: "Alpha task", milestone: "M1", parent: "M1", status: "todo" },
  { ref: "M1-2", title: "Alpha finished", milestone: "M1", parent: "M1", status: "done" },
  { ref: "M2-1", title: "Beta task", milestone: "M2", parent: "M2", status: "todo" },
  { ref: "M3-1", title: "Gamma task", milestone: "M3", parent: "M3", status: "done" },
  { ref: "X-1", title: "Loose task", status: "todo" },
]
const TODO = ["Alpha milestone", "Beta milestone", "Alpha task", "Beta task", "Loose task"]

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768

const switcher = (page: Page) => page.locator("[data-milestone-switcher]")

/** Opens the Board; the phone shows its Todo lane, where every open ticket is. */
async function openBoard(page: Page, path: string) {
  await page.goto(path)
  await expect(page.getByRole("tab", { name: "Board", exact: true })).toHaveAttribute("aria-selected", "true")
  if (isPhone(page)) {
    await page.getByRole("tablist", { name: "Status" }).getByRole("tab", { name: /^Todo/ }).click()
  }
}

async function expectTodoShown(page: Page, shown: readonly string[]) {
  const panel = page.getByRole("tabpanel", { name: "Board" })
  for (const title of TODO) {
    const item = panel.getByText(title, { exact: true })
    if (shown.includes(title)) await expect(item, `${title} shown`).toBeVisible()
    else await expect(item, `${title} hidden`).toHaveCount(0)
  }
}

async function chooseMilestone(page: Page, text: string | RegExp) {
  await switcher(page).click()
  await page.getByRole("menuitemradio").filter({ hasText: text }).click()
  await expect(page.getByRole("menu")).toHaveCount(0)
}

test("checks 1 and 3: the switcher reads All milestones and lists milestones in order with percent", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board`)
  await expect(switcher(page)).toHaveAccessibleName("Milestone: All milestones")
  await expectTodoShown(page, TODO)

  await switcher(page).click()
  const options = page.getByRole("menuitemradio")
  await expect(options).toHaveText(["All milestones", /M1\s*Alpha milestone\s*50%/, /M2\s*Beta milestone\s*0%/, /M3\s*Gamma milestone\s*100%/, "No milestone"])
  await expect(options.nth(0)).toHaveAttribute("aria-checked", "true")
  // The done milestone carries the check mark; open ones do not.
  await expect(options.nth(3).locator("[data-milestone-done]")).toBeVisible()
  await expect(options.nth(1).locator("[data-milestone-done]")).toHaveCount(0)
  await expect(page.getByRole("menu").getByRole("separator")).toHaveCount(2)
})

test("check 2: choosing a milestone focuses the board on it, survives reload, and Back returns to All", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board`)
  await chooseMilestone(page, "Alpha milestone")

  await expect(page).toHaveURL(/[?&]milestone=M1(&|$)/)
  await expect(switcher(page)).toHaveAccessibleName("Milestone: M1 Alpha milestone")
  await expectTodoShown(page, ["Alpha milestone", "Alpha task"])

  await page.reload()
  if (isPhone(page)) await page.getByRole("tablist", { name: "Status" }).getByRole("tab", { name: /^Todo/ }).click()
  await expect(switcher(page)).toHaveAccessibleName("Milestone: M1 Alpha milestone")
  await expectTodoShown(page, ["Alpha milestone", "Alpha task"])

  await page.goBack()
  await expect(page).not.toHaveURL(/milestone=/)
  await expect(switcher(page)).toHaveAccessibleName("Milestone: All milestones")
  await expectTodoShown(page, TODO)
})

test("check 4: No milestone shows only unlabelled tickets that are not milestones", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board`)
  await chooseMilestone(page, "No milestone")
  await expect(page).toHaveURL(/[?&]milestone=none(&|$)/)
  await expect(switcher(page)).toHaveAccessibleName("Milestone: No milestone")
  await expectTodoShown(page, ["Loose task"])
})

test("check 5: on the Board the milestone is not a filter; List keeps the facet and its chip", async ({ page, makeProject }) => {
  test.skip(isPhone(page), "desktop chips and Filters menu")
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board&priority=medium`)
  const filters = page.getByRole("button", { name: /^Filters/ })
  await expect(filters).toHaveAccessibleName("Filters, 1 active")

  await chooseMilestone(page, "Alpha milestone")
  await expect(filters).toHaveAccessibleName("Filters, 1 active")
  await expect(page.getByRole("button", { name: "Remove milestone filter" })).toHaveCount(0)

  await filters.click()
  // The Kind section's "Milestone" kind stays; the milestone submenu goes.
  await expect(page.getByRole("menuitemcheckbox", { name: "Milestone", exact: true })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: /^Milestone/ })).toHaveCount(0)
  await page.getByRole("menuitem", { name: "Clear filters" }).click()
  await page.keyboard.press("Escape")
  await expect(page).not.toHaveURL(/priority=/)
  await expect(page).toHaveURL(/[?&]milestone=M1(&|$)/)
  await expect(switcher(page)).toHaveAccessibleName("Milestone: M1 Alpha milestone")

  // List: no switcher; the facet shows the Board's choice, with its chip.
  await page.getByRole("tablist", { name: "View" }).getByRole("tab", { name: "List", exact: true }).click()
  await expect(switcher(page)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Remove milestone filter" })).toBeVisible()
  await expect(filters).toHaveAccessibleName("Filters, 1 active")
  await filters.click()
  await page.getByRole("menuitem", { name: /^Milestone/ }).click()
  const options = page.getByRole("group").filter({ hasText: "All milestones" }).getByRole("menuitemradio")
  await expect(options).toHaveText(["All milestones", /M1\s*Alpha milestone\s*50%/, /M2\s*Beta milestone\s*0%/, /M3\s*Gamma milestone\s*100%/, "No milestone"])
  await expect(options.nth(1)).toHaveAttribute("aria-checked", "true")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")

  // Clear filters off the Board clears the milestone too.
  await page.getByRole("button", { name: "Clear", exact: true }).click()
  await expect(page).not.toHaveURL(/milestone=/)
})

test("check 5: the switcher is absent on Milestones, List and Table", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board`)
  await expect(switcher(page)).toBeVisible()
  for (const view of ["Milestones", "List", "Table"]) {
    await page.getByRole("tablist", { name: "View" }).getByRole("tab", { name: view, exact: true }).click()
    await expect(page.getByRole("tab", { name: view, exact: true })).toHaveAttribute("aria-selected", "true")
    await expect(switcher(page)).toHaveCount(0)
  }
})

test("check 6: on the phone the switcher is a full-width row and stays out of the Filtered line", async ({ page, makeProject }) => {
  test.skip(!isPhone(page), "phone layout")
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board&priority=medium`)
  const box = await switcher(page).boundingBox()
  expect(box!.height).toBe(44)
  expect(box!.width).toBeGreaterThan(350)

  await chooseMilestone(page, "Alpha milestone")
  await expect(page.getByText("Filtered: Medium", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Filters, 1 active" })).toBeVisible()
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(scrolls, "no horizontal scroll").toBe(false)
})

test("check 7: an unknown milestone in the link reads All milestones and shows every ticket", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board&milestone=NOPE`)
  await expect(switcher(page)).toHaveAccessibleName("Milestone: All milestones")
  await expectTodoShown(page, TODO)
})

test("keyboard: opening focuses the checked milestone and Escape returns to the trigger", async ({ page, makeProject }) => {
  test.skip(isPhone(page), "keyboard")
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board&milestone=M2`)
  await switcher(page).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menuitemradio").filter({ hasText: "Beta milestone" })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(switcher(page)).toBeFocused()
})

test("a switch swaps the whole board like a view change, with no card glides", async ({ page, makeProject }) => {
  test.skip(isPhone(page), "desktop lane glide")
  const project = await makeProject(SEED)
  await openBoard(page, `/projects/${project.key}?view=board`)
  await expectTodoShown(page, TODO)
  await page.evaluate(() => {
    const log: string[] = []
    ;(window as unknown as { __animated: string[] }).__animated = log
    const animate = Element.prototype.animate
    Element.prototype.animate = function (this: Element, ...args: Parameters<Element["animate"]>) {
      if (this.id === "tickets-view-panel") log.push("panel")
      else if (this.closest("[data-ticket-id], [data-glide-key], [data-glide-clone]")) log.push("card")
      return animate.apply(this, args)
    }
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement && node.hasAttribute("data-glide-clone")) log.push("glide")
        }
      }
    }).observe(document.body, { childList: true })
  })

  await chooseMilestone(page, "Alpha milestone")
  await expectTodoShown(page, ["Alpha milestone", "Alpha task"])
  const animated = await page.evaluate(() => (window as unknown as { __animated: string[] }).__animated)
  expect(animated).toEqual(["panel"])
})

test("a project with no milestones shows no switcher",async ({ page, makeProject }) => {
  const project = await makeProject([{ ref: "X-1", title: "Loose task", status: "todo" }])
  await openBoard(page, `/projects/${project.key}?view=board`)
  await expectTodoShown(page, ["Loose task"])
  await expect(switcher(page)).toHaveCount(0)
})

test("a milestone closed before its children are done shows their real percent with the done mark", async ({ page, makeProject }) => {
  const project = await makeProject([
    { ref: "M1", kind: "milestone", title: "Closed early", milestone: "M1", status: "done" },
    { ref: "M1-1", title: "Finished part", milestone: "M1", parent: "M1", status: "done" },
    { ref: "M1-2", title: "Dropped part", milestone: "M1", parent: "M1", status: "backlog" },
  ])
  await page.goto(`/projects/${project.key}?view=board`)
  await switcher(page).click()
  const option = page.getByRole("menuitemradio").filter({ hasText: "Closed early" })
  await expect(option).toContainText("50%")
  await expect(option).not.toContainText("100%")
  await expect(option.locator("[data-milestone-done]")).toBeVisible()
})
