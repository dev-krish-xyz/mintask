import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { firstParam, redirectQuery, type SearchParams } from "@/components/auth/params"
import { SignInForm, type SignInNotice } from "@/components/auth/sign-in-form"
import { safeRedirectPath } from "@/lib/auth/helpers"
import { getSession, shouldShowGoogle } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Sign in · mintask",
}

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  if (await getSession()) redirect("/")

  const params = await searchParams
  const redirectTo = safeRedirectPath(firstParam(params.redirect))
  const showGoogle = await shouldShowGoogle()
  const error = firstParam(params.error)

  let notice: SignInNotice | null = null
  if (firstParam(params.reset) === "1") notice = "reset"
  else if (firstParam(params.verified) === "1") notice = "verified"
  else if (error && showGoogle) {
    notice = error === "account_not_linked" ? "google-unlinked" : "google-failed"
  }

  const hasOneTimeParams =
    params.reset !== undefined || params.verified !== undefined || params.error !== undefined

  return (
    <SignInForm
      redirectTo={redirectTo}
      showGoogle={showGoogle}
      notice={notice}
      cleanUrl={hasOneTimeParams ? `/sign-in${redirectQuery(redirectTo)}` : null}
    />
  )
}
