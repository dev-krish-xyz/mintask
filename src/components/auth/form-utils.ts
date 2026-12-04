"use client"

import { useEffect, useState, useSyncExternalStore } from "react"

import { safeRedirectPath } from "@/lib/auth/helpers"

export const COPY = {
  emailEmpty: "Enter your email.",
  emailInvalid: "Enter a valid email, like name@example.com.",
  passwordEmpty: "Enter your password.",
  passwordShort: "Use at least 8 characters.",
  passwordLong: "Use 128 characters or fewer.",
  passwordHint: "At least 8 characters.",
  nameEmpty: "Enter your name.",
  rateLimited: "Too many attempts. Wait a minute, then try again.",
  emailRateLimited: "Too many emails sent. Wait a minute, then try again.",
  network: "Can't reach mintask. Check your connection and try again.",
  server: "Something went wrong on our side. Try again in a moment.",
  googleFailed: "Google sign-in didn't finish. Try again, or use your email and password.",
  googleUnlinked:
    "This email has an account that isn't verified yet. Verify your email or reset your password first.",
  // The same case on a server without email, where neither is possible.
  googleUnlinkedNoEmail: "This email already has a password account. Sign in with your password.",
  sent: "Sent. It can take a minute to arrive.",
} as const

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function emailError(value: string): string | undefined {
  const email = value.trim()
  if (!email) return COPY.emailEmpty
  if (!EMAIL_PATTERN.test(email)) return COPY.emailInvalid
  return undefined
}

/** Length rules for a new password (sign up and reset). Never trims. */
export function newPasswordError(value: string): string | undefined {
  if (value.length < 8) return COPY.passwordShort
  if (value.length > 128) return COPY.passwordLong
  return undefined
}

export function nameError(value: string): string | undefined {
  return value.trim() ? undefined : COPY.nameEmpty
}

export type AuthFailure = {
  kind: "network" | "rate" | "server" | "client"
  status: number
  code?: string
}

/**
 * Runs a Better Auth client call and classifies its failure, or returns null
 * on success. A thrown error means the request never got an answer.
 */
export async function runAuth(
  call: () => Promise<{ error: { status: number; code?: string } | null }>
): Promise<AuthFailure | null> {
  try {
    const { error } = await call()
    if (!error) return null
    const { status, code } = error
    if (status === 429) return { kind: "rate", status, code }
    if (!status || status >= 500) return { kind: "server", status, code }
    return { kind: "client", status, code }
  } catch {
    return { kind: "network", status: 0 }
  }
}

/** Banner copy for network, rate limit and server failures. */
export function failureCopy(failure: AuthFailure, rateCopy: string = COPY.rateLimited) {
  if (failure.kind === "network") return COPY.network
  if (failure.kind === "rate") return rateCopy
  return COPY.server
}

// The pending email and redirect travel between screens in sessionStorage,
// never in the URL.
const EMAIL_KEY = "mintask-auth-email"
const REDIRECT_KEY = "mintask-auth-redirect"
// The reset token, kept for this tab only so a reload (for example iOS
// restoring a backgrounded tab) still works after the URL is cleaned.
const RESET_TOKEN_KEY = "mintask-auth-reset-token"

function readStorage(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key)
    else window.sessionStorage.setItem(key, value)
  } catch {
    // Storage can be unavailable (private mode); the screens still work.
  }
}

export function storeEmail(email: string) {
  if (email) writeStorage(EMAIL_KEY, email)
}

export function clearStoredEmail() {
  writeStorage(EMAIL_KEY, null)
}

export function storeRedirect(path: string) {
  writeStorage(REDIRECT_KEY, path === "/" ? null : path)
}

export function readStoredRedirect(): string {
  return safeRedirectPath(readStorage(REDIRECT_KEY))
}

const noSubscribe = () => () => {}

/** The stored email, or "" on the server and when nothing is stored. */
export function useStoredEmail(): string {
  return useSyncExternalStore(
    noSubscribe,
    () => readStorage(EMAIL_KEY) ?? "",
    () => ""
  )
}

/** A resend cooldown in whole seconds; `remaining` is 0 when it is over. */
export function useCooldown(seconds = 60, startNow = false) {
  const [endsAt, setEndsAt] = useState<number | null>(() =>
    startNow ? Date.now() + seconds * 1000 : null
  )
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (endsAt === null) return
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= endsAt) setEndsAt(null)
    }, 250)
    return () => window.clearInterval(timer)
  }, [endsAt])

  const remaining =
    endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000))

  function start() {
    const current = Date.now()
    setNow(current)
    setEndsAt(current + seconds * 1000)
  }

  return { remaining, start }
}

export function storeResetToken(token: string | null) {
  writeStorage(RESET_TOKEN_KEY, token)
}

export function readResetToken(): string | null {
  return readStorage(RESET_TOKEN_KEY)
}
