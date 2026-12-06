import { createHash, randomBytes } from "node:crypto"

import type { Page } from "@playwright/test"
import { devUserId, E2E_PREFIX, expect, lockDevUserLimits, sql, test } from "./fixtures"

/*
 * The /device approval page for `mt login` (CLI login spec, piece P2).
 * Logins are seeded through the public start endpoint; the database is only
 * touched to set up expiry, the wrong-code limit and the key cap.
 *
 * The wrong-code limit and the key cap are per user, and every browser test
 * runs as the one dev user, so this file runs serially in the desktop project
 * only; phone width and dark mode are covered by resizing inside the tests.
 * The signed-out redirect cannot run here: local dev skips sign-in.
 */

test.describe.configure({ mode: "serial" })

const SHOTS = process.env.DEVICE_SHOTS_DIR

async function clearMisses() {
  await sql()`delete from cli_login_code_misses where user_id = ${devUserId()}`
}

let releaseLimits: (() => void) | undefined

test.beforeAll(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "per-user limits: desktop only")
  // Waits while another file (or a repeat of this one) uses the per-user limits.
  testInfo.setTimeout(300_000)
  releaseLimits = await lockDevUserLimits(280_000)
  await clearMisses()
})
test.afterAll(async () => {
  try {
    if (releaseLimits) await clearMisses()
  } finally {
    releaseLimits?.()
    releaseLimits = undefined
  }
})

/** Screenshots at 1280 and 390, light and dark, when DEVICE_SHOTS_DIR is set. */
async function shoot(page: Page, name: string) {
  if (!SHOTS) return
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await page.screenshot({ path: `${SHOTS}/device-${name}-${width}-${scheme}.png`, fullPage: true })
    }
  }
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: 1440, height: 900 })
}

function poll(page: Page, deviceSecret: string) {
  return page.request.post("/api/v1/cli-login/token", { data: { device_secret: deviceSecret } })
}

test("no site can frame the approval page (clickjacking)", async ({ request }) => {
  const res = await request.get("/device")
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'")
  expect(res.headers()["x-frame-options"]).toBe("DENY")
})

test("enter code: a bare link asks for the code and continues to it",async ({ page, startLogin }) => {
  const login = await startLogin()
  await page.goto("/device")
  await expect(page.getByRole("heading", { name: "Sign in to mt" })).toBeVisible()
  const input = page.getByLabel("Login code")
  await expect(input).toBeFocused()

  // Too short: caught on the page, no lookup.
  await input.fill("abc")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Enter the 8-character code from your terminal.")).toBeVisible()

  // Lowercase without the dash still works.
  await input.fill(login.login_code.replace("-", "").toLowerCase())
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page).toHaveURL(`/device?code=${login.login_code}`)
  await expect(page.getByRole("heading", { name: "Approve this login?" })).toBeVisible()
})

test("enter code: a malformed code in the link shows the input with an error", async ({ page }) => {
  await page.goto("/device?code=nope")
  await expect(page.getByRole("heading", { name: "Sign in to mt" })).toBeVisible()
  await expect(page.getByText("Enter the 8-character code from your terminal.")).toBeVisible()
  await expect(page.getByLabel("Login code")).toBeVisible()
})

test("confirm and approve: the key is issued to mt and shows in the API keys dialog", async ({ page, startLogin }) => {
  const login = await startLogin()
  await page.goto(`/device?code=${login.login_code}`)

  await expect(page.getByRole("heading", { name: "Approve this login?" })).toBeVisible()
  await expect(page.getByText(login.login_code, { exact: true })).toBeVisible()
  await expect(page.getByText("Does this match the code in your terminal?")).toBeVisible()
  await expect(page.getByText(`A computer calling itself ${login.machineName} wants to sign in to mt`)).toBeVisible()
  await expect(page.getByText("Started less than a minute ago.")).toBeVisible()
  await expect(
    page.getByText(
      "Only approve if you just ran mt login yourself. Approving gives that computer full access to your account."
    )
  ).toBeVisible()
  await expect(page.getByText(/This replaces your key/)).toHaveCount(0)
  // Focus starts on the heading, so Enter alone never approves.
  await expect(page.getByRole("heading", { name: "Approve this login?" })).toBeFocused()
  const approve = page.getByRole("button", { name: "Approve" })
  await expect(approve).not.toBeFocused()
  await shoot(page, "confirm")

  await approve.click()
  await expect(page.getByRole("heading", { name: "Login approved" })).toBeVisible()
  await expect(page.getByText("Return to your terminal")).toBeVisible()
  await shoot(page, "approved")

  const res = await poll(page, login.device_secret)
  expect(res.ok(), await res.text()).toBe(true)
  const issued = (await res.json()) as { api_key: string; key_name: string }
  expect(issued.api_key).toMatch(/^mt_/)
  expect(issued.key_name).toBe(`mt on ${login.machineName}`)

  // Issued: the link no longer works.
  await page.goto(`/device?code=${login.login_code}`)
  await expect(page.getByRole("heading", { name: "This code no longer works" })).toBeVisible()

  await page.goto("/projects")
  await page.getByRole("button", { name: "More" }).first().click()
  await page.getByRole("menuitem", { name: "API keys" }).click()
  await expect(page.getByRole("dialog").getByText(issued.key_name, { exact: true })).toBeVisible()
})

test("deny: mt is refused and the link then shows denied", async ({ page, startLogin }) => {
  const login = await startLogin()
  await page.goto(`/device?code=${login.login_code}`)
  await page.getByRole("button", { name: "Deny" }).click()
  await expect(page.getByRole("heading", { name: "Login denied" })).toBeVisible()

  const res = await poll(page, login.device_secret)
  expect(res.status()).toBe(400)
  expect(((await res.json()) as { error: { code: string } }).error.code).toBe("access_denied")

  await page.reload()
  await expect(page.getByRole("heading", { name: "Login denied" })).toBeVisible()
})

test("confirm names the key a repeat login replaces", async ({ page, startLogin }) => {
  const key = `mt_${randomBytes(32).toString("base64url")}`
  const name = `${E2E_PREFIX} old key ${randomBytes(3).toString("hex")}`
  const db = sql()
  const [row] = await db`
    insert into api_keys (user_id, name, prefix, hash)
    values (${devUserId()}, ${name}, ${key.slice(0, 8)}, ${createHash("sha256").update(key).digest("hex")})
    returning id`
  try {
    const login = await startLogin({ replacesKey: key })
    await page.goto(`/device?code=${login.login_code}`)
    await expect(page.getByText(`This replaces your key ${name}, which will stop working.`)).toBeVisible()
  } finally {
    await db`delete from api_keys where id = ${row.id}`
  }
})

test("expired: the link says the code no longer works", async ({ page, startLogin }) => {
  const login = await startLogin()
  const hash = createHash("sha256").update(login.device_secret).digest("hex")
  await sql()`update cli_logins set expires_at = now() - interval '1 second' where device_secret_hash = ${hash}`
  await page.goto(`/device?code=${login.login_code}`)
  await expect(page.getByRole("heading", { name: "This code no longer works" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0)
})

test("not found: an unknown code offers the input to try again", async ({ page, startLogin }) => {
  await page.goto("/device?code=ZZZZ-ZZZZ")
  await expect(page.getByRole("heading", { name: "We couldn't find that code" })).toBeVisible()
  const input = page.getByLabel("Login code")
  await expect(input).toBeFocused()

  const login = await startLogin()
  await input.fill(login.login_code)
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("heading", { name: "Approve this login?" })).toBeVisible()
  await clearMisses()
})

test("too many tries: wrong codes lock the page for a while", async ({ page, startLogin }) => {
  const login = await startLogin()
  const db = sql()
  await db.transaction(
    Array.from({ length: 10 }, () => db`insert into cli_login_code_misses (user_id) values (${devUserId()})`)
  )
  try {
    await page.goto(`/device?code=${login.login_code}`)
    await expect(page.getByRole("heading", { name: "Too many tries" })).toBeVisible()
  } finally {
    await clearMisses()
  }
})

test("key limit: at 20 active keys the page asks to revoke one instead of approving", async ({ page, startLogin }) => {
  const login = await startLogin()
  const db = sql()
  const [{ active }] = await db`
    select count(*)::int as active from api_keys where user_id = ${devUserId()} and revoked_at is null`
  // A margin of 5, so keys another test revokes meanwhile cannot drop us below the cap.
  const fillers = Math.max(0, 20 - (active as number) + 5)
  const ids: string[] = []
  try {
    for (let i = 0; i < fillers; i++) {
      const key = `mt_${randomBytes(32).toString("base64url")}`
      const [row] = await db`
        insert into api_keys (user_id, name, prefix, hash)
        values (${devUserId()}, ${`${E2E_PREFIX} filler ${i}`}, ${key.slice(0, 8)},
                ${createHash("sha256").update(key).digest("hex")})
        returning id`
      ids.push(row.id as string)
    }
    await page.goto(`/device?code=${login.login_code}`)
    await expect(page.getByText(/You have reached the limit of 20 active API keys/)).toBeVisible()
    await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Deny" })).toBeVisible()
  } finally {
    if (ids.length > 0) await db`delete from api_keys where id = any(${ids})`
  }
})
