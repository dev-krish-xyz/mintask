"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { MailCheck } from "lucide-react"

import { AuthBody, AuthSubtitle, AuthTitle, EmailText } from "@/components/auth/auth-shell"
import { SubmitButton } from "@/components/auth/buttons"
import { EmailField } from "@/components/auth/field"
import { FormAlert, type Banner } from "@/components/auth/form-alert"
import {
  COPY,
  emailError,
  failureCopy,
  runAuth,
  storeEmail,
  useCooldown,
  useStoredEmail,
} from "@/components/auth/form-utils"
import { authClient } from "@/lib/auth/client"

function requestReset(email: string) {
  return runAuth(() => authClient.requestPasswordReset({ email, redirectTo: "/reset-password" }))
}

export function ForgotPasswordForm() {
  const storedEmail = useStoredEmail()
  const [typed, setTyped] = useState<string | null>(null)
  const email = typed ?? storedEmail
  const [error, setError] = useState<string>()
  const [banner, setBanner] = useState<Banner | null>(null)
  const [pending, setPending] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [resent, setResent] = useState(false)
  const busy = useRef(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const selectEmail = useRef(false)
  const cooldown = useCooldown()

  useEffect(() => {
    if (sentTo) {
      titleRef.current?.focus()
    } else if (selectEmail.current) {
      selectEmail.current = false
      emailRef.current?.focus()
      emailRef.current?.select()
    }
  }, [sentTo])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const fieldError = emailError(email)
    setError(fieldError)
    setBanner(null)
    if (fieldError) return emailRef.current?.focus()

    busy.current = true
    setPending(true)
    const trimmed = email.trim()
    const failure = await requestReset(trimmed)
    busy.current = false
    setPending(false)
    // Never reveal whether the account exists: only transport problems show.
    if (failure && failure.kind !== "client") {
      setBanner({ tone: "error", message: failureCopy(failure) })
      return
    }
    storeEmail(trimmed)
    setResent(false)
    setSentTo(trimmed)
    cooldown.start()
  }

  async function onResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || !sentTo || cooldown.remaining > 0) return
    setBanner(null)
    setResent(false)
    busy.current = true
    setPending(true)
    const failure = await requestReset(sentTo)
    busy.current = false
    setPending(false)
    if (failure && failure.kind !== "client") {
      setBanner({ tone: "error", message: failureCopy(failure, COPY.emailRateLimited) })
      return
    }
    setResent(true)
    cooldown.start()
  }

  if (sentTo) {
    return (
      <>
        <MailCheck aria-hidden="true" className="mb-4 size-5 text-muted-foreground" />
        <AuthTitle ref={titleRef}>Check your email</AuthTitle>
        <AuthBody>
          <p>
            If there&apos;s a mintask account for <EmailText>{sentTo}</EmailText>, we sent it a
            link to reset the password.
          </p>
          <p>The link works once and expires in 1 hour.</p>
        </AuthBody>
        <FormAlert banner={banner} />
        <form noValidate onSubmit={onResend} className="mt-6">
          <SubmitButton
            variant="outline"
            pending={pending}
            pendingLabel="Sending…"
            cooldown={cooldown.remaining}
          >
            Send another link
          </SubmitButton>
        </form>
        <p role="status" className="mt-2 text-center text-[12.5px] text-muted-foreground">
          {resent ? COPY.sent : null}
        </p>
        <button
          type="button"
          onClick={() => {
            selectEmail.current = true
            setTyped(sentTo)
            setBanner(null)
            setSentTo(null)
          }}
          className="mx-auto mt-3 block rounded-sm text-center text-[13px] font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Use a different email
        </button>
      </>
    )
  }

  return (
    <>
      <AuthTitle>Reset your password</AuthTitle>
      <AuthSubtitle>
        Enter your email and we&apos;ll send you a link to choose a new password.
      </AuthSubtitle>
      <FormAlert banner={banner} />
      <form noValidate onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <EmailField
          value={email}
          onChange={(value) => {
            setTyped(value)
            if (error) setError(emailError(value))
          }}
          onBlur={() => {
            if (email.trim()) setError(emailError(email))
          }}
          error={error}
          autoFocus
          inputRef={emailRef}
        />
        <SubmitButton pending={pending} pendingLabel="Sending…" className="mt-2">
          Send reset link
        </SubmitButton>
      </form>
    </>
  )
}
