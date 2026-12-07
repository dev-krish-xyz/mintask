import { expect, test, type SeedTicket } from "./fixtures"
import type { Locator, Page } from "@playwright/test"

/*
 * The Projects page milestone accordion: M7 acceptance checks 18 to 20 and
 * design spec 4 (toggle, rows, layering over the card link, keyboard).
 */

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768

/** M1 done (2 of 2), M2 current (1 of 3), M3 with no children yet. */
const THREE: SeedTicket[] = [
  { ref: "M2", kind: "milestone", title: "Second milestone", milestone: "M2", status: "in_progress", sort_order: 0 },
  { ref: "M1", kind: "milestone", title: "Shipped milestone", milestone: "M1", status: "done", sort_order: 1 },
  { ref: "M3", kind: "milestone", title: "Third milestone", milestone: "M3", status: "todo", sort_order: 2 },
  { ref: "M1-1", title: "Shipped one", milestone: "M1", parent: "M1", status: "done", sort_order: 3 },
  { ref: "M1-2", title: "Shipped two", milestone: "M1", parent: "M1", status: "done", sort_order: 4 },
  { ref: "M2-1", title: "Second done", milestone: "M2", parent: "M2", status: "done", sort_order: 5 },
  { ref: "M2-2", title: "Second working", milestone: "M2", parent: "M2", status: "in_progress", sort_order: 6 },
  { ref: "M2-3", title: "Second todo", milestone: "M2", parent: "M2", status: "todo", sort_order: 7 },
]

function card(page: Page, name: string) {
  return page.getByRole("article").filter({ has: page.getByRole("link", { name, exact: true }) })
}

function rows(item: Locator) {
  return item.getByRole("list", { name: "Milestones" }).getByRole("link")
}

/** Height of the list the toggle controls: 0 when folded. */
async function panelHeight(item: Locator, toggle: Locator) {
  const id = await toggle.getAttribute("aria-controls")
  const box = await item.locator(`[id="${id}"]`).boundingBox()
  return box?.height ?? 0
}

async function boxShadow(locator: Locator) {
  return locator.evaluate((element) => getComputedStyle(element).boxShadow)
}

/** Clicks the card at an element's centre, as a person would: whatever sits on top gets it. */
async function clickAt(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  if (!box) throw new Error("target has no box")
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

test("check 18: the accordion is folded under the showcase and lists every milestone in order", { tag: "@smoke" }, async ({ page, makeProject }) => {
  const project = await makeProject(THREE)
  await page.goto("/projects")
  const item = card(page, project.name)

  // The showcase is unchanged: the current milestone with its count.
  await expect(item.getByText("Current milestone")).toBeVisible()
  await expect(item.getByTitle("Second milestone", { exact: true }).first()).toBeVisible()
  await expect(item.getByText("1 of 3", { exact: true })).toBeVisible()

  const toggle = item.getByRole("button", { name: "All milestones (3)" })
  await expect(toggle).toBeVisible()
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  await expect.poll(() => panelHeight(item, toggle)).toBe(0)

  await toggle.click()
  await expect(toggle).toHaveAttribute("aria-expanded", "true")
  await expect(page).toHaveURL(/\/projects$/)

  const list = rows(item)
  await expect(list).toHaveCount(3)
  await expect(list.nth(0)).toContainText("M1")
  await expect(list.nth(0)).toContainText("Shipped milestone")
  await expect(list.nth(0)).toContainText("100%")
  await expect(list.nth(0).getByRole("img", { name: "2 of 2 tickets done" })).toBeVisible()
  await expect(list.nth(1)).toContainText("M2")
  await expect(list.nth(1)).toContainText("Second milestone")
  await expect(list.nth(1)).toContainText("33%")
  await expect(list.nth(1).getByRole("img", { name: "1 of 3 tickets done" })).toBeVisible()
  await expect(list.nth(2)).toContainText("M3")
  await expect(list.nth(2)).toContainText("Third milestone")
  await expect(list.nth(2)).not.toContainText("%")
  await expect(list.nth(1)).toHaveAttribute("title", "Second milestone")

  // The done milestone's title is muted against an open one's.
  const doneTitle = list.nth(0).getByText("Shipped milestone", { exact: true })
  const openTitle = list.nth(1).getByText("Second milestone", { exact: true })
  const colour = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).color)
  expect(await colour(doneTitle)).not.toBe(await colour(openTitle))

  if (isPhone(page)) {
    for (const target of [toggle, list.nth(0), list.nth(1), list.nth(2)]) {
      expect((await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
  }

  await toggle.click()
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  await expect.poll(() => panelHeight(item, toggle)).toBe(0)
})

test("check 18: opening one card leaves the other cards in its row the same height", async ({ page, makeProject }) => {
  test.skip(isPhone(page), "phone cards sit in one column")
  // A second fresh project sits next to it (most recent activity first), so
  // the row has a neighbour to measure whatever else the account holds.
  const neighbour = await makeProject([{ ref: "N-1", title: "Neighbour task", status: "todo" }])
  const project = await makeProject(THREE)
  await page.goto("/projects")
  const item = card(page, project.name)
  await expect(item).toBeVisible()
  await expect(card(page, neighbour.name)).toBeVisible()
  const toggle = item.getByRole("button", { name: "All milestones (3)" })

  // The rule itself, so the check never depends on who shares the row.
  const alignItems = await item.evaluate((element) => getComputedStyle(element.closest("[role=list]")!).alignItems)
  // `items-start` (Tailwind v4 may emit a flow-relative keyword); never the stretching default.
  expect(alignItems).toMatch(/start$/)

  /** Height of every other card on this card's row, by its name. */
  const neighbours = () =>
    page.getByRole("article").evaluateAll((cards, name) => {
      const own = cards.find((card) => card.querySelector("a[data-card-link]")?.textContent === name)!
      const top = own.getBoundingClientRect().top
      const heights: Record<string, number> = {}
      for (const card of cards) {
        const box = card.getBoundingClientRect()
        if (card !== own && Math.abs(box.top - top) < 1) {
          heights[card.querySelector("a[data-card-link]")?.textContent ?? ""] = box.height
        }
      }
      return heights
    }, project.name)
  const before = await neighbours()
  const ownBefore = (await item.boundingBox())!.height

  await toggle.click()
  await expect.poll(async () => (await item.boundingBox())!.height).toBeGreaterThan(ownBefore)

  const after = await neighbours()
  // Every other card on the row keeps its height; cards another test moved are skipped.
  const measured = Object.keys(after).filter((name) => name in before)
  expect(measured.length, "at least one neighbour measured").toBeGreaterThan(0)
  for (const name of measured) expect(after[name], name).toBe(before[name])
})

test("check 19: a milestone row opens the board on that milestone", async ({ page, makeProject }) => {
  const project = await makeProject(THREE)
  await page.goto("/projects")
  const item = card(page, project.name)
  await item.getByRole("button", { name: "All milestones (3)" }).click()
  await rows(item).filter({ hasText: "Second milestone" }).click()

  await expect(page).toHaveURL(new RegExp(`/projects/${project.key}\\?view=board&milestone=M2$`))
  await expect(page.getByRole("heading", { level: 1, name: project.name })).toBeVisible()
  await expect(page.locator("[data-milestone-switcher]")).toHaveAccessibleName(
    "Milestone: M2 Second milestone"
  )
  if (!isPhone(page)) {
    await expect(page.getByText("Second working")).toBeVisible()
    await expect(page.getByText("Shipped one")).toHaveCount(0)
  }
})

test("check 20: a project without milestones shows no toggle and the card opens the project", async ({ page, makeProject }) => {
  const project = await makeProject([{ ref: "X-1", title: "Loose task", status: "todo" }])
  await page.goto("/projects")
  const item = card(page, project.name)
  await expect(item.getByText("No milestones yet")).toBeVisible()
  await expect(item.getByRole("button", { name: /^All milestones/ })).toHaveCount(0)

  await clickAt(page, item.getByText("No milestones yet"))
  await expect(page).toHaveURL(new RegExp(`/projects/${project.key}$`))
})

test("check 20: with the accordion open, the card outside it still opens the project", async ({ page, makeProject }) => {
  const project = await makeProject(THREE)
  await page.goto("/projects")
  const item = card(page, project.name)
  await item.getByRole("button", { name: "All milestones (3)" }).click()
  await expect(rows(item)).toHaveCount(3)

  await clickAt(page, item.getByText("Current milestone"))
  await expect(page).toHaveURL(new RegExp(`/projects/${project.key}$`))
})

test("keyboard: Enter and Space fold the list, rows take focus and ring only themselves", async ({ page, makeProject }) => {
  test.skip(isPhone(page), "keyboard use is a desktop check")
  const project = await makeProject(THREE)
  await page.goto("/projects")
  const item = card(page, project.name)
  const toggle = item.getByRole("button", { name: "All milestones (3)" })
  const nameLink = item.getByRole("link", { name: project.name, exact: true })

  // The card rings when its name link has keyboard focus. Shadows glide, so
  // every comparison polls until the transition settles.
  await expect(item).toBeVisible()
  const resting = await boxShadow(item)
  await nameLink.focus()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Shift+Tab")
  await expect(nameLink).toBeFocused()
  await expect.poll(() => boxShadow(item)).not.toBe(resting)

  // Name link, options button, then the toggle.
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(toggle).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(toggle).toHaveAttribute("aria-expanded", "true")
  await page.keyboard.press("Space")
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  // Folded rows are out of the tab order.
  await page.keyboard.press("Tab")
  await expect(rows(item).first()).not.toBeFocused()
  await page.keyboard.press("Shift+Tab")
  await expect(toggle).toBeFocused()
  await page.keyboard.press("Space")
  await expect(toggle).toHaveAttribute("aria-expanded", "true")

  const first = rows(item).first()
  await page.keyboard.press("Tab")
  await expect(first).toBeFocused()
  await expect.poll(() => boxShadow(first)).not.toBe("none")
  await expect.poll(() => boxShadow(item)).toBe(resting)
  await page.keyboard.press("Tab")
  await expect(rows(item).nth(1)).toBeFocused()
  await expect.poll(() => boxShadow(item)).toBe(resting)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(new RegExp(`/projects/${project.key}\\?view=board&milestone=M2$`))
})

test("a milestone closed before its children are done shows their real percent, never 100%", async ({ page, makeProject }) => {
  const project = await makeProject([
    { ref: "M1", kind: "milestone", title: "Closed early", milestone: "M1", status: "done" },
    { ref: "M1-1", title: "Finished part", milestone: "M1", parent: "M1", status: "done" },
    { ref: "M1-2", title: "Dropped part", milestone: "M1", parent: "M1", status: "backlog" },
  ])
  await page.goto("/projects")
  const item = card(page, project.name)
  await item.getByRole("button", { name: "All milestones (1)" }).click()
  const row = rows(item).first()
  await expect(row).toContainText("50%")
  await expect(row).not.toContainText("100%")
  await expect(row.getByLabel("Done", { exact: true })).toBeVisible()
})
