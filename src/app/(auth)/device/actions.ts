"use server"

import { z } from "zod"

import { requireUserId, UnauthorizedError } from "@/lib/auth/session"
import {
  approveCliLogin,
  denyCliLogin,
  getCliLogin,
  normalizeLoginCode,
  type CliLoginDecision,
  type CliLoginView,
} from "@/lib/tickets/server/cli-login"
import { safeErrorSummary } from "@/lib/tickets/server/errors"

type Failure = { state: "signed_out" } | { state: "error" }

export type DeviceLookupResult = CliLoginView | { state: "malformed" } | Failure
export type DeviceDecisionResult = CliLoginDecision | Failure

const codeSchema = z.string().max(64)

async function run<T>(
  name: string,
  code: unknown,
  invalid: T,
  action: (userId: string, code: string) => Promise<T>
): Promise<T | Failure> {
  try {
    const userId = await requireUserId()
    const parsed = codeSchema.safeParse(code)
    if (!parsed.success) return invalid
    return await action(userId, parsed.data)
  } catch (error) {
    if (error instanceof UnauthorizedError) return { state: "signed_out" }
    // Messages can carry SQL params (code hashes), so only a summary is logged.
    console.error(`device ${name} failed: ${safeErrorSummary(error)}`)
    return { state: "error" }
  }
}

/**
 * Looks up the login for a code typed on /device. The page keeps the result
 * in its own state, so no link can open the confirm step directly. A code
 * that cannot be a login code is `malformed` and does not count as a wrong
 * try; any other unknown code counts toward the per-user limit.
 */
export async function lookupDeviceLogin(code: string): Promise<DeviceLookupResult> {
  return run<DeviceLookupResult>("lookup", code, { state: "malformed" }, (userId, typed) =>
    normalizeLoginCode(typed) ? getCliLogin(userId, typed) : Promise.resolve({ state: "malformed" })
  )
}

/** Approves the `mt login` waiting on `code`; `mt` gets its key at its next poll. */
export async function approveDeviceLogin(code: string): Promise<DeviceDecisionResult> {
  return run<DeviceDecisionResult>("approve", code, { state: "not_found" }, approveCliLogin)
}

/** Denies the `mt login` waiting on `code`. */
export async function denyDeviceLogin(code: string): Promise<DeviceDecisionResult> {
  return run<DeviceDecisionResult>("deny", code, { state: "not_found" }, denyCliLogin)
}
