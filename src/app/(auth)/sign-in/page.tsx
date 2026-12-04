import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { firstParam, redirectQuery, type SearchParams } from "@/components/auth/params"
import { SignInForm, type SignInNotice } from "@/components/auth/sign-in-form"
import { safeRedirectPath } from "@/lib/auth/helpers"
import { authFeatures, getSession } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Sign in · mintask",
}

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  if (await getSession()) redirect("/")

  const params = await searchParams
  const redirectTo = safeRedirectPath(firstParam(params.redirect))
  const features = await authFeatures()
  const showGoogle = features.google
  const error = firstParam(params.error)

  let notice: SignInNotice | null = null
  if (firstParam(params.reset) === "1") notice = "reset"
  else if (firstParam(params.verified) === "1") notice = "verified"
  else if (error && showGoogle) {
    // "account_not_linked": the email has an unverified password account.
    // Without email it cannot be verified or reset, so point to the password.
    // "signup_disabled": a Google account with no mintask account while
    // sign-ups are closed.
    notice =
      error === "account_not_linked"
        ? features.email
          ? "google-unlinked"
          : "google-unlinked-no-email"
        : error === "signup_disabled"
          ? "google-no-account"
          : "google-failed"
  }

  const hasOneTimeParams =
    params.reset !== undefined || params.verified !== undefined || params.error !== undefined

  return (
    <SignInForm
      redirectTo={redirectTo}
      showGoogle={showGoogle}
      showForgotPassword={features.email}
      showSignUp={features.signup}
      notice={notice}
      cleanUrl={hasOneTimeParams ? `/sign-in${redirectQuery(redirectTo)}` : null}
    />
  )
}
