import { expect, test } from "./fixtures"

/*
 * The home sidebar's "Projects" accordion: projects UI spec check 5.
 * The sidebar only renders on the home page, at 1100px and wider (and in the
 * desktop calendar sheet). The phone home is a tabbed layout with no sidebar,
 * so these tests run on desktop widths only.
 */

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "phone", "the phone home has no sidebar")
})

test("check 5: the Projects label opens /projects", async ({ page }) => {
  await page.goto("/")
  const nav = page.getByRole("navigation", { name: "Main" })
  await nav.getByRole("link", { name: "Projects", exact: true }).click()
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible()
})

test("check 5: the chevron toggles the list and the choice survives reload", async ({ page, makeProject }) => {
  const project = await makeProject([{ ref: "X-1", title: "Open task", status: "todo" }])
  await page.goto("/")
  const nav = page.getByRole("navigation", { name: "Main" })
  const list = nav.getByRole("list", { name: "Projects" })

  // Open by default, listing the freshest projects.
  const hide = nav.getByRole("button", { name: "Hide projects" })
  await expect(hide).toHaveAttribute("aria-expanded", "true")
  await expect(list.getByRole("link", { name: new RegExp(project.key) })).toBeVisible()

  await hide.click()
  const show = nav.getByRole("button", { name: "Show projects" })
  await expect(show).toHaveAttribute("aria-expanded", "false")
  // The folded list keeps its rows in the DOM but makes them inert (no focus, no clicks).
  const region = page.locator(`#${await show.getAttribute("aria-controls")}`)
  await expect(region).toHaveAttribute("inert", "")

  await page.reload()
  await expect(show).toHaveAttribute("aria-expanded", "false")
  await show.click()
  await expect(hide).toHaveAttribute("aria-expanded", "true")

  await page.reload()
  await expect(hide).toHaveAttribute("aria-expanded", "true")
  await expect(list.getByRole("link", { name: new RegExp(project.key) })).toBeVisible()
})

test("check 5: no project is highlighted on the home page", async ({ page, makeProject }) => {
  // The sidebar never renders inside a project path today, so the highlight
  // rule (design spec section 2) can only be checked as "nothing current" here.
  const project = await makeProject()
  await page.goto("/")
  const list = page.getByRole("navigation", { name: "Main" }).getByRole("list", { name: "Projects" })
  await expect(list.getByRole("link", { name: new RegExp(project.key) })).toBeVisible()
  await expect(list.locator("[aria-current]")).toHaveCount(0)
})

test("check 5: New project in the sidebar opens the dialog", async ({ page }) => {
  await page.goto("/")
  const list = page.getByRole("navigation", { name: "Main" }).getByRole("list", { name: "Projects" })
  await list.getByRole("button", { name: "New project" }).click()
  const dialog = page.getByRole("dialog", { name: "New project" })
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()
})
