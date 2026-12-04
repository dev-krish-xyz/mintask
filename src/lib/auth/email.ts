import "server-only"

import { Resend } from "resend"

import { firstName } from "@/lib/auth/helpers"

// The three login emails from docs/design/auth-ui-spec.md section 12.
// Sent with Resend when RESEND_API_KEY and EMAIL_FROM are set. Without them,
// local development prints the subject, recipient and link to the server
// console. Anywhere else, email is off: no verification, no password reset
// (see emailEnabled).
//
// The send functions never throw: Better Auth runs them after the response
// (advanced.backgroundTasks), and a known email must look exactly like an
// unknown one. Failures log only the error name, never the address or link.

/** True only for local development, where printing links is acceptable. */
export function isLocalDevelopment() {
  return process.env.NODE_ENV !== "production" && !process.env.VERCEL
}

/** True when Resend is set up: RESEND_API_KEY and EMAIL_FROM are both set. */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)
}

/**
 * True when login emails can reach people: through Resend, or printed to the
 * console in local development. When false, email verification and password
 * reset are off.
 */
export function emailEnabled(): boolean {
  return emailConfigured() || isLocalDevelopment()
}

type EmailContent = {
  subject: string
  lines: string[]
  button: string
  url: string
}

let resendClient: Resend | null = null

function getResend(apiKey: string) {
  if (!resendClient) resendClient = new Resend(apiKey)
  return resendClient
}

function senderAddress(from: string) {
  return from.includes("<") ? from : `mintask <${from}>`
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function renderHtml({ lines, button, url }: EmailContent) {
  const href = escapeHtml(url)
  const paragraphs = lines
    .map(
      (line) =>
        `<p style="margin:0 0 12px;font-size:15px;line-height:22px;color:#1f2328;">${escapeHtml(line)}</p>`
    )
    .join("")

  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#f6f7f9;">
    <div style="max-width:480px;margin:0 auto;padding:32px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
      <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:28px 24px;">
        <p style="margin:0 0 20px;font-size:16px;font-weight:600;color:#111827;">mintask</p>
        ${paragraphs}
        <p style="margin:24px 0 16px;">
          <a href="${href}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:14px;font-weight:500;padding:10px 20px;border-radius:999px;">${escapeHtml(button)}</a>
        </p>
        <p style="margin:0;font-size:12px;line-height:18px;color:#6b7280;">Or open this link:<br /><a href="${href}" style="color:#6b7280;word-break:break-all;">${href}</a></p>
      </div>
    </div>
  </body>
</html>`
}

function renderText({ lines, button, url }: EmailContent) {
  return `${lines.join("\n\n")}\n\n${button}: ${url}\n`
}

/** Sends one email. Never throws; logs only the error name on failure. */
async function sendEmail(to: string, content: EmailContent): Promise<void> {
  try {
    const apiKey = process.env.RESEND_API_KEY
    const from = process.env.EMAIL_FROM

    if (!apiKey || !from) {
      if (isLocalDevelopment()) {
        // Local development only: no email provider, so print what would be sent.
        console.info(
          `[auth email, dev only] to=${to} subject="${content.subject}" link=${content.url}`
        )
      } else {
        console.error("[auth email] not sent: email is not configured")
      }
      return
    }

    // Resend reports failures in `error` rather than throwing.
    const { error } = await getResend(apiKey).emails.send({
      from: senderAddress(from),
      to,
      subject: content.subject,
      html: renderHtml(content),
      text: renderText(content),
    })
    if (error) console.error(`[auth email] send failed: ${error.name}`)
  } catch (error) {
    console.error(
      `[auth email] send failed: ${error instanceof Error ? error.name : "unknown"}`
    )
  }
}

export async function sendVerifyEmail(input: {
  to: string
  name: string
  url: string
}) {
  const first = firstName(input.name)
  await sendEmail(input.to, {
    subject: "Verify your email for mintask",
    lines: [
      first ? `Hi ${first},` : "Hi,",
      "Open the link below to finish creating your mintask account.",
      "It expires in 1 hour.",
      "If you didn't sign up, you can ignore this email.",
    ],
    button: "Verify email",
    url: input.url,
  })
}

export async function sendAlreadyRegisteredEmail(input: {
  to: string
  url: string
}) {
  await sendEmail(input.to, {
    subject: "You already have a mintask account",
    lines: [
      "Someone, hopefully you, tried to create a mintask account with this email.",
      "You already have one. Sign in, or reset your password if you've forgotten it.",
      "If this wasn't you, you can ignore this email.",
    ],
    button: "Sign in",
    url: input.url,
  })
}

export async function sendResetPasswordEmail(input: {
  to: string
  url: string
}) {
  await sendEmail(input.to, {
    subject: "Reset your mintask password",
    lines: [
      "Open the link below to choose a new password.",
      "It works once and expires in 1 hour.",
      "If you didn't ask for this, you can ignore this email. Your password won't change.",
    ],
    button: "Choose a new password",
    url: input.url,
  })
}
