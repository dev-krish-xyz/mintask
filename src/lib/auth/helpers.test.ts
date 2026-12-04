import { describe, expect, it } from "vitest"

import {
  firstName,
  isBcryptHash,
  isMacAppUserAgent,
  safeRedirectPath,
} from "@/lib/auth/helpers"

// Same samples as src/lib/clerk-import.test.ts: the import script mirrors this
// definition, so both must accept and reject exactly these.
const BODY = `${"N".repeat(22)}${"x./9".repeat(7)}Zz0` // 53 characters
const BCRYPT_ACCEPTED = [`$2a$10$${BODY}`, `$2b$12$${BODY}`, `$2y$04$${BODY}`]
const BCRYPT_REJECTED = [
  `$2x$10$${BODY}`, // bcryptjs cannot verify $2x$
  `$2$10$${BODY}`,
  `$2a$1$${BODY}`, // one-digit cost
  `$2a$10$${BODY.slice(1)}`, // 59 characters
  `$2a$10$${BODY}a`, // 61 characters
  `$2a$10$${BODY.slice(1)}!`, // character outside the bcrypt alphabet
  "$2a$10$abc",
  "0123abcd:deadbeef", // Better Auth scrypt
  "",
]

describe("isBcryptHash", () => {
  it("accepts full $2a$, $2b$ and $2y$ hashes", () => {
    for (const hash of BCRYPT_ACCEPTED) {
      expect(hash).toHaveLength(60)
      expect(isBcryptHash(hash)).toBe(true)
    }
  })

  it("rejects $2x$, wrong lengths, scrypt hashes and junk", () => {
    for (const hash of BCRYPT_REJECTED) expect(isBcryptHash(hash)).toBe(false)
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
