import { expect, test, type SeedTicket } from "./fixtures"
import type { Locator, Page } from "@playwright/test"

/* Editing blockers in the detail sheet: projects UI spec checks 14 and 15. */

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768

/** Opens the board; on a phone, the Todo lane where every seeded ticket sits. */
async function openBoard(page: Page, key: string) {
  await page.goto(`/projects/${key}?view=board`)
  if (isPhone(page)) {
    await page.getByRole("tablist", { name: "Status" }).getByRole("tab", { name: /^Todo/ }).click()
  }
}

function card(page: Page, title: string): Locator {
  return page.locator("[data-ticket-id]").filter({ has: page.getByText(title, { exact: true }) })
}

async function openSheet(page: Page, title: string) {
  const item = card(page, title)
  const key = await item.getAttribute("data-ticket-id")
  await item.getByText(title, { exact: true }).click()
  const sheet = page.getByRole("dialog", { name: `Ticket ${key}` })
  await expect(sheet).toBeVisible()
  return { sheet, key: key! }
}

async function closeSheet(page: Page, sheet: Locator) {
  await sheet.getByRole("button", { name: "Close", exact: true }).click()
  await expect(sheet).toBeHidden()
}

function blockedBy(sheet: Locator) {
  return sheet.getByRole("region", { name: "Blocked by" })
}

test("check 14: adding a blocker in the sheet marks the card blocked; removing it clears that", async ({ page, makeProject }) => {
  const project = await makeProject([
    { ref: "X-1", title: "Blocker task", status: "todo" },
    { ref: "X-2", title: "Waiting task", status: "todo" },
  ])
  await openBoard(page, project.key)
  const waiting = card(page, "Waiting task")
  await expect(waiting.getByText("Blocked", { exact: true })).toHaveCount(0)

  const { sheet } = await openSheet(page, "Waiting task")
  await expect(blockedBy(sheet).getByText("Nothing blocks this ticket.")).toBeVisible()
  await sheet.getByRole("button", { name: "Add blocker" }).click()
  await page.getByRole("combobox", { name: "Search tickets to add as blocker" }).fill("Blocker")
  await page.getByRole("option").filter({ hasText: "Blocker task" }).click()
  const blocker = blockedBy(sheet).getByRole("listitem").filter({ hasText: "Blocker task" })
  await expect(blocker).toBeVisible()
  await expect(blocker).not.toHaveAttribute("aria-busy", "true")
  await closeSheet(page, sheet)
  await expect(waiting.getByText("Blocked", { exact: true })).toBeVisible()

  // Saved, not only shown.
  await openBoard(page, project.key)
  await expect(waiting.getByText("Blocked", { exact: true })).toBeVisible()

  const reopened = await openSheet(page, "Waiting task")
  await blockedBy(reopened.sheet).getByRole("button", { name: /^Remove .+ as blocker$/ }).click()
  await expect(blockedBy(reopened.sheet).getByText("Nothing blocks this ticket.")).toBeVisible()
  await closeSheet(page, reopened.sheet)
  await expect(waiting.getByText("Blocked", { exact: true })).toHaveCount(0)

  await openBoard(page, project.key)
  await expect(waiting).toBeVisible()
  await expect(waiting.getByText("Blocked", { exact: true })).toHaveCount(0)
})

test("check 14: Escape closes the picker, then the sheet", async ({ page, makeProject }) => {
  const project = await makeProject([
    { ref: "X-1", title: "Blocker task", status: "todo" },
    { ref: "X-2", title: "Waiting task", status: "todo" },
    { ref: "X-3", title: "Other task", status: "todo" },
  ])
  await openBoard(page, project.key)
  const search = page.getByRole("combobox", { name: "Search tickets to add as blocker" })

  // Picker opened, then dismissed with Escape: the next Escape closes the sheet.
  let { sheet } = await openSheet(page, "Waiting task")
  await sheet.getByRole("button", { name: "Add blocker" }).click()
  await search.fill("Blocker")
  await page.keyboard.press("Escape")
  await expect(search).toBeHidden()
  await expect(sheet).toBeVisible()
  // Focus is back on "Add blocker", but its tooltip must not open and take the next Escape.
  await expect(sheet.getByRole("button", { name: "Add blocker" })).toBeFocused()
  await expect(page.getByRole("tooltip")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()

  // Picker dismissed, then focus moves on with Tab: no stray tooltip, and Escape closes the sheet.
  ;({ sheet } = await openSheet(page, "Waiting task"))
  await sheet.getByRole("button", { name: "Add blocker" }).click()
  await search.fill("Blocker")
  await page.keyboard.press("Escape")
  await expect(search).toBeHidden()
  // Focus returns to "Add blocker" a moment after the picker closes; Tab only after that.
  await expect(sheet.getByRole("button", { name: "Add blocker" })).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(sheet.getByRole("button", { name: "Add blocker" })).not.toBeFocused()
  await expect(page.getByRole("tooltip")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()

  // Picker used to add a blocker: Escape closes the picker, then the sheet.
  ;({ sheet } = await openSheet(page, "Waiting task"))
  await sheet.getByRole("button", { name: "Add blocker" }).click()
  await search.fill("Other")
  await page.getByRole("option").filter({ hasText: "Other task" }).click()
  const added = blockedBy(sheet).getByRole("listitem").filter({ hasText: "Other task" })
  await expect(added).not.toHaveAttribute("aria-busy", "true")
  await page.keyboard.press("Escape")
  await expect(search).toBeHidden()
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()
})

const LOOP_SEED: SeedTicket[] = [
  { ref: "X-1", title: "Blocker task", status: "todo" },
  { ref: "X-2", title: "Waiting task", status: "todo", blocked_by: ["X-1"] },
]

test("check 15: a blocker that would loop is refused with a message and nothing changes", async ({ page, makeProject }) => {
  const project = await makeProject(LOOP_SEED)
  await openBoard(page, project.key)
  const { sheet } = await openSheet(page, "Blocker task")
  await sheet.getByRole("button", { name: "Add blocker" }).click()

  const option = page.getByRole("option").filter({ hasText: "Waiting task" })
  await expect(option).toHaveAttribute("aria-disabled", "true")
  await expect(option).toContainText("Would loop")
  // aria-disabled only marks it; choosing it must show the refusal, so click past the check.
  await option.click({ force: true })

  await expect(blockedBy(sheet).getByRole("alert")).toHaveText(/^That would create a loop: .+ → .+ → .+\.$/)
  await page.keyboard.press("Escape")
  await expect(blockedBy(sheet).getByText("Nothing blocks this ticket.")).toBeVisible()
  await closeSheet(page, sheet)

  await openBoard(page, project.key)
  await expect(card(page, "Blocker task").getByText("Blocked", { exact: true })).toHaveCount(0)
  await expect(card(page, "Waiting task").getByText("Blocked", { exact: true })).toBeVisible()
})

test("check 15: a ticket cannot block itself: the picker leaves it out and the server refuses it", async ({ page, api, makeProject }) => {
  const project = await makeProject(LOOP_SEED)
  await openBoard(page, project.key)
  const { sheet, key } = await openSheet(page, "Blocker task")
  await sheet.getByRole("button", { name: "Add blocker" }).click()
  await expect(page.getByRole("option").filter({ hasText: "Waiting task" })).toBeVisible()
  await expect(page.getByRole("option").filter({ hasText: "Blocker task" })).toHaveCount(0)

  const res = await api.patch(`/api/v1/tickets/${encodeURIComponent(`${project.key}:X-1`)}`, {
    data: { blocked_by: [key] },
  })
  expect(res.status()).toBe(422)
  expect(await res.text()).toContain("cannot block itself")

  await page.keyboard.press("Escape")
  await closeSheet(page, sheet)
  await openBoard(page, project.key)
  await expect(card(page, "Blocker task").getByText("Blocked", { exact: true })).toHaveCount(0)
})
