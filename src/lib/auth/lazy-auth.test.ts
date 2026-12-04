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

  it("fails at first use on Vercel without email config, naming only the variables", async () => {
    vi.stubEnv("VERCEL", "1")
    vi.stubEnv("RESEND_API_KEY", "")
    vi.stubEnv("EMAIL_FROM", "secret-sender@example.com")
    const server = await import("@/lib/auth/server")
    let message = ""
    try {
      server.getAuth()
    } catch (error) {
      message = error instanceof Error ? error.message : ""
    }
    expect(message).toBe("Login email is not configured: set RESEND_API_KEY")
    expect(message).not.toContain("secret-sender")
  })
})
