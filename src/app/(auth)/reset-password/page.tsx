import type { Metadata } from "next"

import { firstParam, type SearchParams } from "@/components/auth/params"
import { ResetPasswordForm } from "@/components/auth/reset-password-form"

export const metadata: Metadata = {
  title: "Choose a new password · mintask",
}

// Reachable while signed in: a reset link can be opened from any session.
export default async function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  // Better Auth sends ?error=INVALID_TOKEN for a used or expired link. The
  // token goes to the form as a prop; the form then removes it from the URL.
  const linkError = Boolean(firstParam(params.error))
  const token = linkError ? null : (firstParam(params.token) ?? null)

  return <ResetPasswordForm token={token} linkError={linkError} />
}
