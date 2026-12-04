#!/usr/bin/env node
// One-off import of Clerk users into the Better Auth login tables.
//
// Each person in the Clerk export becomes an auth_users row whose id is their
// Clerk id, so every user_id in workspaces, ideas, projects, tickets and
// api_keys keeps pointing at them and no data row changes. People with a bcrypt
// password hash also get a "credential" auth_accounts row carrying that hash.
// Google logins are not imported: Google links itself on first sign-in by
// verified email.
//
// Usage:
//   npx dotenv -e <env file> -- node scripts/import-clerk-users.mjs <path-to-csv> [--apply --confirm-host=<hostname>] [--allow-no-data]
//
// Env files:
//   .env.development.local  targets the auth-dev Neon branch (use this first).
//   .env.local              targets PRODUCTION. Only with explicit approval.
//
// Uses DATABASE_URL_UNPOOLED when set, else DATABASE_URL.
//
// Flags:
//   (none)           Dry run: prints the plan as counts, writes nothing.
//   --apply          Writes the users. Each user and their account are
//                    written in one transaction. Requires --confirm-host.
//   --confirm-host=<hostname>
//                    Must match the database hostname the script prints
//                    first, so an apply never hits the wrong database.
//   --allow-no-data  Also import Clerk ids that own no rows in any data table
//                    (skipped by default).
//
// Safe to re-run: users already imported with the same id and email are
// skipped. A user whose id or email already exists with a different email or
// id is a conflict: it is left alone, and the script exits non-zero.
//
// Output is counts only. Emails, names and hashes are never printed; conflicts
// show only the first 8 characters of the Clerk id.

import { readFile } from "node:fs/promises"
import { randomUUID } from "node:crypto"

import { neon } from "@neondatabase/serverless"

import { buildImportPlan, idPrefix, readClerkCsv } from "./lib/clerk-import.mjs"

const DATA_TABLES = ["workspaces", "ideas", "projects", "tickets", "api_keys"]
const CHUNK = 500

function fail(message) {
  console.error(`Error: ${message}`)
  process.exit(2)
}

function parseArgs(argv) {
  const args = { csvPath: null, apply: false, allowNoData: false, confirmHost: null }
  for (const arg of argv) {
    if (arg === "--apply") args.apply = true
    else if (arg === "--allow-no-data") args.allowNoData = true
    else if (arg.startsWith("--confirm-host=")) args.confirmHost = arg.slice("--confirm-host=".length)
    else if (arg.startsWith("--")) fail(`unknown flag ${arg}`)
    else if (args.csvPath === null) args.csvPath = arg
    else fail("only one CSV path is accepted")
  }
  if (args.csvPath === null) {
    fail(
      "usage: node scripts/import-clerk-users.mjs <path-to-csv> [--apply --confirm-host=<hostname>] [--allow-no-data]"
    )
  }
  return args
}

function chunks(list) {
  const out = []
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK))
  return out
}

async function loadExistingUsers(sql, ids, emails) {
  const existingById = new Map()
  const existingByEmail = new Map()
  for (const idChunk of chunks(ids)) {
    const rows = await sql.query(
      "select id, lower(email) as email from auth_users where id = any($1::text[])",
      [idChunk]
    )
    for (const row of rows) {
      existingById.set(row.id, row.email)
      existingByEmail.set(row.email, row.id)
    }
  }
  for (const emailChunk of chunks(emails)) {
    const rows = await sql.query(
      "select id, lower(email) as email from auth_users where lower(email) = any($1::text[])",
      [emailChunk]
    )
    for (const row of rows) existingByEmail.set(row.email, row.id)
  }
  return { existingById, existingByEmail }
}

async function loadIdsWithData(sql, ids) {
  const idsWithData = new Set()
  const union = DATA_TABLES.map(
    (table) => `select distinct user_id from ${table} where user_id = any($1::text[])`
  ).join(" union ")
  for (const idChunk of chunks(ids)) {
    const rows = await sql.query(union, [idChunk])
    for (const row of rows) idsWithData.add(row.user_id)
  }
  return idsWithData
}

async function writeUser(sql, plan) {
  const now = new Date()
  const { user, account } = plan
  const queries = [
    sql.query(
      `insert into auth_users (id, name, email, email_verified, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $5)`,
      [user.id, user.name, user.email, user.emailVerified, now]
    ),
  ]
  if (account) {
    queries.push(
      sql.query(
        `insert into auth_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $6)`,
        [randomUUID(), account.accountId, account.providerId, account.userId, account.password, now]
      )
    )
  }
  await sql.transaction(queries)
}

function printCounts(counts) {
  const lines = [
    ["Total rows", counts.totalRows],
    ["Invalid rows (no id or email)", counts.invalid],
    ["To create", counts.toCreate],
    ["  with password (bcrypt)", counts.withPassword],
    ["  needs Forgot password (other hasher)", counts.needsForgotPassword],
    ["  no password (Google or passwordless)", counts.noPassword],
    ["  unverified email", counts.unverifiedEmail],
    ["Already imported", counts.alreadyImported],
    ["No data, skipped", counts.noDataSkipped],
    ["Conflicts", counts.conflicts],
  ]
  for (const [label, value] of lines) console.log(`${label.padEnd(40)} ${value}`)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))

  const urlVar = process.env.DATABASE_URL_UNPOOLED
    ? "DATABASE_URL_UNPOOLED"
    : process.env.DATABASE_URL
      ? "DATABASE_URL"
      : null
  if (urlVar === null) fail("set DATABASE_URL_UNPOOLED or DATABASE_URL (load an env file with dotenv)")

  // Hostname only: the URL also carries the user and password.
  let host
  try {
    host = new URL(process.env[urlVar]).hostname
  } catch {
    fail(`${urlVar} is not a valid URL`)
  }
  console.log(`Database host: ${host}`)
  if (args.apply && args.confirmHost !== host) {
    fail(
      `--apply writes to ${host}. To confirm, re-run with --confirm-host=${host}`
    )
  }

  let rows
  try {
    rows = readClerkCsv(await readFile(args.csvPath, "utf8"))
  } catch (error) {
    fail(error instanceof Error ? error.message : "could not read the CSV")
  }

  const sql = neon(process.env[urlVar])

  const ids = [...new Set(rows.map((row) => (row.id ?? "").trim()).filter(Boolean))]
  const emails = [
    ...new Set(
      rows.map((row) => (row.primary_email_address ?? "").trim().toLowerCase()).filter(Boolean)
    ),
  ]
  const { existingById, existingByEmail } = await loadExistingUsers(sql, ids, emails)
  const idsWithData = await loadIdsWithData(sql, ids)

  const { items, counts, conflictIds } = buildImportPlan(rows, {
    existingById,
    existingByEmail,
    idsWithData,
    allowNoData: args.allowNoData,
  })

  console.log(`Mode: ${args.apply ? "APPLY" : "dry run"} (connection from ${urlVar})`)
  printCounts(counts)
  if (conflictIds.length > 0) console.log(`Conflicting ids: ${conflictIds.join(", ")}`)

  let failed = 0
  if (args.apply) {
    let created = 0
    for (const item of items) {
      if (item.status !== "create") continue
      try {
        await writeUser(sql, item.plan)
        created += 1
      } catch (error) {
        failed += 1
        // Only the error code: messages and details can contain row values.
        const code = error && typeof error === "object" && "code" in error ? error.code : "unknown"
        console.error(`Write failed for ${idPrefix(item.plan.user.id)} (code ${code})`)
      }
    }
    console.log(`Created ${created}, failed ${failed}`)
  } else {
    console.log("Dry run: nothing written. Re-run with --apply to write.")
  }

  if (counts.conflicts > 0 || failed > 0) process.exit(1)
}

main().catch((error) => {
  const code = error && typeof error === "object" && "code" in error ? error.code : "unknown"
  console.error(`Import aborted (code ${code})`)
  process.exit(1)
})
