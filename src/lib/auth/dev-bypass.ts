/*
 * Local development only: act as a fixed user without signing in.
 *
 * Active only when NODE_ENV is "development" (as under `next dev`), the app
 * is not on Vercel, and DEV_AUTH_USER_ID is set (in the git-ignored
 * .env.development.local). Vercel always sets NODE_ENV "production" and
 * VERCEL, so it cannot turn on there. Next keeps an inherited NODE_ENV for
 * `next start`, so never export NODE_ENV=development on a server.
 * The NODE_ENV check stays inline so production bundles drop the bypass.
 */

let warned = false

export function devBypassUserId(): string | null {
  const userId = process.env.DEV_AUTH_USER_ID?.trim()
  if (!userId) return null
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) {
    if (process.env.NODE_ENV === "production" && !warned) {
      warned = true
      console.error(
        "[auth] DEV_AUTH_USER_ID is set in production and was ignored. Remove it."
      )
    }
    return null
  }
  if (!warned) {
    warned = true
    console.warn(
      "[auth] DEV_AUTH_USER_ID is set: sign-in is skipped in local development."
    )
  }
  return userId
}
