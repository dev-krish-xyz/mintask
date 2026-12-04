import { afterEach, describe, expect, it, vi } from "vitest"

import {
  firstName,
  isMacAppUserAgent,
  safeRedirectPath,
  signupEnabled,
} from "@/lib/auth/helpers"

describe("signupEnabled", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("is on when unset, empty or true in any case", () => {
    for (const value of [undefined, "", "  ", "true", "TRUE", " True "]) {
      expect(signupEnabled(value)).toBe(true)
    }
  })

  it("is off for false in any case, without a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    for (const value of ["false", "FALSE", " False "]) expect(signupEnabled(value)).toBe(false)
    expect(warn).not.toHaveBeenCalled()
  })

  it("fails closed on any other value and warns once, without the value", async () => {
    vi.resetModules()
    const fresh = await import("@/lib/auth/helpers")
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    for (const value of ["ture", "1", "yes", "on"]) expect(fresh.signupEnabled(value)).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)
    const message = String(warn.mock.calls[0][0])
    expect(message).toContain("SIGNUP_ENABLED")
    expect(message).not.toContain("ture")
  })
})

describe("isMacAppUserAgent", () => {
  const macWebView =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)"

  it("detects the Tauri WKWebView on macOS", () => {
    expect(isMacAppUserAgent(macWebView)).toBe(true)
  })

  it("does not flag real browsers", () => {
    const browsers = [
      // Safari on macOS
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
      // Chrome on macOS
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      // Firefox on macOS
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0",
      // iPhone home-screen app (no Safari/ token, but not a Mac)
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      // Chrome on Windows
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    ]
    for (const ua of browsers) expect(isMacAppUserAgent(ua)).toBe(false)
  })

  it("treats a missing user agent as a browser", () => {
    expect(isMacAppUserAgent(null)).toBe(false)
    expect(isMacAppUserAgent("")).toBe(false)
  })
})

describe("safeRedirectPath", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeRedirectPath("/tickets?project=MT#t-1")).toBe(
      "/tickets?project=MT#t-1"
    )
    expect(safeRedirectPath("/")).toBe("/")
  })

  it("falls back to / for anything else", () => {
    for (const value of [
      null,
      undefined,
      "",
      "tickets",
      "//evil.example",
      "/\\evil.example",
      "https://evil.example/",
      "javascript:alert(1)",
      "/\tevil",
    ]) {
      expect(safeRedirectPath(value)).toBe("/")
    }
  })
})

describe("firstName", () => {
  it("takes the first word", () => {
    expect(firstName("  Ada Lovelace ")).toBe("Ada")
    expect(firstName("")).toBe("")
    expect(firstName(null)).toBe("")
  })
})
