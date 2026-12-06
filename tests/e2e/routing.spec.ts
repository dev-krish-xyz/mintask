import { expect, test } from "./fixtures"

/* Old links and project addresses: projects UI spec checks 6 and 7. */

test("check 6: /tickets with a project redirects permanently to the project page, keeping the filters", async ({ page, makeProject }) => {
  const project = await makeProject()
  const res = await page.request.get(`/tickets?project=${project.key}&view=list&status=todo`, { maxRedirects: 0 })
  expect(res.status()).toBe(308)
  expect(res.headers().location).toMatch(new RegExp(`/projects/${project.key}\\?view=list&status=todo$`))

  await page.goto(`/tickets?project=${project.key}&view=list&status=todo`)
  await expect(page).toHaveURL(new RegExp(`/projects/${project.key}\\?view=list&status=todo$`))
  await expect(page.getByRole("heading", { level: 1, name: project.name })).toBeVisible()
})

test("check 6: bare /tickets redirects to /projects", async ({ page }) => {
  const res = await page.request.get("/tickets", { maxRedirects: 0 })
  expect(res.status()).toBe(308)
  expect(res.headers().location).toMatch(/\/projects$/)

  await page.goto("/tickets")
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible()
})

test("check 7: a lowercase key opens the project", { tag: "@smoke" }, async ({ page, makeProject }) => {
  const project = await makeProject([{ ref: "X-1", title: "A task", status: "todo" }])
  await page.goto(`/projects/${project.key.toLowerCase()}`)
  await expect(page.getByRole("heading", { level: 1, name: project.name })).toBeVisible()
  await expect(page.getByText("A task")).toBeVisible()
})

test("check 7: an unknown key shows Project not found with a link to Projects", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/projects/NOPE")
  const notFound = page.getByText("Project not found", { exact: true })
  await expect(notFound).toBeVisible()
  // The phone header has its own icon link with the same name, so take the one in the message.
  await page.getByRole("link", { name: "All projects" }).filter({ hasText: "All projects" }).click()
  await expect(page).toHaveURL(/\/projects$/)
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible()
})
