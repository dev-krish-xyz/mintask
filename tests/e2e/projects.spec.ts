import { expect, test, type SeedTicket } from "./fixtures"

const TICKETS: SeedTicket[] = [
  { ref: "M1", kind: "milestone", title: "Alpha milestone", milestone: "M1", sort_order: 0, status: "todo" },
  { ref: "M1-1", title: "Write the alpha brief", milestone: "M1", parent: "M1", sort_order: 1, status: "todo" },
  { ref: "X-1", title: "Loose task", sort_order: 2, status: "todo" },
]

test("Projects page lists the project and its card opens the project", async ({ page, makeProject }) => {
  const project = await makeProject(TICKETS)
  await page.goto("/projects")
  const card = page.getByRole("link", { name: project.name, exact: true })
  await expect(card).toBeVisible()
  await card.click()
  await expect(page).toHaveURL(new RegExp(`/projects/${project.key}$`))
})

test("a project opens in the Milestones view, grouped by milestone", async ({ page, makeProject }) => {
  const project = await makeProject(TICKETS)
  await page.goto(`/projects/${project.key}`)
  const alpha = page.getByRole("region", { name: "Alpha milestone" })
  await expect(alpha.getByText("Write the alpha brief")).toBeVisible()
  await expect(alpha.getByText("Loose task")).toHaveCount(0)
  const none = page.getByRole("region", { name: "No milestone" })
  await expect(none.getByText("Loose task")).toBeVisible()
})

test("old /tickets links redirect permanently to the project page", async ({ page, makeProject }) => {
  const project = await makeProject()
  const res = await page.request.get(`/tickets?project=${project.key}&view=board`, { maxRedirects: 0 })
  expect(res.status()).toBe(308)
  expect(res.headers().location).toMatch(new RegExp(`/projects/${project.key}\\?view=board$`))
})
