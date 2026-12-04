import "server-only"

import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { createAuthMiddleware } from "better-auth/api"
import { hashPassword, verifyPassword } from "better-auth/crypto"
import { nextCookies } from "better-auth/next-js"
import { compare as bcryptCompare } from "bcryptjs"
import { sql } from "drizzle-orm"
import { after } from "next/server"

import { getDb } from "@/db"
import {
  authAccounts,
  authRateLimits,
  authSessions,
  authUsers,
  authVerifications,
} from "@/db/schema"
import {
  emailConfigError,
  isLocalDevelopment,
  sendAlreadyRegisteredEmail,
  sendResetPasswordEmail,
  sendVerifyEmail,
} from "@/lib/auth/email"
import {
  isBcryptHash,
  safeRedirectPath,
} from "@/lib/auth/helpers"

const ONE_HOUR = 60 * 60

const googleClientId = process.env.GOOGLE_CLIENT_ID
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET

/** True when Google sign-in is configured on this deployment. No DB access. */
export const googleEnabled = Boolean(googleClientId && googleClientSecret)

/** Absolute URL of an app page, for links in emails. */
function appUrl(path: string, request?: Request) {
  const origin =
    process.env.BETTER_AUTH_URL ?? (request ? new URL(request.url).origin : "")
  return new URL(path, origin).toString()
}

/**
 * Better Auth sends the person back to one callbackURL after a verification
 * link, with `?error=` added on failure. We always point it at /verify-email,
 * which shows the expired state on error and otherwise forwards to `next`
 * (signed in) or /sign-in?verified=1. The client's callbackURL, if any, is
 * kept as `next` after sanitizing.
 */
function verifyLink(url: string) {
  const link = new URL(url)
  const next = safeRedirectPath(link.searchParams.get("callbackURL"))
  link.searchParams.set(
    "callbackURL",
    `/verify-email?next=${encodeURIComponent(next)}`
  )
  return link.toString()
}

/**
 * Reset links always land on /reset-password: `?token=` when valid,
 * `?error=INVALID_TOKEN` when expired or used, whatever the client sent.
 */
function resetLink(url: string) {
  const link = new URL(url)
  link.searchParams.set("callbackURL", "/reset-password")
  return link.toString()
}

/** Whether the user id owns any row in a data table. */
/**
 * Deletes an unverified login that owns no data, in one statement, so a
 * squatter's pending sign-up cannot block the real owner. The conditions sit
 * in the delete itself: if the owner verifies (or gains data) a moment
 * earlier, nothing is deleted. Sessions and accounts go by foreign key cascade.
 */
async function deleteUnverifiedUserWithoutData(userId: string): Promise<boolean> {
  const result = await getDb().execute(sql`
    delete from auth_users u
    where u.id = ${userId}
      and u.email_verified = false
      and not exists (select 1 from workspaces where user_id = u.id)
      and not exists (select 1 from ideas where user_id = u.id)
      and not exists (select 1 from projects where user_id = u.id)
      and not exists (select 1 from tickets where user_id = u.id)
      and not exists (select 1 from api_keys where user_id = u.id)
    returning u.id
  `)
  return result.rows.length > 0
}

/**
 * Runs Better Auth's deferred work (the login emails) after the response is
 * sent, so a known email answers as fast as an unknown one. `after` throws
 * outside a request scope; the promise then just runs on its own.
 */
function runAfterResponse(promise: Promise<unknown>) {
  try {
    after(promise)
  } catch {
    promise.catch(() => {})
  }
}

function createAuth() {
  // Checked here rather than at module load, so builds work without these
  // and a misconfigured deployment fails at its first auth request.
  const configError = emailConfigError()
  if (configError) throw new Error(configError)

  const baseURL = process.env.BETTER_AUTH_URL
  // Outside local development, links and trusted origins must never come
  // from request headers.
  if (!baseURL && !isLocalDevelopment()) {
    throw new Error("Login is not configured: set BETTER_AUTH_URL")
  }

  return betterAuth({
    appName: "mintask",
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins: baseURL ? [new URL(baseURL).origin] : undefined,
    // Postgres paths in the Drizzle adapter never open a transaction, which
    // suits the neon-http driver (no interactive transactions).
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
        rateLimit: authRateLimits,
      },
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: ONE_HOUR,
      // Works for Google-only accounts too: resetting creates the password
      // login, so Mac app users (no Google there) can still get in.
      sendResetPassword: async ({ user, url }) => {
        await sendResetPasswordEmail({ to: user.email, url: resetLink(url) })
      },
      // Sign-up with a taken email gets the same reply as a new sign-up
      // (Better Auth does that when requireEmailVerification is on); the owner
      // gets this email instead of a verification link.
      onExistingUserSignUp: async ({ user }, request) => {
        await sendAlreadyRegisteredEmail({
          to: user.email,
          url: appUrl("/sign-in", request),
        })
      },
      password: {
        hash: hashPassword,
        // People imported from Clerk keep their bcrypt hash until their first
        // sign-in, when the hook below re-hashes it with Better Auth's scrypt.
        verify: async ({ hash, password }) => {
          if (isBcryptHash(hash)) {
            try {
              return await bcryptCompare(password, hash)
            } catch {
              return false
            }
          }
          return verifyPassword({ hash, password })
        },
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      // An unverified person who signs in with the right password gets a fresh
      // link (the spec's "Verify your email" screen).
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: ONE_HOUR,
      sendVerificationEmail: async ({ user, url }) => {
        await sendVerifyEmail({
          to: user.email,
          name: user.name,
          url: verifyLink(url),
        })
      },
    },
    socialProviders: googleEnabled
      ? {
          google: {
            clientId: googleClientId as string,
            clientSecret: googleClientSecret as string,
          },
        }
      : {},
    account: {
      accountLinking: {
        enabled: true,
        // Google proves the email, so it links to the existing account with
        // the same email.
        trustedProviders: ["google"],
        // Only link Google to an account whose email was verified here.
        // Otherwise someone could sign up with another person's address,
        // never verify it, and still own the account once that person signs
        // in with Google. This is Better Auth's default; pinned on purpose.
        requireLocalEmailVerified: true,
      },
    },
    // Reset and OAuth state tokens are stored as SHA-256 hashes, so a leaked
    // verification table does not hand out working links. Email verification
    // links are signed JWTs and never touch this table.
    verification: { storeIdentifier: "hashed" },
    session: {
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    rateLimit: {
      // In-memory counters do not survive across serverless instances.
      storage: "database",
      modelName: "rateLimit",
    },
    advanced: {
      // Vercel sets both to the client IP, replacing any client value.
      ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for", "x-forwarded-for"] },
      backgroundTasks: { handler: runAfterResponse },
    },
    // OAuth errors (for example a cancelled Google sign-in) land on /sign-in.
    onAPIError: { errorURL: "/sign-in" },
    hooks: {
      // An unverified account with no data does not block a new sign-up with
      // the same email: it is deleted, and the sign-up proceeds as new, so the
      // real owner gets their own verify link.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return
        const body = ctx.body as { email?: unknown } | undefined
        if (typeof body?.email !== "string" || !body.email) return
        try {
          const existing = await ctx.context.internalAdapter.findUserByEmail(
            body.email
          )
          if (!existing) return
          const { id, emailVerified } = existing.user
          // Cheap check first: verified accounts never need the delete.
          if (emailVerified) return
          if (!(await deleteUnverifiedUserWithoutData(id))) return
          // Reset tokens store the user id as their value; they now point at
          // a deleted user, so remove them too.
          await ctx.context.adapter.deleteMany({
            model: "verification",
            where: [{ field: "value", value: id }],
          })
        } catch (error) {
          // Fall back to the normal "already registered" path.
          ctx.context.logger.error(
            "Could not replace an unverified account",
            error instanceof Error ? error.name : "unknown"
          )
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email") return
        const userId = ctx.context.newSession?.user.id
        if (!userId) return
        try {
          const account =
            await ctx.context.internalAdapter.findCredentialAccount(userId)
          if (!account?.password || !isBcryptHash(account.password)) return
          const body = ctx.body as { password?: unknown } | undefined
          if (typeof body?.password !== "string") return
          await ctx.context.internalAdapter.updatePassword(
            userId,
            await hashPassword(body.password)
          )
        } catch (error) {
          // The sign-in already succeeded; the bcrypt hash still works next time.
          ctx.context.logger.error(
            "Could not re-hash an imported password",
            error instanceof Error ? error.name : "unknown"
          )
        }
      }),
    },
    // Must stay last: sets cookies from server actions that call auth.api.
    plugins: [nextCookies()],
  })
}

type Auth = ReturnType<typeof createAuth>

let cachedAuth: Auth | null = null

/**
 * The Better Auth instance, created on first use. Nothing touches the
 * database or checks production config at import time, so `next build`
 * works without DATABASE_URL.
 */
export function getAuth(): Auth {
  if (!cachedAuth) cachedAuth = createAuth()
  return cachedAuth
}

export type AuthSession = Auth["$Infer"]["Session"]
