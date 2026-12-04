import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AuthUnavailable, BackToSignIn } from "@/components/auth/auth-shell"
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"
import { emailEnabled } from "@/lib/auth/email"
import { getSession } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Reset password · mintask",
}

export default async function ForgotPasswordPage() {
  if (await getSession()) redirect("/")

  return (
    <>
      <BackToSignIn />
      {emailEnabled() ? (
        <ForgotPasswordForm />
      ) : (
        <AuthUnavailable title="Password reset is off">
          This mintask server can&apos;t send email. Ask the person who runs it to reset your
          password.
        </AuthUnavailable>
      )}
    </>
  )
}
