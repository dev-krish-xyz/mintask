// Small pure helpers for login. No server-only imports, so unit tests can load
// this file directly.

/**
 * A full bcrypt hash as imported from Clerk: $2a$, $2b$ or $2y$, a two-digit
 * cost, then 53 characters of salt and digest (60 in total). bcryptjs cannot
 * verify $2x$, so it is not a bcrypt hash here.
 * scripts/lib/clerk-import.mjs mirrors this exactly (it cannot import TS);
 * both test files pin the same samples, so change them together.
 */
export const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/

/** True for bcrypt hashes, as imported from Clerk. */
export function isBcryptHash(hash: string): boolean {
  return BCRYPT_HASH.test(hash)
}

/**
 * True when the request comes from the mintask Mac app. The app is a Tauri
 * WKWebView with no custom user agent, so it sends a Safari-like Mac user agent
 * without the "Version/" and "Safari/" tokens that real Safari adds. Other Mac
 * browsers (Chrome, Firefox, Edge) all include "Safari/" or "Firefox/".
 */
export function isMacAppUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false
  return (
    userAgent.includes("Macintosh") &&
    userAgent.includes("AppleWebKit/") &&
    !userAgent.includes("Safari/") &&
    !userAgent.includes("Version/") &&
    !userAgent.includes("Firefox/")
  )
}

/**
 * Returns `value` when it is a same-origin path starting with a single "/",
 * else "/". Used for every `?redirect=` and callback path we honor.
 */
export function safeRedirectPath(value: string | null | undefined): string {
  if (!value || typeof value !== "string") return "/"
  if (!value.startsWith("/") || value.startsWith("//")) return "/"
  // Backslashes and control characters can turn into "//host" in browsers.
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return "/"
  try {
    const base = "http://mintask.invalid"
    const url = new URL(value, base)
    if (url.origin !== base) return "/"
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return "/"
  }
}

/** First word of a display name, for "Hi {first name}," in emails. */
export function firstName(name: string | null | undefined): string {
  return name?.trim().split(/\s+/)[0] ?? ""
}
