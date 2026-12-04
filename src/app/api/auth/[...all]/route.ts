import { toNextJsHandler } from "better-auth/next-js"

import { getAuth } from "@/lib/auth/server"

// getAuth() runs per request, so importing this route (for example during
// `next build`) never touches the database.
export const { GET, POST } = toNextJsHandler((request: Request) =>
  getAuth().handler(request)
)
