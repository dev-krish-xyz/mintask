import { readBody } from "@/app/api/v1/_lib/handler"
import {
  cliLoginResponse,
  cliLoginStartSchema,
  startCliLogin,
} from "@/lib/tickets/server/cli-login"

/** Starts a browser login for `mt login`. No API key needed. */
export async function POST(request: Request) {
  return cliLoginResponse("/api/v1/cli-login", async () => {
    const input = await readBody(request, cliLoginStartSchema)
    return startCliLogin(input, {
      headers: request.headers,
      origin: new URL(request.url).origin,
    })
  })
}
