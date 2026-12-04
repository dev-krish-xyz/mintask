// Pure logic for importing a Clerk user export (CSV) into the Better Auth
// login tables. No I/O here: the CLI in scripts/import-clerk-users.mjs reads
// the file, queries the database and writes. Everything below is unit tested
// in src/lib/clerk-import.test.ts.

export const REQUIRED_COLUMNS = ["id", "primary_email_address"]

// Mirrors BCRYPT_HASH in src/lib/auth/helpers.ts exactly (this file cannot
// import TS): $2a$, $2b$ or $2y$, two-digit cost, 60 characters in total.
// bcryptjs cannot verify $2x$, so those users need Forgot password. Both test
// files pin the same samples.
export const BCRYPT_DIGEST = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/

/**
 * Parses CSV text into rows of cells. Handles quoted fields with commas,
 * newlines and doubled quotes, CRLF / LF / CR line endings, and a leading BOM.
 * Blank lines are dropped.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsv(text) {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  /** @type {string[][]} */
  const rows = []
  /** @type {string[]} */
  let row = []
  let cell = ""
  let inQuotes = false
  let i = 0

  const endRow = () => {
    row.push(cell)
    if (!(row.length === 1 && row[0] === "")) rows.push(row)
    row = []
    cell = ""
  }

  while (i < src.length) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        inQuotes = false
        i += 1
        continue
      }
      cell += ch
      i += 1
      continue
    }
    if (ch === '"') {
      inQuotes = true
      i += 1
    } else if (ch === ",") {
      row.push(cell)
      cell = ""
      i += 1
    } else if (ch === "\r" || ch === "\n") {
      endRow()
      i += ch === "\r" && src[i + 1] === "\n" ? 2 : 1
    } else {
      cell += ch
      i += 1
    }
  }
  if (inQuotes) throw new Error("CSV has an unterminated quoted field")
  if (cell !== "" || row.length > 0) endRow()
  return rows
}

/**
 * Parses a Clerk export into one object per user, keyed by header name.
 * Throws when a required column is missing.
 * @param {string} text
 * @returns {Record<string, string>[]}
 */
export function readClerkCsv(text) {
  const [header, ...body] = parseCsv(text)
  if (!header) throw new Error("CSV is empty")
  const columns = header.map((name) => name.trim())
  const missing = REQUIRED_COLUMNS.filter((name) => !columns.includes(name))
  if (missing.length > 0) {
    throw new Error(`CSV is missing required column(s): ${missing.join(", ")}`)
  }
  return body.map((cells) => {
    /** @type {Record<string, string>} */
    const record = {}
    columns.forEach((name, index) => {
      record[name] = cells[index] ?? ""
    })
    return record
  })
}

/**
 * Lowercases and trims an email address.
 * @param {string | undefined} value
 */
export function normalizeEmail(value) {
  return (value ?? "").trim().toLowerCase()
}

/**
 * Splits a multi-value cell such as verified_email_addresses. Clerk separates
 * values with "|" or ","; both are accepted. Empty parts are dropped.
 * @param {string | undefined} value
 * @returns {string[]}
 */
export function splitMultiValue(value) {
  return (value ?? "")
    .split(/[|,]/)
    .map((part) => part.trim())
    .filter((part) => part !== "")
}

/**
 * Turns one Clerk row into the planned auth user and, when the row carries a
 * bcrypt hash, the planned credential account. Returns null when the row has
 * no id or no email.
 * @param {Record<string, string>} row
 * @returns {import("./clerk-import.d.mts").PlannedUser | null}
 */
export function planUser(row) {
  const id = (row.id ?? "").trim()
  const email = normalizeEmail(row.primary_email_address)
  if (id === "" || email === "") return null

  const fullName = `${(row.first_name ?? "").trim()} ${(row.last_name ?? "").trim()}`.trim()
  const username = (row.username ?? "").trim()
  const name = fullName || username || email.split("@")[0]

  const verified = splitMultiValue(row.verified_email_addresses).map(normalizeEmail)
  const emailVerified = verified.includes(email)

  const hasher = (row.password_hasher ?? "").trim().toLowerCase()
  const digest = (row.password_digest ?? "").trim()
  /** @type {import("./clerk-import.d.mts").PasswordStatus} */
  let password = "none"
  /** @type {import("./clerk-import.d.mts").PlannedAccount | null} */
  let account = null
  if (digest !== "" || hasher !== "") {
    if (hasher === "bcrypt" && BCRYPT_DIGEST.test(digest)) {
      password = "bcrypt"
      // Better Auth stores the user id as accountId on credential accounts
      // (see better-auth sign-up route).
      account = { providerId: "credential", accountId: id, userId: id, password: digest }
    } else if (digest !== "") {
      password = "unsupported"
    }
  }

  return { user: { id, email, name, emailVerified }, account, password }
}

/**
 * Short, non-identifying prefix of a Clerk id for logs.
 * @param {string} id
 */
export function idPrefix(id) {
  return id.slice(0, 8)
}

/**
 * Classifies every row against what the database already holds.
 * @param {Record<string, string>[]} rows
 * @param {import("./clerk-import.d.mts").ImportContext} context
 * @returns {import("./clerk-import.d.mts").ImportPlan}
 */
export function buildImportPlan(rows, context) {
  const { existingById, existingByEmail, idsWithData, allowNoData } = context
  const planned = rows.map(planUser)

  // Duplicates inside the file itself are conflicts: we cannot tell which
  // row is right.
  /** @type {Map<string, number>} */
  const idCount = new Map()
  /** @type {Map<string, number>} */
  const emailCount = new Map()
  for (const plan of planned) {
    if (!plan) continue
    idCount.set(plan.user.id, (idCount.get(plan.user.id) ?? 0) + 1)
    emailCount.set(plan.user.email, (emailCount.get(plan.user.email) ?? 0) + 1)
  }

  /** @type {import("./clerk-import.d.mts").ImportPlan["items"]} */
  const items = []
  const counts = {
    totalRows: rows.length,
    invalid: 0,
    toCreate: 0,
    alreadyImported: 0,
    withPassword: 0,
    needsForgotPassword: 0,
    noPassword: 0,
    unverifiedEmail: 0,
    noDataSkipped: 0,
    conflicts: 0,
  }
  /** @type {string[]} */
  const conflictIds = []

  for (const plan of planned) {
    if (!plan) {
      counts.invalid += 1
      continue
    }
    const { id, email } = plan.user
    const byId = existingById.get(id)
    const byEmailId = existingByEmail.get(email)

    /** @type {import("./clerk-import.d.mts").ImportStatus} */
    let status
    if ((idCount.get(id) ?? 0) > 1 || (emailCount.get(email) ?? 0) > 1) {
      status = "conflict"
    } else if (byId !== undefined) {
      status = normalizeEmail(byId) === email ? "already-imported" : "conflict"
    } else if (byEmailId !== undefined) {
      status = "conflict"
    } else if (!idsWithData.has(id) && !allowNoData) {
      status = "no-data"
    } else {
      status = "create"
    }

    items.push({ plan, status })
    if (status === "conflict") {
      counts.conflicts += 1
      conflictIds.push(idPrefix(id))
    } else if (status === "already-imported") {
      counts.alreadyImported += 1
    } else if (status === "no-data") {
      counts.noDataSkipped += 1
    } else {
      counts.toCreate += 1
      if (plan.password === "bcrypt") counts.withPassword += 1
      else if (plan.password === "unsupported") counts.needsForgotPassword += 1
      else counts.noPassword += 1
      if (!plan.user.emailVerified) counts.unverifiedEmail += 1
    }
  }

  return { items, counts, conflictIds }
}
