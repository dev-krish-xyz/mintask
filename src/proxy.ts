import { clerkMiddleware } from "@clerk/nextjs/server"

export default clerkMiddleware()

// `/api/v1` is the Bearer-key API for agents and the `mt` CLI. It authenticates
// with mintask API keys in its route handlers, so Clerk never runs on it.
export const config = {
  matcher: [
    "/((?!_next|api/v1(?:/|$)|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api(?!/v1(?:/|$))|trpc)(.*)",
    "/__clerk/(.*)",
  ],
}
