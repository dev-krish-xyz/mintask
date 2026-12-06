"use server"

import { z } from "zod"

import { requireUserId, UnauthorizedError } from "@/lib/auth/session"
import {
  approveCliLogin,
  denyCliLogin,
  type CliLoginDecision,
} from "@/lib/tickets/server/cli-login"
import { safeErrorSummary } from "@/lib/tickets/server/errors"

export type DeviceDecisionResult =
  | CliLoginDecision
  | { state: "signed_out" }
  | { state: "error" }

const codeSchema = z.string().max(64)

async function decide(
  name: string,
  code: unknown,
  run: (userId: string, code: string) => Promise<CliLoginDecision>
): Promise<DeviceDecisionResult> {
  try {
    const userId = await requireUserId()
    return await run(userId, codeSchema.parse(code))
  } catch (error) {
    if (error instanceof UnauthorizedError) return { state: "signed_out" }
    if (error instanceof z.ZodError) return { state: "not_found" }
    // Messages can carry SQL params (code hashes), so only a summary is logged.
    console.error(`device ${name} failed: ${safeErrorSummary(error)}`)
    return { state: "error" }
  }
}

/** Approves the `mt login` waiting on `code`; `mt` gets its key at its next poll. */
export async function approveDeviceLogin(code: string) {
  return decide("approve", code, approveCliLogin)
}

/** Denies the `mt login` waiting on `code`. */
export async function denyDeviceLogin(code: string) {
  return decide("deny", code, denyCliLogin)
}
