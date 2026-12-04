import { afterEach, describe, expect, it, vi } from "vitest"

import { devBypassUserId } from "@/lib/auth/dev-bypass"

describe("devBypassUserId", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function stub(env: Record<string, string | undefined>) {
    vi.stubEnv("DEV_AUTH_USER_ID", env.DEV_AUTH_USER_ID)
    vi.stubEnv("NODE_ENV", env.NODE_ENV)
    vi.stubEnv("VERCEL", env.VERCEL)
  }

  it("returns the id only in local development", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    stub({ DEV_AUTH_USER_ID: " user_1 ", NODE_ENV: "development" })
    expect(devBypassUserId()).toBe("user_1")
  })

  it("is off without the variable", () => {
    stub({ NODE_ENV: "development" })
    expect(devBypassUserId()).toBeNull()
  })

  it.each(["test", "production"])("is off when NODE_ENV is %s", (nodeEnv) => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    stub({ DEV_AUTH_USER_ID: "user_1", NODE_ENV: nodeEnv })
    expect(devBypassUserId()).toBeNull()
  })

  it("is off on Vercel even in development", () => {
    stub({ DEV_AUTH_USER_ID: "user_1", NODE_ENV: "development", VERCEL: "1" })
    expect(devBypassUserId()).toBeNull()
  })
})
