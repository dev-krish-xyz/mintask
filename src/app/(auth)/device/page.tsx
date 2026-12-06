import type { Metadata } from "next"

import { DeviceLogin, type DeviceView } from "@/components/auth/device-login"
import { firstParam, type SearchParams } from "@/components/auth/params"
import { requirePageUserId } from "@/lib/auth/session"
import { getCliLogin, normalizeLoginCode } from "@/lib/tickets/server/cli-login"

export const metadata: Metadata = {
  title: "Sign in to mt · mintask",
}

/*
 * Approval page for `mt login`. It sits in the (auth) group only for the card
 * layout: `/device` is not a public path in src/proxy.ts, and the page itself
 * requires a signed-in user, returning to this exact link after sign-in.
 */
export default async function DevicePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = firstParam((await searchParams).code)?.trim()
  const userId = await requirePageUserId(
    raw ? `/device?code=${encodeURIComponent(raw)}` : "/device"
  )

  // A missing or malformed code never reaches the lookup, so it does not
  // count toward the wrong-code limit.
  let view: DeviceView
  if (!raw) view = { state: "enter" }
  else if (!normalizeLoginCode(raw)) view = { state: "malformed" }
  else view = await getCliLogin(userId, raw)

  return <DeviceLogin key={raw ?? ""} code={raw ?? ""} initial={view} />
}
