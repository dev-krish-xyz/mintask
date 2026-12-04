"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { AuthFooter, AuthSubtitle, AuthTitle, footerLinkClass } from "@/components/auth/auth-shell"
import { GoogleButton, OrDivider, SubmitButton } from "@/components/auth/buttons"
import { EmailField } from "@/components/auth/field"
import { bannerLinkClass, FormAlert, type Banner } from "@/components/auth/form-alert"
import {
  COPY,
  emailError,
  failureCopy,
  runAuth,
  storeEmail,
  storeRedirect,
  type AuthFailure,
} from "@/components/auth/form-utils"
import { redirectQuery } from "@/components/auth/params"
import { PasswordField } from "@/components/auth/password-field"
import { authClient } from "@/lib/auth/client"

export type SignInNotice =
  | "reset"
  | "verified"
  | "google-failed"
  | "google-unlinked"
  | "google-unlinked-no-email"
  | "google-no-account"

const NOTICES: Record<SignInNotice, Banner> = {
  reset: { tone: "notice", message: "Password updated. Sign in with your new password." },
  verified: { tone: "notice", message: "Email verified. Sign in to continue." },
  "google-failed": { tone: "error", message: COPY.googleFailed },
  "google-unlinked": { tone: "error", message: COPY.googleUnlinked },
  "google-unlinked-no-email": { tone: "error", message: COPY.googleUnlinkedNoEmail },
  "google-no-account": {
    tone: "error",
    message: "There's no mintask account for that Google account, and sign-ups are closed.",
  },
}

/** Starts the Google redirect. Null means the browser is on its way to Google. */
export function startGoogle(callbackURL: string): Promise<AuthFailure | null> {
  return runAuth(() =>
    authClient.signIn.social({ provider: "google", callbackURL, errorCallbackURL: "/sign-in" })
  )
}

/** Banner for a failed Google start: network copy when offline, else the Google copy. */
export function googleFailureBanner(failure: AuthFailure): Banner {
  return {
    tone: "error",
    message: failure.kind === "network" ? COPY.network : COPY.googleFailed,
  }
}

type SignInFormProps = {
  redirectTo: string
  showGoogle: boolean
  /** False when this server cannot send email, so password reset is off. */
  showForgotPassword: boolean
  /** False when sign-ups are closed. */
  showSignUp: boolean
  notice: SignInNotice | null
  /** Where to send the URL once on-load params have been read, or null. */
  cleanUrl: string | null
}

export function SignInForm({
  redirectTo,
  showGoogle,
  showForgotPassword,
  showSignUp,
  notice,
  cleanUrl,
}: SignInFormProps) {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [banner, setBanner] = useState<Banner | null>(notice ? NOTICES[notice] : null)
  const [pending, setPending] = useState<"email" | "google" | null>(null)
  const busy = useRef(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  // Drop one-time params so a refresh does not show the banner again.
  useEffect(() => {
    if (cleanUrl) router.replace(cleanUrl, { scroll: false })
  }, [cleanUrl, router])

  function rememberEmail() {
    storeEmail(email.trim())
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const next = {
      email: emailError(email),
      password: password ? undefined : COPY.passwordEmpty,
    }
    setErrors(next)
    setBanner(null)
    if (next.email) return emailRef.current?.focus()
    if (next.password) return passwordRef.current?.focus()

    busy.current = true
    setPending("email")
    const trimmed = email.trim()
    const failure = await runAuth(() =>
      authClient.signIn.email({ email: trimmed, password, callbackURL: redirectTo })
    )
    if (!failure) {
      router.replace(redirectTo)
      router.refresh()
      return
    }
    if (failure.code === "EMAIL_NOT_VERIFIED") {
      // The server has already sent a fresh link.
      storeEmail(trimmed)
      storeRedirect(redirectTo)
      router.push("/verify-email?from=sign-in")
      return
    }
    busy.current = false
    setPending(null)
    if (failure.kind === "client") {
      setPassword("")
      setBanner({
        tone: "error",
        message: showForgotPassword ? (
          <>
            That email and password don&apos;t match. Try again or{" "}
            <Link href="/forgot-password" onClick={rememberEmail} className={bannerLinkClass}>
              reset your password
            </Link>
            .
          </>
        ) : (
          "That email and password don't match. Try again."
        ),
      })
      passwordRef.current?.focus()
      return
    }
    setBanner({ tone: "error", message: failureCopy(failure) })
  }

  async function onGoogle() {
    if (busy.current) return
    busy.current = true
    setPending("google")
    setBanner(null)
    const failure = await startGoogle(redirectTo)
    if (!failure) return
    busy.current = false
    setPending(null)
    setBanner(googleFailureBanner(failure))
  }

  return (
    <>
      <AuthTitle>Sign in</AuthTitle>
      <AuthSubtitle>Welcome back.</AuthSubtitle>
      <FormAlert banner={banner} />
      <form noValidate onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <EmailField
          value={email}
          onChange={(value) => {
            setEmail(value)
            if (errors.email) setErrors((current) => ({ ...current, email: emailError(value) }))
          }}
          onBlur={() => {
            if (email.trim()) setErrors((current) => ({ ...current, email: emailError(email) }))
          }}
          error={errors.email}
          autoFocus
          inputRef={emailRef}
        />
        <PasswordField
          id="password"
          name="password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(value) => {
            setPassword(value)
            if (errors.password && value) setErrors((current) => ({ ...current, password: undefined }))
          }}
          error={errors.password}
          inputRef={passwordRef}
        />
        {showForgotPassword ? (
          <Link
            href="/forgot-password"
            onClick={rememberEmail}
            className="-mt-1 self-end rounded-sm py-1 text-[13px] text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Forgot password?
          </Link>
        ) : null}
        <SubmitButton pending={pending === "email"} pendingLabel="Signing in…" className="mt-2">
          Sign in
        </SubmitButton>
      </form>
      {showGoogle ? (
        <>
          <OrDivider />
          <GoogleButton pending={pending === "google"} onClick={onGoogle} />
        </>
      ) : null}
      {showSignUp ? (
        <AuthFooter>
          New to mintask?{" "}
          <Link href={`/sign-up${redirectQuery(redirectTo)}`} className={footerLinkClass}>
            Create an account
          </Link>
        </AuthFooter>
      ) : null}
    </>
  )
}
