import { expect, test, type SeedTicket } from "./fixtures"
import type { Locator, Page } from "@playwright/test"

/* The Milestones view: projects UI spec checks 8 to 12. */

/*
 * Milestones seeded out of ref order (M2 first); one done milestone; one
 * loose ticket. Alpha's children cover every status, and two todo tickets
 * whose refs sort naturally (M1-2 before M1-10) against their seed order.
 */
const SEED: SeedTicket[] = [
  { ref: "M2", kind: "milestone", title: "Beta milestone", milestone: "M2", status: "todo" },
  { ref: "M1", kind: "milestone", title: "Alpha milestone", milestone: "M1", status: "in_progress" },
  { ref: "M3", kind: "milestone", title: "Gamma milestone", milestone: "M3", status: "done" },
  { ref: "M1-10", title: "Alpha todo later", milestone: "M1", parent: "M1", status: "todo" },
  { ref: "M1-1", title: "Alpha done", milestone: "M1", parent: "M1", status: "done" },
  { ref: "M1-3", title: "Alpha backlog", milestone: "M1", parent: "M1", status: "backlog" },
  { ref: "M1-2", title: "Alpha todo", milestone: "M1", parent: "M1", status: "todo" },
  { ref: "M1-4", title: "Alpha review", milestone: "M1", parent: "M1", status: "in_review" },
  { ref: "M1-5", title: "Alpha working", milestone: "M1", parent: "M1", status: "in_progress" },
  { ref: "M2-1", title: "Beta task", milestone: "M2", parent: "M2", status: "todo" },
  { ref: "M3-1", title: "Gamma task", milestone: "M3", parent: "M3", status: "done" },
  { ref: "X-1", title: "Loose task", status: "todo" },
]

function viewPanel(page: Page) {
  return page.getByRole("tabpanel")
}

function section(page: Page, name: string): Locator {
  return viewPanel(page).getByRole("region", { name, exact: true })
}

test("check 8: the project opens on the Milestones view", { tag: "@smoke" }, async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}`)
  await expect(page.getByRole("tab", { name: "Milestones" })).toHaveAttribute("aria-selected", "true")
  await expect(section(page, "Alpha milestone")).toBeVisible()
})

test("check 8: open milestones in ref order, then No milestone, then done ones folded", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}`)
  const panel = viewPanel(page)

  await expect(panel.getByRole("heading", { level: 2 })).toHaveText(["Alpha milestone", "Beta milestone", "No milestone"])
  await expect(panel.getByRole("button", { name: "Fold M1 Alpha milestone" })).toHaveAttribute("aria-expanded", "true")
  await expect(panel.getByRole("button", { name: "Fold M2 Beta milestone" })).toHaveAttribute("aria-expanded", "true")
  await expect(section(page, "No milestone").getByRole("listitem")).toHaveText([/Loose task/])

  // The done milestone sits folded at the bottom, its tickets hidden.
  const unfold = panel.getByRole("button", { name: "Unfold M3 Gamma milestone" })
  await expect(unfold).toHaveAttribute("aria-expanded", "false")
  await expect(panel.getByText("Gamma milestone", { exact: true })).toBeVisible()
  await expect(panel.getByText("Gamma task", { exact: true })).toBeHidden()
  const noMilestoneBox = await section(page, "No milestone").boundingBox()
  const unfoldBox = await unfold.boundingBox()
  expect(unfoldBox!.y, "the done milestone comes after No milestone").toBeGreaterThan(
    noMilestoneBox!.y + noMilestoneBox!.height - 1
  )

  await unfold.click()
  await expect(section(page, "Gamma milestone").getByText("Gamma task", { exact: true })).toBeVisible()
})

test("check 8: tickets in a milestone are ordered by status, then ref", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}`)
  await expect(section(page, "Alpha milestone").getByRole("listitem")).toHaveText([
    /Alpha working/,
    /Alpha review/,
    /Alpha todo(?! later)/,
    /Alpha todo later/,
    /Alpha backlog/,
    /Alpha done/,
  ])
})

test("check 9: clicking a ticket row opens its detail sheet", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}`)
  const row = section(page, "Alpha milestone").getByRole("button").filter({ hasText: "Alpha working" })
  const key = await row.getAttribute("data-ticket-id")
  expect(key).toBeTruthy()

  await row.click()
  await expect(page.getByRole("dialog", { name: `Ticket ${key}` })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`[?&]ticket=${key}`))
})

test("check 10: a status filter hides milestones without matches and keeps true totals", async ({ page, makeProject }) => {
  const project = await makeProject(SEED)
  await page.goto(`/projects/${project.key}?status=in_progress`)
  const panel = viewPanel(page)

  await expect(panel.getByRole("heading", { level: 2 })).toHaveText(["Alpha milestone"])
  await expect(panel.getByText("Gamma milestone", { exact: true })).toBeHidden()
  const alpha = section(page, "Alpha milestone")
  await expect(alpha.getByRole("listitem")).toHaveText([/Alpha working/])
  // Alpha has 6 tickets, 1 done; the bar counts them all.
  await expect(alpha.getByRole("img", { name: "1 of 6 tickets done" })).toBeVisible()
  await expect(alpha.getByText("1 of 6 · 16% · 1 shown")).toBeVisible()
})

test("check 11: a project with no milestones explains them, and New milestone opens the dialog as a milestone", async ({ page, makeProject }) => {
  const project = await makeProject([{ ref: "X-1", title: "Loose task", status: "todo" }])
  await page.goto(`/projects/${project.key}`)
  const panel = viewPanel(page)
  await expect(panel.getByText("Group work into milestones")).toBeVisible()

  await panel.getByRole("button", { name: "New milestone" }).click()
  const dialog = page.getByRole("dialog", { name: `New ticket · ${project.key}` })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Kind: Milestone" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
})

test("check 11: an empty project offers New milestone, which opens the dialog as a milestone", async ({ page, makeProject }) => {
  const project = await makeProject()
  await page.goto(`/projects/${project.key}`)
  await expect(page.getByText("No tickets yet")).toBeVisible()

  await viewPanel(page).getByRole("button", { name: "New milestone" }).click()
  const dialog = page.getByRole("dialog", { name: `New ticket · ${project.key}` })
  await expect(dialog.getByRole("button", { name: "Kind: Milestone" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
})

test("check 12: on a phone, milestone headers stay pinned while their tickets scroll", async ({ page, makeProject }, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "Check 12 is a phone (390 wide) check.")
  const children: SeedTicket[] = Array.from({ length: 24 }, (_, index) => ({
    ref: `M1-${index + 1}`,
    title: `Long task ${index + 1}`,
    milestone: "M1",
    parent: "M1",
    status: "todo",
  }))
  const project = await makeProject([
    { ref: "M1", kind: "milestone", title: "Alpha milestone", milestone: "M1", status: "in_progress" },
    ...children,
  ])
  await page.goto(`/projects/${project.key}`)
  const header = section(page, "Alpha milestone").locator("header")
  await expect(header).toBeVisible()

  // The phone view scrolls inside its card; scroll that box, not the page.
  const scrolled = await header.evaluate((element) => {
    let box = element.parentElement
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement
    if (!box) return null
    box.scrollTop = 400
    return { scrollTop: box.scrollTop, top: box.getBoundingClientRect().top }
  })
  expect(scrolled, "a scrolling container").not.toBeNull()
  expect(scrolled!.scrollTop, "the tickets scrolled").toBeGreaterThan(300)

  await expect(page.getByText("Long task 1", { exact: true })).not.toBeInViewport()
  const headerBox = await header.boundingBox()
  expect(headerBox).not.toBeNull()
  expect(Math.abs(headerBox!.y - scrolled!.top), "header pinned at the top of the scroll area").toBeLessThanOrEqual(1)
  await expect(header).toBeInViewport()
})
