#!/usr/bin/env node
// Admin command: create a login, or set the password of an existing one.
//
// Usage:
//   npx dotenv -e <env file> -- node scripts/set-password.mjs --email you@example.com [--name "Your Name"] [--user-id <existing id>] [--confirm-host=<db host>]
//
// Uses DATABASE_URL_UNPOOLED when set, else DATABASE_URL.
//
// Flags:
//   --email          The login email (stored lowercased).
//   --name           Display name for a new user. Defaults to the part of the
//                    email before "@".
//   --user-id        Create the user with this id (for example to own rows
//                    that already exist), or set the password of that user.
//                    Refused if a different user has that id or email.
//   --confirm-host=<hostname>
//                    Must match the database hostname the script prints
//                    first, so a write never hits the wrong database. Without
//                    it the script only shows what it would do.
//
// If a user with the email exists, its password login is set or replaced, its
// email is marked verified, and all its sessions are signed out. Otherwise a
// new user (email verified) and its password login are created. Each run is
// one transaction.
//
// The password is read from a hidden prompt, twice, and never printed or
// logged. The script refuses to run without a terminal.

import { neon } from "@neondatabase/serverless"
import { generateId } from "better-auth"
import { hashPassword } from "better-auth/crypto"

import {
  USAGE,
  applyPromptKeys,
  initialPromptState,
  parseArgs,
  passwordProblem,
  planSetPassword,
} from "./lib/set-password.mjs"

function fail(message) {
  console.error(`Error: ${message}`)
  process.exit(2)
}

/** Reads one line from the terminal without echoing it. */
function promptHidden(label) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin
    let state = initialPromptState()

    function finish(error) {
      stdin.off("data", onData)
      stdin.setRawMode(false)
      stdin.pause()
      process.stdout.write("\n")
      if (error) reject(error)
      else resolve(state.value)
    }

    function onData(chunk) {
      const next = applyPromptKeys(state, chunk)
      state = { value: next.value, escape: next.escape }
      if (next.result === "enter") finish()
      else if (next.result === "cancel") finish(new Error("cancelled"))
    }

    // Raw mode first, so nothing typed after the prompt appears is echoed.
    stdin.setEncoding("utf8")
    stdin.setRawMode(true)
    process.stdout.write(label)
    stdin.resume()
    stdin.on("data", onData)
  })
}

async function readNewPassword() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const password = await promptHidden("New password: ")
    const confirmation = await promptHidden("Type it again: ")
    const problem = passwordProblem(password, confirmation)
    if (!problem) return password
    console.log(problem)
  }
  fail("no valid password after 3 tries")
}

async function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    fail(`${error instanceof Error ? error.message : "invalid arguments"}\n${USAGE}`)
  }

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
  console.log(`Database host: ${host} (connection from ${urlVar})`)

  if (!process.stdin.isTTY) fail("run this in a terminal: the password is read from a hidden prompt")

  const sql = neon(process.env[urlVar])

  const [byEmail] = await sql`select id, email from auth_users where lower(email) = ${args.email}`
  const [byId] =
    args.userId === null ? [] : await sql`select id, email from auth_users where id = ${args.userId}`
  const plan = planSetPassword(args, { byEmail: byEmail ?? null, byId: byId ?? null }, generateId())

  if (plan.action === "refuse") fail(`${plan.reason} Nothing was written.`)
  if (plan.action === "update") {
    console.log(`Will set the password of user ${plan.userId} (${args.email}) and sign out its sessions.`)
  } else {
    console.log(`Will create user ${plan.user.id} (${plan.user.email}, name "${plan.user.name}") with a password.`)
  }

  if (args.confirmHost !== host) {
    fail(`this writes to ${host}. To confirm, re-run with --confirm-host=${host}`)
  }

  let password
  try {
    password = await readNewPassword()
  } catch {
    fail("cancelled, nothing was written")
  }
  const hash = await hashPassword(password)
  password = ""

  const accountId = generateId()
  if (plan.action === "update") {
    const userId = plan.userId
    const [, , , revoked] = await sql.transaction([
      sql`update auth_users set email_verified = true, updated_at = now() where id = ${userId}`,
      sql`update auth_accounts set password = ${hash}, updated_at = now()
          where user_id = ${userId} and provider_id = 'credential'`,
      sql`insert into auth_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at)
          select ${accountId}, ${userId}, 'credential', ${userId}, ${hash}, now(), now()
          where not exists (
            select 1 from auth_accounts where user_id = ${userId} and provider_id = 'credential'
          )`,
      sql`delete from auth_sessions where user_id = ${userId} returning id`,
    ])
    console.log(`Password set for user ${userId}. Signed out ${revoked.length} session(s).`)
  } else {
    const { user } = plan
    await sql.transaction([
      sql`insert into auth_users (id, name, email, email_verified, created_at, updated_at)
          values (${user.id}, ${user.name}, ${user.email}, true, now(), now())`,
      sql`insert into auth_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at)
          values (${accountId}, ${user.id}, 'credential', ${user.id}, ${hash}, now(), now())`,
    ])
    console.log(`Created user ${user.id} with a password. Sign in with ${user.email}.`)
  }
}

main().catch((error) => {
  // The database error message names the failed constraint; it never contains
  // the password or its hash.
  fail(`${error instanceof Error ? error.message : "unknown error"}. Nothing was written.`)
})
