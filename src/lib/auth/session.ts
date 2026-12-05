import "server-only"

import { cache } from "react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { devBypassUserId } from "@/lib/auth/dev-bypass"
import { emailEnabled } from "@/lib/auth/email"
import { isMacAppUserAgent, safeRedirectPath, signupEnabled } from "@/lib/auth/helpers"
import { getAuth, googleEnabled, type AuthSession } from "@/lib/auth/server"

/** Thrown by `requireUserId` when nobody is signed in. Message "Unauthorized". */
export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized")
    this.name = "UnauthorizedError"
  }
}

/**
 * The signed-in session and user, or null. Cached per request. May come from
 * the 5-minute session cookie cache, which is fine for rendering pages.
 */
export const getSession = cache(async (): Promise<AuthSession | null> => {
  // Read headers before getAuth(): at build time this marks the page as
  // dynamic, so prerendering stops here instead of building auth (which
  // needs runtime config such as the Resend key).
  const requestHeaders = await headers()
  return getAuth().api.getSession({ headers: requestHeaders })
})

/**
 * For server actions: the signed-in user id, or throws UnauthorizedError.
 * Skips the session cookie cache and checks the database, so a revoked
 * session (sign out elsewhere, password reset) cannot write data.
 */
export async function requireUserId(): Promise<string> {
  const bypassUserId = devBypassUserId()
  if (bypassUserId) return bypassUserId
  const requestHeaders = await headers()
  const session = await getAuth().api.getSession({
    headers: requestHeaders,
    query: { disableCookieCache: true },
  })
  if (!session) throw new UnauthorizedError()
  return session.user.id
}

/**
 * For the board's live version checks and stream, which reveal only a version
 * number: the signed-in user id, or throws UnauthorizedError. Uses the
 * 5-minute session cookie cache, as page rendering does, which saves a
 * database round trip per check. Anything that returns data or writes uses
 * `requireUserId`.
 */
export async function requireReadUserId(): Promise<string> {
  const bypassUserId = devBypassUserId()
  if (bypassUserId) return bypassUserId
  const session = await getSession()
  if (!session) throw new UnauthorizedError()
  return session.user.id
}

/**
 * For pages: the signed-in user id, or a redirect to sign in that brings the
 * person back to `path` afterwards.
 */
export async function requirePageUserId(path: string): Promise<string> {
  const bypassUserId = devBypassUserId()
  if (bypassUserId) return bypassUserId
  const session = await getSession()
  if (!session) {
    redirect(`/sign-in?redirect=${encodeURIComponent(safeRedirectPath(path))}`)
  }
  return session.user.id
}

/**
 * Whether to offer "Continue with Google": only when Google is configured and
 * the request is not from the Mac app (Google refuses embedded web views).
 */
export async function shouldShowGoogle(): Promise<boolean> {
  if (!googleEnabled) return false
  const userAgent = (await headers()).get("user-agent")
  return !isMacAppUserAgent(userAgent)
}

export type AuthFeatures = {
  /** Login emails work: verification and password reset are on. */
  email: boolean
  /** New accounts can be created (SIGNUP_ENABLED is not "false"). */
  signup: boolean
  /** "Continue with Google" is shown (see shouldShowGoogle). */
  google: boolean
}

/** What the auth pages offer on this server. Passed to forms as props. */
export async function authFeatures(): Promise<AuthFeatures> {
  return {
    email: emailEnabled(),
    signup: signupEnabled(),
    google: await shouldShowGoogle(),
  }
}
