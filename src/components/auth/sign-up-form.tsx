"use client"

import { useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { AuthFooter, AuthSubtitle, AuthTitle, footerLinkClass } from "@/components/auth/auth-shell"
import { GoogleButton, OrDivider, SubmitButton } from "@/components/auth/buttons"
import { authInputClass, describe, EmailField, Field } from "@/components/auth/field"
import { bannerLinkClass, FormAlert, type Banner } from "@/components/auth/form-alert"
import {
  COPY,
  emailError,
  failureCopy,
  nameError,
  newPasswordError,
  runAuth,
  storeEmail,
  storeRedirect,
} from "@/components/auth/form-utils"
import { redirectQuery } from "@/components/auth/params"
import { PasswordField } from "@/components/auth/password-field"
import { googleFailureBanner, startGoogle } from "@/components/auth/sign-in-form"
import { VerifyEmailView } from "@/components/auth/verify-email-view"
import { Input } from "@/components/ui/input"
import { authClient } from "@/lib/auth/client"

type Errors = { name?: string; email?: string; password?: string }

type SignUpFormProps = {
  redirectTo: string
  showGoogle: boolean
  /** True when new accounts verify their email first; false signs them straight in. */
  verifyEmail: boolean
}

export function SignUpForm({ redirectTo, showGoogle, verifyEmail }: SignUpFormProps) {
  const router = useRouter()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState<Errors>({})
  const [banner, setBanner] = useState<Banner | null>(null)
  const [pending, setPending] = useState<"email" | "google" | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const busy = useRef(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const next: Errors = {
      name: nameError(name),
      email: emailError(email),
      password: newPasswordError(password),
    }
    setErrors(next)
    setBanner(null)
    if (next.name) return nameRef.current?.focus()
    if (next.email) return emailRef.current?.focus()
    if (next.password) return passwordRef.current?.focus()

    busy.current = true
    setPending("email")
    const trimmed = email.trim()
    const failure = await runAuth(() =>
      authClient.signUp.email({
        name: name.trim(),
        email: trimmed,
        password,
        callbackURL: redirectTo,
      })
    )
    // Without email verification, Better Auth signs the new account in.
    if (!verifyEmail && !failure) {
      router.replace(redirectTo)
      router.refresh()
      return
    }
    busy.current = false
    setPending(null)

    if (!verifyEmail && failure?.code?.startsWith("USER_ALREADY_EXISTS")) {
      setBanner({
        tone: "error",
        message: (
          <>
            There&apos;s already an account with this email.{" "}
            <Link href={`/sign-in${redirectQuery(redirectTo)}`} className={bannerLinkClass}>
              Sign in
            </Link>{" "}
            instead.
          </>
        ),
      })
      return emailRef.current?.focus()
    }
    if (failure?.code === "EMAIL_PASSWORD_SIGN_UP_DISABLED") {
      setBanner({ tone: "error", message: "This mintask server isn't taking new accounts." })
      return
    }
    // An existing account gets the same screen as a new one (no enumeration).
    if (!failure || failure.code?.startsWith("USER_ALREADY_EXISTS")) {
      storeEmail(trimmed)
      storeRedirect(redirectTo)
      setPassword("")
      setSentTo(trimmed)
      return
    }
    if (failure.code === "INVALID_EMAIL") {
      setErrors({ email: COPY.emailInvalid })
      return emailRef.current?.focus()
    }
    if (failure.code === "PASSWORD_TOO_SHORT" || failure.code === "PASSWORD_TOO_LONG") {
      setErrors({ password: failure.code === "PASSWORD_TOO_SHORT" ? COPY.passwordShort : COPY.passwordLong })
      return passwordRef.current?.focus()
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

  if (sentTo) {
    return (
      <VerifyEmailView
        variant="sign-up"
        email={sentTo}
        justSent
        onStartOver={() => {
          setSentTo(null)
          setEmail("")
          setErrors({})
        }}
      />
    )
  }

  return (
    <>
      <AuthTitle>Create your account</AuthTitle>
      <AuthSubtitle>Plan each day in its own workspace.</AuthSubtitle>
      <FormAlert banner={banner} />
      <form noValidate onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        <Field id="name" label="Name" error={errors.name}>
          <Input
            ref={nameRef}
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            autoCapitalize="words"
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(event) => {
              const value = event.target.value
              setName(value)
              if (errors.name) setErrors((current) => ({ ...current, name: nameError(value) }))
            }}
            className={authInputClass}
            {...describe("name", { error: errors.name })}
          />
        </Field>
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
          inputRef={emailRef}
        />
        <PasswordField
          id="password"
          name="password"
          label="Password"
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          hint={COPY.passwordHint}
          value={password}
          onChange={(value) => {
            setPassword(value)
            if (errors.password)
              setErrors((current) => ({ ...current, password: newPasswordError(value) }))
          }}
          error={errors.password}
          inputRef={passwordRef}
        />
        <SubmitButton pending={pending === "email"} pendingLabel="Creating account…" className="mt-2">
          Create account
        </SubmitButton>
      </form>
      {showGoogle ? (
        <>
          <OrDivider />
          <GoogleButton pending={pending === "google"} onClick={onGoogle} />
        </>
      ) : null}
      <AuthFooter>
        Already have an account?{" "}
        <Link href={`/sign-in${redirectQuery(redirectTo)}`} className={footerLinkClass}>
          Sign in
        </Link>
      </AuthFooter>
    </>
  )
}
