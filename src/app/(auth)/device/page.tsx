import type { Metadata } from "next"

import { DeviceLogin } from "@/components/auth/device-login"
import { requirePageUserId } from "@/lib/auth/session"

export const metadata: Metadata = {
  title: "Sign in to mt · mintask",
}

/*
 * Approval page for `mt login`. It sits in the (auth) group only for the card
 * layout: `/device` is not a public path in src/proxy.ts, and the page itself
 * requires a signed-in user, returning here after sign-in.
 *
 * The page never reads a login code from the link (RFC 8628 section 5.4): the
 * user always types the code from their terminal, so someone who sends a link
 * cannot get their own login approved with one click. An old `?code=` link
 * just shows the empty code form.
 */
export default async function DevicePage() {
  await requirePageUserId("/device")
  return <DeviceLogin />
}
