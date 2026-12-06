import { NextResponse, type NextRequest } from "next/server"
import { getSessionCookie } from "better-auth/cookies"

import { devBypassUserId } from "@/lib/auth/dev-bypass"
import { legacyTicketsRedirect } from "@/lib/tickets/project-routes"

// Optimistic check only: it looks for a session cookie, it does not validate
// it. Every page and server action still checks the session itself
// (src/lib/auth/session.ts).

const PUBLIC_PATHS = [
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
]

function isPublic(pathname: string) {
  if (pathname === "/api" || pathname.startsWith("/api/")) return true
  return PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  )
}

export default function proxy(request: NextRequest) {
  // Only page navigations. Server action POSTs reject on their own.
  if (request.method !== "GET" && request.method !== "HEAD") {
    return NextResponse.next()
  }

  const { pathname, search } = request.nextUrl

  // Old `/tickets` links move first, so a signed-out visitor's sign-in
  // returns to the new address. The raw query from `request.url`, since
  // `nextUrl` re-encodes it (`todo,done` would become `todo%2Cdone`).
  const moved = legacyTicketsRedirect(pathname, new URL(request.url).search)
  if (moved) return NextResponse.redirect(new URL(moved, request.url), 308)

  if (isPublic(pathname) || getSessionCookie(request) || devBypassUserId()) {
    return NextResponse.next()
  }

  const signIn = new URL("/sign-in", request.url)
  signIn.searchParams.set("redirect", `${pathname}${search}`)
  return NextResponse.redirect(signIn)
}

// `/api/v1` is the Bearer-key API for agents and the `mt` CLI. It authenticates
// with mintask API keys in its route handlers, so the proxy never runs on it.
export const config = {
  matcher: [
    "/((?!_next|api/v1(?:/|$)|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api(?!/v1(?:/|$))|trpc)(.*)",
  ],
}
