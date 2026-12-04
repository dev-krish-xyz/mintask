import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { BackToSignIn } from "@/components/auth/auth-shell"
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"
import { getSession } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Reset password · mintask",
}

export default async function ForgotPasswordPage() {
  if (await getSession()) redirect("/")

  return (
    <>
      <BackToSignIn />
      <ForgotPasswordForm />
    </>
  )
}
