import { neon, neonConfig } from "@neondatabase/serverless"
import { retryingFetch } from "../../src/db/retrying-fetch"

// Same network-blip retry as the app's shared client (src/db/index.ts).
neonConfig.fetchFunction = retryingFetch

/*
 * Safety net for killed runs: removes e2e projects, worker API keys, keys
 * seeded or issued for e2e machines, and e2e browser logins of the dev user
 * that are older than 10 minutes, so a run going on in parallel in another
 * terminal is never disturbed. Only rows carrying the e2e markers are
 * touched; projects cascade to their tickets and notes.
 */
export default async function globalSetup() {
  const url = process.env.DATABASE_URL
  const userId = process.env.DEV_AUTH_USER_ID?.trim()
  if (!url || !userId) {
    throw new Error("DATABASE_URL and DEV_AUTH_USER_ID must be set; run through `npm run test:e2e`.")
  }
  const sql = neon(url)
  await sql.transaction([
    sql`delete from projects where user_id = ${userId} and starts_with(name, '[e2e] ')
        and created_at < now() - interval '10 minutes'`,
    sql`delete from api_keys where user_id = ${userId} and starts_with(name, 'e2e worker ')
        and created_at < now() - interval '10 minutes'`,
    sql`delete from api_keys where user_id = ${userId}
        and (starts_with(name, '[e2e]') or starts_with(name, 'mt on [e2e]'))
        and created_at < now() - interval '10 minutes'`,
    // A login started by a test is never approved by anyone else, so any user's row may go.
    sql`delete from cli_logins where starts_with(machine_name, '[e2e]')
        and created_at < now() - interval '10 minutes'`,
  ])
}
