import { describe, expect, it } from "vitest"

import {
  BCRYPT_DIGEST,
  buildImportPlan,
  parseCsv,
  planUser,
  readClerkCsv,
  splitMultiValue,
} from "../../scripts/lib/clerk-import.mjs"

// Same samples as src/lib/auth/helpers.test.ts: the server's isBcryptHash and
// this script's BCRYPT_DIGEST must accept and reject exactly these.
const BODY = `${"N".repeat(22)}${"x./9".repeat(7)}Zz0` // 53 characters
const BCRYPT_ACCEPTED = [`$2a$10$${BODY}`, `$2b$12$${BODY}`, `$2y$04$${BODY}`]
const BCRYPT_REJECTED = [
  `$2x$10$${BODY}`, // bcryptjs cannot verify $2x$
  `$2$10$${BODY}`,
  `$2a$1$${BODY}`, // one-digit cost
  `$2a$10$${BODY.slice(1)}`, // 59 characters
  `$2a$10$${BODY}a`, // 61 characters
  `$2a$10$${BODY.slice(1)}!`, // character outside the bcrypt alphabet
  "$2a$10$abc",
  "0123abcd:deadbeef", // Better Auth scrypt
  "",
]

const FAKE_BCRYPT = `$2a$10$${"N".repeat(22)}${"x".repeat(31)}`
const HEADER =
  "id,first_name,last_name,username,primary_email_address,primary_phone_number,verified_email_addresses,unverified_email_addresses,verified_phone_numbers,unverified_phone_numbers,totp_secret,password_digest,password_hasher"

const FIXTURE = [
  HEADER,
  `user_ada0000001,Ada,Lovelace,,  Ada@Example.com ,,"ada@example.com|ada@work.example",,,,,${FAKE_BCRYPT},bcrypt`,
  `user_bob0000002,"Bob ""Bobby""","Smith, Jr.",,bob@example.com,,"bob@example.com,other@example.com",,,,,,`,
  `user_cy00000003,,,cyrus,cy@example.com,,,cy@example.com,,,,somehash,argon2id`,
  `user_dee0000004,,,,dee.d@example.com,,dee.d@example.com,,,,,,`,
].join("\r\n")

function emptyContext() {
  return {
    existingById: new Map<string, string>(),
    existingByEmail: new Map<string, string>(),
    idsWithData: new Set(["user_ada0000001", "user_bob0000002", "user_cy00000003", "user_dee0000004"]),
    allowNoData: false,
  }
}

describe("parseCsv", () => {
  it("handles quoted commas, doubled quotes, embedded newlines and CRLF", () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n"line\none",2,3\r\n')).toEqual([
      ["a", "b, c", 'say "hi"'],
      ["line\none", "2", "3"],
    ])
  })

  it("strips a BOM, skips blank lines and keeps empty cells", () => {
    expect(parseCsv("﻿a,b\n\n,\r\nx,")).toEqual([
      ["a", "b"],
      ["", ""],
      ["x", ""],
    ])
  })

  it("rejects an unterminated quote", () => {
    expect(() => parseCsv('a,"b\n')).toThrow(/unterminated/)
  })
})

describe("readClerkCsv", () => {
  it("maps cells to header names", () => {
    const rows = readClerkCsv(FIXTURE)
    expect(rows).toHaveLength(4)
    expect(rows[1].first_name).toBe('Bob "Bobby"')
    expect(rows[1].last_name).toBe("Smith, Jr.")
  })

  it("fails clearly when a required column is missing", () => {
    expect(() => readClerkCsv("id,first_name\nuser_x,Ada")).toThrow(
      /missing required column\(s\): primary_email_address/
    )
    expect(() => readClerkCsv("primary_email_address\nada@example.com")).toThrow(/: id$/)
  })
})

describe("splitMultiValue", () => {
  it("splits on pipes and commas", () => {
    expect(splitMultiValue("a@example.com| b@example.com ,c@example.com")).toEqual([
      "a@example.com",
      "b@example.com",
      "c@example.com",
    ])
    expect(splitMultiValue("")).toEqual([])
  })
})

describe("planUser", () => {
  const [ada, bob, cy, dee] = readClerkCsv(FIXTURE)

  it("keeps the Clerk id, normalizes the email and imports a bcrypt hash", () => {
    expect(planUser(ada)).toEqual({
      user: { id: "user_ada0000001", email: "ada@example.com", name: "Ada Lovelace", emailVerified: true },
      account: {
        providerId: "credential",
        accountId: "user_ada0000001",
        userId: "user_ada0000001",
        password: FAKE_BCRYPT,
      },
      password: "bcrypt",
    })
  })

  it("reads a comma separated verified list and has no account without a hash", () => {
    const plan = planUser(bob)
    expect(plan?.user.name).toBe('Bob "Bobby" Smith, Jr.')
    expect(plan?.user.emailVerified).toBe(true)
    expect(plan?.account).toBeNull()
    expect(plan?.password).toBe("none")
  })

  it("falls back to username, skips other hashers and marks unverified email", () => {
    const plan = planUser(cy)
    expect(plan?.user.name).toBe("cyrus")
    expect(plan?.user.emailVerified).toBe(false)
    expect(plan?.account).toBeNull()
    expect(plan?.password).toBe("unsupported")
  })

  it("falls back to the email local part", () => {
    expect(planUser(dee)?.user.name).toBe("dee.d")
  })

  it("treats a malformed bcrypt digest as unsupported", () => {
    expect(planUser({ ...ada, password_digest: "not-a-hash" })?.password).toBe("unsupported")
  })

  it("imports exactly the hashes the server can verify", () => {
    for (const hash of BCRYPT_ACCEPTED) {
      expect(BCRYPT_DIGEST.test(hash)).toBe(true)
      expect(planUser({ ...ada, password_digest: hash })?.password).toBe("bcrypt")
    }
    for (const hash of BCRYPT_REJECTED) {
      expect(BCRYPT_DIGEST.test(hash)).toBe(false)
    }
  })

  it("returns null without an id or email", () => {
    expect(planUser({ ...ada, id: " " })).toBeNull()
    expect(planUser({ ...ada, primary_email_address: "" })).toBeNull()
  })
})

describe("buildImportPlan", () => {
  const rows = readClerkCsv(FIXTURE)

  it("counts a fresh import", () => {
    const { counts, conflictIds } = buildImportPlan(rows, emptyContext())
    expect(counts).toEqual({
      totalRows: 4,
      invalid: 0,
      toCreate: 4,
      alreadyImported: 0,
      withPassword: 1,
      needsForgotPassword: 1,
      noPassword: 2,
      unverifiedEmail: 1,
      noDataSkipped: 0,
      conflicts: 0,
    })
    expect(conflictIds).toEqual([])
  })

  it("counts a $2x$ hash as needs Forgot password", () => {
    const [ada] = rows
    const { counts, items } = buildImportPlan(
      [{ ...ada, password_digest: `$2x$10$${BODY}` }],
      emptyContext()
    )
    expect(items[0].plan.account).toBeNull()
    expect(counts.withPassword).toBe(0)
    expect(counts.needsForgotPassword).toBe(1)
  })

  it("skips already imported users and flags id or email conflicts", () => {
    const context = emptyContext()
    context.existingById.set("user_ada0000001", "ada@example.com")
    context.existingByEmail.set("ada@example.com", "user_ada0000001")
    context.existingById.set("user_bob0000002", "someone-else@example.com")
    context.existingByEmail.set("cy@example.com", "user_other00009")
    const { items, counts, conflictIds } = buildImportPlan(rows, context)
    expect(items.map((item) => item.status)).toEqual([
      "already-imported",
      "conflict",
      "conflict",
      "create",
    ])
    expect(counts.alreadyImported).toBe(1)
    expect(counts.conflicts).toBe(2)
    expect(counts.toCreate).toBe(1)
    expect(conflictIds).toEqual(["user_bob", "user_cy0"])
  })

  it("skips ids without data unless allowed", () => {
    const context = emptyContext()
    context.idsWithData.delete("user_dee0000004")
    expect(buildImportPlan(rows, context).counts.noDataSkipped).toBe(1)
    expect(buildImportPlan(rows, { ...context, allowNoData: true }).counts.noDataSkipped).toBe(0)
  })

  it("treats duplicates inside the file as conflicts and counts invalid rows", () => {
    const dupes = [rows[0], { ...rows[1], primary_email_address: "ADA@example.com" }, { ...rows[2], id: "" }]
    const { counts } = buildImportPlan(dupes, emptyContext())
    expect(counts.conflicts).toBe(2)
    expect(counts.invalid).toBe(1)
    expect(counts.toCreate).toBe(0)
  })
})
