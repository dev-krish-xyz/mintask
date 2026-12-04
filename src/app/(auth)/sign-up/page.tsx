import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { AuthFooter, AuthUnavailable, footerLinkClass } from "@/components/auth/auth-shell"
import { firstParam, redirectQuery, type SearchParams } from "@/components/auth/params"
import { SignUpForm } from "@/components/auth/sign-up-form"
import { safeRedirectPath } from "@/lib/auth/helpers"
import { authFeatures, getSession } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Create account · mintask",
}

export default async function SignUpPage({ searchParams }: { searchParams: SearchParams }) {
  if (await getSession()) redirect("/")

  const params = await searchParams
  const redirectTo = safeRedirectPath(firstParam(params.redirect))
  const features = await authFeatures()

  if (!features.signup) {
    return (
      <>
        <AuthUnavailable title="Sign-ups are closed">
          This mintask server isn&apos;t taking new accounts.
        </AuthUnavailable>
        <AuthFooter>
          Already have an account?{" "}
          <Link href={`/sign-in${redirectQuery(redirectTo)}`} className={footerLinkClass}>
            Sign in
          </Link>
        </AuthFooter>
      </>
    )
  }

  return (
    <SignUpForm
      redirectTo={redirectTo}
      showGoogle={features.google}
      verifyEmail={features.email}
    />
  )
}
