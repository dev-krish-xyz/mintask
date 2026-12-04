"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import {
  AuthBody,
  AuthFooter,
  AuthSubtitle,
  AuthTitle,
  BackToSignIn,
  footerLinkClass,
} from "@/components/auth/auth-shell"
import { SubmitButton } from "@/components/auth/buttons"
import { FormAlert, type Banner } from "@/components/auth/form-alert"
import {
  COPY,
  failureCopy,
  newPasswordError,
  readResetToken,
  runAuth,
  storeResetToken,
} from "@/components/auth/form-utils"
import { PasswordField } from "@/components/auth/password-field"
import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth/client"

export function ResetPasswordForm({
  token: tokenFromUrl,
  linkError,
}: {
  token: string | null
  linkError: boolean
}) {
  const router = useRouter()
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string>()
  const [banner, setBanner] = useState<Banner | null>(null)
  const [pending, setPending] = useState(false)
  const [token, setToken] = useState(tokenFromUrl)
  const [expired, setExpired] = useState(linkError)
  // With no token in the URL and no link error, this is probably a reload
  // after the URL was cleaned: look in this tab's storage before deciding.
  const [restoring, setRestoring] = useState(!tokenFromUrl && !linkError)
  const busy = useRef(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  // The token arrives as a prop, so drop it from the address bar (no
  // navigation) to keep it out of history, bookmarks and shared screenshots.
  useEffect(() => {
    if (linkError) {
      storeResetToken(null)
      return
    }
    if (tokenFromUrl) {
      storeResetToken(tokenFromUrl)
      const url = new URL(window.location.href)
      url.searchParams.delete("token")
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`)
      return
    }
    const stored = readResetToken()
    // Storage is outside React, so it can only be read after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stored) setToken(stored)
    else setExpired(true)
    setRestoring(false)
  }, [linkError, tokenFromUrl])

  useEffect(() => {
    if (expired) titleRef.current?.focus()
  }, [expired])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || !token) return
    const fieldError = newPasswordError(password)
    setError(fieldError)
    setBanner(null)
    if (fieldError) return passwordRef.current?.focus()

    busy.current = true
    setPending(true)
    const failure = await runAuth(() => authClient.resetPassword({ newPassword: password, token }))
    if (!failure) {
      storeResetToken(null)
      router.replace("/sign-in?reset=1")
      return
    }
    busy.current = false
    setPending(false)
    if (failure.code === "INVALID_TOKEN") {
      storeResetToken(null)
      setExpired(true)
      return
    }
    if (failure.code === "PASSWORD_TOO_SHORT" || failure.code === "PASSWORD_TOO_LONG") {
      setError(failure.code === "PASSWORD_TOO_SHORT" ? COPY.passwordShort : COPY.passwordLong)
      return passwordRef.current?.focus()
    }
    setBanner({ tone: "error", message: failureCopy(failure) })
  }

  if (restoring) return null

  if (expired) {
    return (
      <>
        <AuthTitle ref={titleRef}>This link has expired</AuthTitle>
        <AuthBody>
          <p>
            Reset links work once and expire after 1 hour. Ask for a new one and use the latest
            email.
          </p>
        </AuthBody>
        <Button asChild className="mt-6 h-11 w-full rounded-full text-sm font-medium sm:h-10">
          <Link href="/forgot-password">Send a new link</Link>
        </Button>
        <AuthFooter>
          <Link href="/sign-in" className={footerLinkClass}>
            Back to sign in
          </Link>
        </AuthFooter>
      </>
    )
  }

  return (
    <>
      <BackToSignIn />
      <AuthTitle>Choose a new password</AuthTitle>
      <AuthSubtitle>You&apos;ll use it the next time you sign in.</AuthSubtitle>
      <FormAlert banner={banner} />
      <form noValidate onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <PasswordField
          id="new-password"
          name="new-password"
          label="New password"
          autoComplete="new-password"
          autoFocus
          minLength={8}
          maxLength={128}
          hint={COPY.passwordHint}
          value={password}
          onChange={(value) => {
            setPassword(value)
            if (error) setError(newPasswordError(value))
          }}
          error={error}
          inputRef={passwordRef}
        />
        <SubmitButton pending={pending} pendingLabel="Updating…" className="mt-2">
          Update password
        </SubmitButton>
      </form>
    </>
  )
}
