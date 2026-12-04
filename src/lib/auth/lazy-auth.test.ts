import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// `server-only` throws outside a React Server environment; these modules are
// server code, so stub the marker for the test.
vi.mock("server-only", () => ({}))

// `next build` imports every page, and so the auth modules, without a
// database. Nothing may touch DATABASE_URL until the first auth request.
describe("auth modules load without a database", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv("DATABASE_URL", "")
    vi.stubEnv("DATABASE_URL_UNPOOLED", "")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("imports the session helpers and the auth route", async () => {
    const session = await import("@/lib/auth/session")
    expect(typeof session.requireUserId).toBe("function")
    const route = await import("@/app/api/auth/[...all]/route")
    expect(typeof route.GET).toBe("function")
    expect(typeof route.POST).toBe("function")
  })

  it("reads googleEnabled without the database", async () => {
    const server = await import("@/lib/auth/server")
    expect(typeof server.googleEnabled).toBe("boolean")
  })

})

// A placeholder URL: neon() does not connect until the first query.
const FAKE_DATABASE_URL = "postgresql://user:password@db.example.invalid/neondb"

describe("getAuth without email on Vercel", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv("DATABASE_URL", FAKE_DATABASE_URL)
    vi.stubEnv("VERCEL", "1")
    vi.stubEnv("BETTER_AUTH_URL", "https://mintask.example.com")
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret-00")
    vi.stubEnv("RESEND_API_KEY", "")
    vi.stubEnv("EMAIL_FROM", "")
    vi.stubEnv("SIGNUP_ENABLED", "")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("starts with verification and password reset off", async () => {
    const server = await import("@/lib/auth/server")
    const auth = server.getAuth()
    const { emailAndPassword, emailVerification } = auth.options
    expect(emailAndPassword?.requireEmailVerification).toBe(false)
    expect(emailAndPassword?.sendResetPassword).toBeUndefined()
    expect(emailAndPassword?.disableSignUp).toBe(false)
    expect(emailVerification?.sendVerificationEmail).toBeUndefined()
    expect(emailVerification?.sendOnSignUp).toBe(false)
  })

  it("refuses password reset requests with a 400, not a 500", async () => {
    const server = await import("@/lib/auth/server")
    const response = await server.getAuth().handler(
      new Request("https://mintask.example.com/api/auth/request-password-reset", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://mintask.example.com" },
        body: JSON.stringify({ email: "someone@example.com", redirectTo: "/reset-password" }),
      })
    )
    expect(response.status).toBe(400)
    expect((await response.json()).code).toBe("RESET_PASSWORD_DISABLED")
  })

  it("closes email sign-up when SIGNUP_ENABLED is false", async () => {
    vi.stubEnv("SIGNUP_ENABLED", "false")
    const server = await import("@/lib/auth/server")
    expect(server.getAuth().options.emailAndPassword?.disableSignUp).toBe(true)
  })

  it("trusts no provider for account linking, so Google must report the email verified", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "client-id")
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "client-secret")
    const server = await import("@/lib/auth/server")
    expect(server.googleEnabled).toBe(true)
    const auth = server.getAuth()
    const linking = auth.options.account?.accountLinking
    expect(linking?.enabled).toBe(true)
    expect(linking?.requireLocalEmailVerified).toBe(true)
    expect(linking).not.toHaveProperty("trustedProviders")
    // Better Auth's link decision reads the resolved list from the context.
    const context = await auth.$context
    expect(context.trustedProviders).toEqual([])
  })

  it("still requires BETTER_AUTH_URL outside local development", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "")
    const server = await import("@/lib/auth/server")
    expect(() => server.getAuth()).toThrow("Login is not configured: set BETTER_AUTH_URL")
  })
})

describe("getAuth with Resend configured", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv("DATABASE_URL", FAKE_DATABASE_URL)
    vi.stubEnv("VERCEL", "1")
    vi.stubEnv("BETTER_AUTH_URL", "https://mintask.example.com")
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret-00")
    vi.stubEnv("RESEND_API_KEY", "re_test")
    vi.stubEnv("EMAIL_FROM", "login@example.com")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("requires verification and offers password reset", async () => {
    const server = await import("@/lib/auth/server")
    const { emailAndPassword, emailVerification } = server.getAuth().options
    expect(emailAndPassword?.requireEmailVerification).toBe(true)
    expect(typeof emailAndPassword?.sendResetPassword).toBe("function")
    expect(typeof emailVerification?.sendVerificationEmail).toBe("function")
  })
})

const userAgent = vi.hoisted(() => ({ value: "" }))
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": userAgent.value }),
}))

const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
const MAC_APP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)"

describe("authFeatures", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv("DATABASE_URL", "")
    vi.stubEnv("VERCEL", "1")
    vi.stubEnv("RESEND_API_KEY", "")
    vi.stubEnv("EMAIL_FROM", "")
    vi.stubEnv("GOOGLE_CLIENT_ID", "")
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "")
    vi.stubEnv("SIGNUP_ENABLED", "")
    userAgent.value = CHROME_MAC
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  async function features() {
    const session = await import("@/lib/auth/session")
    return session.authFeatures()
  }

  it("turns everything optional off on a bare server, but keeps sign-up open", async () => {
    expect(await features()).toEqual({ email: false, signup: true, google: false })
  })

  it("needs both Resend variables for email", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test")
    expect((await features()).email).toBe(false)
    vi.stubEnv("EMAIL_FROM", "login@example.com")
    expect((await features()).email).toBe(true)
  })

  it("counts local development as email on (links print to the console)", async () => {
    vi.stubEnv("VERCEL", "")
    vi.stubEnv("NODE_ENV", "development")
    expect((await features()).email).toBe(true)
  })

  it("opens sign-up only for SIGNUP_ENABLED unset or true", async () => {
    vi.stubEnv("SIGNUP_ENABLED", "false")
    expect((await features()).signup).toBe(false)
    vi.stubEnv("SIGNUP_ENABLED", "true")
    expect((await features()).signup).toBe(true)
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubEnv("SIGNUP_ENABLED", "yes")
    expect((await features()).signup).toBe(false)
    warn.mockRestore()
  })

  it("shows Google when configured, except in the Mac app", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "client-id")
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "client-secret")
    expect((await features()).google).toBe(true)
    userAgent.value = MAC_APP
    expect((await features()).google).toBe(false)
  })
})
