import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { firstParam, redirectQuery, type SearchParams } from "@/components/auth/params"
import { VerifyEmailView } from "@/components/auth/verify-email-view"
import { safeRedirectPath } from "@/lib/auth/helpers"
import { getSession } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Verify your email · mintask",
}

export default async function VerifyEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams

  // Better Auth appends ?error= when a verification link is used or expired.
  if (firstParam(params.error)) return <VerifyEmailView variant="expired" />

  // Every verification link lands here with ?next=. A good link has signed the
  // person in, so go straight on; otherwise ask them to sign in.
  const next = firstParam(params.next)
  if (next !== undefined) {
    const target = safeRedirectPath(next)
    if (await getSession()) redirect(target)
    const query = redirectQuery(target)
    redirect(`/sign-in?verified=1${query ? `&${query.slice(1)}` : ""}`)
  }

  return (
    <VerifyEmailView variant={firstParam(params.from) === "sign-in" ? "sign-in" : "sign-up"} />
  )
}
