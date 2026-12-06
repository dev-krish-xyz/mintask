import { neon, neonConfig } from "@neondatabase/serverless"
import { drizzle } from "drizzle-orm/neon-http"

import { retryingFetch } from "@/db/retrying-fetch"
import * as schema from "@/db/schema"

function createDb() {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error("DATABASE_URL is not set")
  }

  // Retries brief network failures that can never apply a write twice.
  neonConfig.fetchFunction = retryingFetch
  return drizzle(neon(url), { schema })
}

let cached: ReturnType<typeof createDb> | null = null

export function getDb() {
  if (!cached) cached = createDb()
  return cached
}
