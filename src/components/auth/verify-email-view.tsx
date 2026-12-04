"use client"

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react"
import Link from "next/link"
import { MailCheck } from "lucide-react"

import {
  AuthBody,
  AuthFooter,
  AuthTitle,
  EmailText,
  footerLinkClass,
} from "@/components/auth/auth-shell"
import { SubmitButton } from "@/components/auth/buttons"
import { EmailField } from "@/components/auth/field"
import { FormAlert, type Banner } from "@/components/auth/form-alert"
import {
  clearStoredEmail,
  COPY,
  emailError,
  failureCopy,
  readStoredRedirect,
  runAuth,
  useCooldown,
  useStoredEmail,
} from "@/components/auth/form-utils"
import { authClient } from "@/lib/auth/client"

export type VerifyVariant = "sign-up" | "sign-in" | "expired"

type VerifyEmailViewProps = {
  variant: VerifyVariant
  /** The address a link was just sent to. Defaults to the stored email. */
  email?: string
  /** In-place swap: focus the heading and start the resend cooldown. */
  justSent?: boolean
  /** In-place sign up: return to the form instead of navigating. */
  onStartOver?: () => void
}

/** "Check your email", "Verify your email" and the expired-link screen. */
export function VerifyEmailView({ variant, email, justSent = false, onStartOver }: VerifyEmailViewProps) {
  const storedEmail = useStoredEmail()
  const knownEmail = email ?? storedEmail
  const showField = variant === "expired" || !knownEmail

  const [typed, setTyped] = useState<string | null>(null)
  const fieldValue = typed ?? knownEmail
  const [fieldError, setFieldError] = useState<string>()
  const [banner, setBanner] = useState<Banner | null>(null)
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const busy = useRef(false)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const cooldown = useCooldown(60, justSent)

  useEffect(() => {
    if (justSent) titleRef.current?.focus()
  }, [justSent])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || cooldown.remaining > 0) return
    const target = showField ? fieldValue.trim() : knownEmail
    const error = showField ? emailError(fieldValue) : undefined
    setFieldError(error)
    setBanner(null)
    setSent(false)
    if (error) {
      emailRef.current?.focus()
      return
    }

    busy.current = true
    setPending(true)
    const failure = await runAuth(() =>
      authClient.sendVerificationEmail({ email: target, callbackURL: readStoredRedirect() })
    )
    busy.current = false
    setPending(false)
    if (failure && failure.kind !== "client") {
      setBanner({ tone: "error", message: failureCopy(failure, COPY.emailRateLimited) })
      return
    }
    // The reply is the same for every address, so a client error is treated
    // like a send too (no account enumeration).
    setSent(true)
    cooldown.start()
  }

  function startOver(event: MouseEvent<HTMLAnchorElement>) {
    clearStoredEmail()
    if (onStartOver) {
      event.preventDefault()
      onStartOver()
    }
  }

  const addressee = knownEmail ? <EmailText>{knownEmail}</EmailText> : "your email"

  return (
    <>
      {variant !== "expired" ? (
        <MailCheck aria-hidden="true" className="mb-4 size-5 text-muted-foreground" />
      ) : null}
      <AuthTitle ref={titleRef}>
        {variant === "sign-up"
          ? "Check your email"
          : variant === "sign-in"
            ? "Verify your email"
            : "This link has expired"}
      </AuthTitle>
      <AuthBody>
        {variant === "sign-up" ? (
          <>
            <p>We sent a link to {addressee}. Open it to finish creating your account.</p>
            <p>Don&apos;t see it? Check spam, or send it again.</p>
          </>
        ) : variant === "sign-in" ? (
          <>
            <p>We sent a new link to {addressee}. Open it to sign in.</p>
            <p>Don&apos;t see it? Check spam, or send it again.</p>
          </>
        ) : (
          <p>
            Verification links work once and expire after 1 hour. Enter your email and
            we&apos;ll send a new one.
          </p>
        )}
      </AuthBody>
      <FormAlert banner={banner} />
      <form noValidate onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        {showField ? (
          <EmailField
            value={fieldValue}
            onChange={(value) => {
              setTyped(value)
              if (fieldError) setFieldError(emailError(value))
            }}
            onBlur={() => {
              if (fieldValue.trim()) setFieldError(emailError(fieldValue))
            }}
            error={fieldError}
            inputRef={emailRef}
          />
        ) : null}
        <SubmitButton
          variant="outline"
          pending={pending}
          pendingLabel="Sending…"
          cooldown={cooldown.remaining}
          className={showField ? "mt-2" : undefined}
        >
          {variant === "expired" ? "Send a new link" : "Resend email"}
        </SubmitButton>
      </form>
      <p role="status" className="mt-2 text-center text-[12.5px] text-muted-foreground">
        {sent
          ? variant === "expired"
            ? "If that email needs verifying, a new link is on its way."
            : COPY.sent
          : null}
      </p>
      {variant === "sign-up" ? (
        <>
          <AuthFooter>
            Wrong email?{" "}
            <Link href="/sign-up" onClick={startOver} className={footerLinkClass}>
              Start over
            </Link>
          </AuthFooter>
          <AuthFooter className="mt-2">
            <Link href="/sign-in" className={footerLinkClass}>
              Back to sign in
            </Link>
          </AuthFooter>
        </>
      ) : (
        <AuthFooter>
          <Link href="/sign-in" className={footerLinkClass}>
            Back to sign in
          </Link>
        </AuthFooter>
      )}
    </>
  )
}
