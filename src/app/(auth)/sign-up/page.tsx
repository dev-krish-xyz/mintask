import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { firstParam, type SearchParams } from "@/components/auth/params"
import { SignUpForm } from "@/components/auth/sign-up-form"
import { safeRedirectPath } from "@/lib/auth/helpers"
import { getSession, shouldShowGoogle } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Create account · mintask",
}

export default async function SignUpPage({ searchParams }: { searchParams: SearchParams }) {
  if (await getSession()) redirect("/")

  const params = await searchParams
  const redirectTo = safeRedirectPath(firstParam(params.redirect))

  return <SignUpForm redirectTo={redirectTo} showGoogle={await shouldShowGoogle()} />
}
