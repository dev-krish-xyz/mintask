// Small pure helpers for login. No server-only imports, so unit tests can load
// this file directly.

let warnedAboutSignup = false

/**
 * Whether new accounts may be created, from SIGNUP_ENABLED. On when it is
 * unset, empty or "true"; off for anything else (any case, surrounding spaces
 * ignored), so a typo closes sign-ups rather than opening them. A value that
 * is neither "true" nor "false" logs one warning per process.
 */
export function signupEnabled(value: string | undefined = process.env.SIGNUP_ENABLED): boolean {
  const setting = value?.trim().toLowerCase() ?? ""
  if (setting === "" || setting === "true") return true
  if (setting !== "false" && !warnedAboutSignup) {
    warnedAboutSignup = true
    console.warn('SIGNUP_ENABLED should be "true" or "false"; sign-ups are closed.')
  }
  return false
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
