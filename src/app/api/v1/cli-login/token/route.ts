import { readBody } from "@/app/api/v1/_lib/handler"
import {
  cliLoginPollSchema,
  cliLoginResponse,
  pollCliLogin,
} from "@/lib/tickets/server/cli-login"

/**
 * Polls a browser login with its device secret. No API key needed. Returns
 * the new API key once, at the first poll after approval.
 */
export async function POST(request: Request) {
  return cliLoginResponse("/api/v1/cli-login/token", async () => {
    const { device_secret } = await readBody(request, cliLoginPollSchema)
    return pollCliLogin(device_secret)
  })
}
