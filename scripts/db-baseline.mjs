#!/usr/bin/env node
// One-time step for a database whose tables were created with the old
// `drizzle-kit push`: marks the baseline migration as already applied, so
// `npm run db:migrate` only runs the migrations that came after it.
//
// Usage:
//   npx dotenv -e <env file> -- node scripts/db-baseline.mjs [--confirm-host=<db host>]
//
// Uses DATABASE_URL_UNPOOLED when set, else DATABASE_URL.
//
// Flags:
//   --confirm-host=<hostname>
//                    Must match the database hostname the script prints
//                    first, so a write never hits the wrong database. Without
//                    it the script only shows what it would do.
//
// The script first checks that the database has every table, column,
// constraint and index of the baseline (drizzle/meta/0000_snapshot.json). If
// anything is missing it prints what and writes nothing: bring the database
// up to date first. Extra tables, columns, constraints and indexes are only
// reported as warnings.
//
// On a database that already records migrations it does nothing. On an empty
// database it does nothing either: run `npm run db:migrate` there instead.
//
// The write is one transaction: create the `drizzle` schema and the
// `drizzle.__drizzle_migrations` table the same way drizzle-orm's migrator
// does, then insert the row for the first journal entry (sha256 of its SQL
// file, created_at = the entry's `when`).

import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"

import { neon } from "@neondatabase/serverless"

const USAGE =
  "Usage: npx dotenv -e <env file> -- node scripts/db-baseline.mjs [--confirm-host=<db host>]"

const MIGRATIONS_DIR = fileURLToPath(new URL("../drizzle/", import.meta.url))

// Same statements as drizzle-orm's pg migrator (pg-core/dialect.js).
const CREATE_SCHEMA = 'CREATE SCHEMA IF NOT EXISTS "drizzle"'
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
  id SERIAL PRIMARY KEY,
  hash text NOT NULL,
  created_at bigint
)`

function fail(message) {
  console.error(`Error: ${message}`)
  process.exit(2)
}

export function parseArgs(argv) {
  let confirmHost = null
  for (const arg of argv) {
    if (arg.startsWith("--confirm-host=")) confirmHost = arg.slice("--confirm-host=".length)
    else throw new Error(`unknown argument "${arg}"`)
  }
  return { confirmHost }
}

/** The first journal entry, its migration hash and the baseline snapshot. */
export function readBaseline(dir = MIGRATIONS_DIR) {
  const journal = JSON.parse(readFileSync(`${dir}meta/_journal.json`, "utf8"))
  const entry = journal.entries[0]
  if (!entry) throw new Error("drizzle/meta/_journal.json has no entries")
  // drizzle-orm hashes the file text exactly as read (migrator.js).
  const sqlText = readFileSync(`${dir}${entry.tag}.sql`).toString()
  const hash = createHash("sha256").update(sqlText).digest("hex")
  const snapshot = JSON.parse(
    readFileSync(`${dir}meta/${String(entry.idx).padStart(4, "0")}_snapshot.json`, "utf8")
  )
  return { tag: entry.tag, createdAt: entry.when, hash, snapshot }
}

/** Every object the snapshot expects, keyed so it can be compared with the live database. */
function expectedObjects(snapshot) {
  const tables = new Set()
  const columns = new Map() // "table.column" -> { type, notNull }
  const constraints = new Map() // "table.name" -> { type, columns }
  const indexes = new Set() // "table.name"

  for (const table of Object.values(snapshot.tables)) {
    if ((table.schema || "public") !== "public") continue
    const t = table.name
    tables.add(t)
    const pkColumns = []
    for (const column of Object.values(table.columns)) {
      columns.set(`${t}.${column.name}`, { type: column.type, notNull: column.notNull })
      if (column.primaryKey) pkColumns.push(column.name)
    }
    // A column-level primary key gets Postgres's default name.
    if (pkColumns.length > 0) constraints.set(`${t}.${t}_pkey`, { type: "p", columns: pkColumns })
    for (const pk of Object.values(table.compositePrimaryKeys)) {
      constraints.set(`${t}.${pk.name}`, { type: "p", columns: pk.columns })
    }
    for (const unique of Object.values(table.uniqueConstraints)) {
      constraints.set(`${t}.${unique.name}`, { type: "u", columns: unique.columns })
    }
    for (const check of Object.values(table.checkConstraints)) {
      constraints.set(`${t}.${check.name}`, { type: "c", columns: null })
    }
    for (const fk of Object.values(table.foreignKeys)) {
      constraints.set(`${t}.${fk.name}`, { type: "f", columns: fk.columnsFrom, references: fk.tableTo })
    }
    for (const index of Object.values(table.indexes)) indexes.add(`${t}.${index.name}`)
  }
  return { tables, columns, constraints, indexes }
}

const CONSTRAINT_KINDS = { p: "primary key", u: "unique constraint", c: "check constraint", f: "foreign key" }

/**
 * Reads the public schema from pg_catalog. Constraint columns come from
 * conkey in key order, not from information_schema (which loses the order of
 * multi-column unique constraints).
 */
async function liveObjects(db) {
  const tableRows = await db.query(
    `select c.relname as table
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')`
  )
  const columnRows = await db.query(
    `select c.relname as table, a.attname as column,
            format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as not_null
       from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped`
  )
  const constraintRows = await db.query(
    `select c.relname as table, con.conname as name, con.contype as type,
            array(select a.attname
                    from unnest(con.conkey) with ordinality as k(attnum, ord)
                    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
                   order by k.ord)::text[] as columns,
            ref.relname as references
       from pg_constraint con
       join pg_class c on c.oid = con.conrelid
       join pg_namespace n on n.oid = c.relnamespace
       left join pg_class ref on ref.oid = con.confrelid
      where n.nspname = 'public' and con.contype in ('p', 'u', 'c', 'f')`
  )
  const indexRows = await db.query(
    `select t.relname as table, i.relname as name
       from pg_index x
       join pg_class i on i.oid = x.indexrelid
       join pg_class t on t.oid = x.indrelid
       join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'`
  )
  return {
    tables: new Set(tableRows.map((r) => r.table)),
    columns: new Map(columnRows.map((r) => [`${r.table}.${r.column}`, { type: r.type, notNull: r.not_null }])),
    constraints: new Map(
      constraintRows.map((r) => [
        `${r.table}.${r.name}`,
        { type: r.type, columns: r.columns, references: r.references },
      ])
    ),
    indexes: new Set(indexRows.map((r) => `${r.table}.${r.name}`)),
  }
}

/** Compares the live schema with the snapshot. Returns what is missing or different, and what is extra. */
export function compareSchema(expected, live) {
  const missing = []
  const extra = []

  for (const t of expected.tables) if (!live.tables.has(t)) missing.push(`table ${t}`)
  for (const [key, want] of expected.columns) {
    const table = key.split(".")[0]
    if (!live.tables.has(table)) continue
    const have = live.columns.get(key)
    if (!have) missing.push(`column ${key}`)
    else if (have.type !== want.type) missing.push(`column ${key} has type ${have.type}, expected ${want.type}`)
    else if (have.notNull !== want.notNull) {
      missing.push(`column ${key} is ${have.notNull ? "not null" : "nullable"}, expected ${want.notNull ? "not null" : "nullable"}`)
    }
  }
  for (const [key, want] of expected.constraints) {
    const table = key.split(".")[0]
    if (!live.tables.has(table)) continue
    const kind = CONSTRAINT_KINDS[want.type]
    const have = live.constraints.get(key)
    if (!have) missing.push(`${kind} ${key}`)
    else if (have.type !== want.type) missing.push(`${kind} ${key} is a ${CONSTRAINT_KINDS[have.type]}`)
    else if (want.columns && have.columns.join(",") !== want.columns.join(",")) {
      missing.push(`${kind} ${key} is on (${have.columns.join(", ")}), expected (${want.columns.join(", ")})`)
    } else if (want.references && have.references !== want.references) {
      missing.push(`${kind} ${key} references ${have.references}, expected ${want.references}`)
    }
  }
  for (const key of expected.indexes) {
    const table = key.split(".")[0]
    if (live.tables.has(table) && !live.indexes.has(key)) missing.push(`index ${key}`)
  }

  for (const t of live.tables) if (!expected.tables.has(t)) extra.push(`table ${t}`)
  for (const key of live.columns.keys()) {
    if (expected.tables.has(key.split(".")[0]) && !expected.columns.has(key)) extra.push(`column ${key}`)
  }
  for (const [key, have] of live.constraints) {
    if (expected.tables.has(key.split(".")[0]) && !expected.constraints.has(key)) {
      extra.push(`${CONSTRAINT_KINDS[have.type]} ${key}`)
    }
  }
  for (const key of live.indexes) {
    // Primary key and unique constraints bring an index of the same name.
    if (expected.tables.has(key.split(".")[0]) && !expected.indexes.has(key) && !live.constraints.has(key)) {
      extra.push(`index ${key}`)
    }
  }
  return { missing, extra }
}

/**
 * The whole check-and-mark flow against a database.
 * `db.query(text, params)` returns rows; `db.transaction([[text, params], ...])`
 * runs the statements in one transaction. Returns the process exit code.
 */
export async function runBaseline(db, { host, confirmHost, baseline = readBaseline() }) {
  const [{ exists }] = await db.query(
    `select to_regclass('drizzle.__drizzle_migrations') is not null as exists`
  )
  if (exists) {
    const [{ count }] = await db.query(`select count(*)::int as count from "drizzle"."__drizzle_migrations"`)
    if (count > 0) {
      console.log(`This database already records ${count} migration(s). Nothing to do: use npm run db:migrate.`)
      return 0
    }
  }

  const expected = expectedObjects(baseline.snapshot)
  const live = await liveObjects(db)
  if (![...expected.tables].some((t) => live.tables.has(t))) {
    console.log("This is a fresh database with none of the mintask tables. Nothing was written.")
    console.log("Create the tables with npm run db:migrate instead.")
    return 1
  }

  const { missing, extra } = compareSchema(expected, live)
  for (const item of extra) console.log(`Warning: not in the baseline: ${item}`)
  if (missing.length > 0) {
    console.log(`The database does not match the baseline ${baseline.tag}:`)
    for (const item of missing) console.log(`  missing or different: ${item}`)
    console.log("Nothing was written. Bring the database up to date with the baseline first:")
    console.log("run drizzle-kit push once against this database (see Upgrading in the README),")
    console.log('and at any truncate question choose "No, add the constraint without truncating the table".')
    return 1
  }
  console.log(`The database matches the baseline ${baseline.tag}.`)
  console.log(
    `Will record ${baseline.tag} as applied in drizzle.__drizzle_migrations ` +
      `(hash ${baseline.hash}, created_at ${baseline.createdAt}).`
  )

  if (confirmHost !== host) {
    console.log(`Nothing was written. To write to ${host}, re-run with --confirm-host=${host}`)
    return 0
  }

  await db.transaction([
    [CREATE_SCHEMA, []],
    [CREATE_TABLE, []],
    [
      `insert into "drizzle"."__drizzle_migrations" ("hash", "created_at")
       select $1, $2 where not exists (select 1 from "drizzle"."__drizzle_migrations")`,
      [baseline.hash, baseline.createdAt],
    ],
  ])
  console.log(`Recorded ${baseline.tag} as applied. From now on, run npm run db:migrate after each update.`)
  return 0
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

  const sql = neon(process.env[urlVar])
  const db = {
    query: (text, params = []) => sql.query(text, params),
    transaction: (statements) => sql.transaction(statements.map(([text, params]) => sql.query(text, params))),
  }
  process.exit(await runBaseline(db, { host, confirmHost: args.confirmHost }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    fail(`${error instanceof Error ? error.message : "unknown error"}. Nothing was written.`)
  })
}
