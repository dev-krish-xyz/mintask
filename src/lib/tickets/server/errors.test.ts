import { describe, expect, it } from "vitest"

import { safeErrorSummary } from "@/lib/tickets/server/errors"

/** Shaped like `NeonDbError` from @neondatabase/serverless. */
function neonError(message: string, fields: Record<string, unknown> = {}) {
  const error = new Error(message)
  error.name = "NeonDbError"
  return Object.assign(error, fields)
}

/** Shaped like drizzle's `DrizzleQueryError`: SQL and params in the message. */
function drizzleError(cause: unknown) {
  const error = new Error(
    "Failed query: update tickets set title = $1\nparams: secret title,body text",
    { cause }
  )
  error.name = "DrizzleQueryError"
  return error
}

describe("safeErrorSummary", () => {
  it("names a Postgres error by code, constraint, message and detail, with values redacted", () => {
    const error = neonError('duplicate key value violates unique constraint "tickets_project_ref"', {
      code: "23505",
      constraint: "tickets_project_ref",
      detail: "Key (project_id, ref)=(0b1d, M0) already exists.",
    })
    expect(safeErrorSummary(drizzleError(error))).toBe(
      'DrizzleQueryError code=23505 constraint=tickets_project_ref message="duplicate key value violates unique constraint \\"tickets_project_ref\\"" detail="Key (project_id, ref)=(…) already exists."'
    )
  })

  it("never logs the SQL, its params or row values", () => {
    const error = neonError('new row for relation "tickets" violates check constraint "x"', {
      code: "23514",
      detail: "Failing row contains (id, secret title, secret body).",
    })
    const summary = safeErrorSummary(drizzleError(error))
    expect(summary).not.toMatch(/secret|Failed query|params/)
    expect(summary).toContain('detail="Failing row contains (…)."')
  })

  it("hides input values that Postgres quotes in a message", () => {
    for (const message of [
      'invalid input syntax for type uuid: "secret-value"',
      'date/time field value out of range: "secret-value"',
      'invalid input value for enum ticket_status: "secret-value"',
    ]) {
      const summary = safeErrorSummary(drizzleError(neonError(message, { code: "22P02" })))
      expect(summary).not.toContain("secret")
      expect(summary).toContain(': \\"…\\""')
    }
  })

  it("follows a connection failure to its source error", () => {
    const source = new TypeError("fetch failed", {
      cause: Object.assign(new Error("Connect Timeout Error"), {
        name: "ConnectTimeoutError",
        code: "UND_ERR_CONNECT_TIMEOUT",
      }),
    })
    const error = neonError("Error connecting to database: TypeError: fetch failed", {
      sourceError: source,
    })
    expect(safeErrorSummary(error)).toBe(
      'NeonDbError code=UND_ERR_CONNECT_TIMEOUT message="Error connecting to database: TypeError: fetch failed" cause="TypeError: fetch failed" cause="ConnectTimeoutError: Connect Timeout Error"'
    )
  })

  it("collapses whitespace and caps long messages", () => {
    const summary = safeErrorSummary(neonError(`a\n  b ${"x".repeat(500)}`))
    expect(summary).toMatch(/^NeonDbError message="a b x+…"$/)
    expect(summary.length).toBeLessThan(260)
  })

  it("handles non-errors", () => {
    expect(safeErrorSummary(null)).toBe("null")
    expect(safeErrorSummary("boom")).toBe("string")
  })
})
