import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createRetryingFetch } from "./retrying-fetch"

/** The error undici's fetch rejects with: `TypeError: fetch failed`, code on `.cause`. */
function fetchFailed(code: string, name = "Error", message = "network error") {
  return new TypeError("fetch failed", {
    cause: Object.assign(new Error(message), { name, code }),
  })
}

const connectTimeout = () =>
  fetchFailed("UND_ERR_CONNECT_TIMEOUT", "ConnectTimeoutError", "Connect Timeout Error")
const socketClosed = () => fetchFailed("UND_ERR_SOCKET", "SocketError", "other side closed")

/** Request bodies the Neon HTTP driver sends: one query, or a batch. */
const single = (query: string) => ({
  method: "POST",
  body: JSON.stringify({ query, params: [] }),
})
const batch = (...queries: string[]) => ({
  method: "POST",
  body: JSON.stringify({ queries: queries.map((query) => ({ query, params: [] })) }),
})

const ok = () => new Response(JSON.stringify({ rows: [] }), { status: 200 })

function setup(...outcomes: Array<Error | Response>) {
  const calls: unknown[] = []
  const waits: number[] = []
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    calls.push(init)
    const next = outcomes.shift()
    if (!next) throw new Error("fake fetch ran out of outcomes")
    if (next instanceof Error) throw next
    return next
  })
  const retrying = createRetryingFetch({
    fetch,
    wait: async (ms) => {
      waits.push(ms)
    },
  })
  return { retrying, calls, waits }
}

describe("retrying database fetch", () => {
  let warn: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  })
  afterEach(() => warn.mockRestore())

  it("retries a request that never connected twice, then throws the original error", async () => {
    const last = connectTimeout()
    const { retrying, calls, waits } = setup(connectTimeout(), connectTimeout(), last)
    await expect(retrying("https://db/sql", single("insert into t values (1)"))).rejects.toBe(last)
    expect(calls).toHaveLength(3)
    expect(waits).toHaveLength(2)
    expect(waits[0]).toBeGreaterThanOrEqual(250)
    expect(waits[0]).toBeLessThan(400)
    expect(waits[1]).toBeGreaterThanOrEqual(1000)
    expect(waits[1]).toBeLessThan(1200)
  })

  it("retries other never-connected failures, then returns the response", async () => {
    for (const code of ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]) {
      const response = ok()
      const { retrying, calls } = setup(fetchFailed(code), response)
      await expect(retrying("https://db/sql", batch("delete from t"))).resolves.toBe(response)
      expect(calls).toHaveLength(2)
    }
  })

  it("retries a read that was cut off after connecting", async () => {
    const response = ok()
    const { retrying, calls } = setup(socketClosed(), fetchFailed("ECONNRESET"), response)
    await expect(retrying("https://db/sql", single("  SELECT 1"))).resolves.toBe(response)
    expect(calls).toHaveLength(3)
  })

  it("retries a batch of reads that was cut off", async () => {
    const response = ok()
    const { retrying, calls } = setup(fetchFailed("ECONNRESET"), response)
    await expect(
      retrying("https://db/sql", batch("select * from a", "\n select count(*) from b"))
    ).resolves.toBe(response)
    expect(calls).toHaveLength(2)
  })

  it("never retries a write that was cut off after connecting", async () => {
    for (const init of [
      single("update tickets set status = 'done'"),
      batch("select * from a", "insert into b values (1)"),
      single("with x as (delete from t returning id) select * from x"),
    ]) {
      const error = fetchFailed("ECONNRESET")
      const { retrying, calls, waits } = setup(error)
      await expect(retrying("https://db/sql", init)).rejects.toBe(error)
      expect(calls).toHaveLength(1)
      expect(waits).toHaveLength(0)
    }
  })

  it("never retries an HTTP error response", async () => {
    const response = new Response(JSON.stringify({ message: "boom", code: "23505" }), {
      status: 400,
    })
    const { retrying, calls } = setup(response)
    await expect(retrying("https://db/sql", single("select 1"))).resolves.toBe(response)
    expect(calls).toHaveLength(1)
  })

  it("never retries other failures", async () => {
    const error = new Error("something else")
    const { retrying, calls } = setup(error)
    await expect(retrying("https://db/sql", single("select 1"))).rejects.toBe(error)
    expect(calls).toHaveLength(1)
  })

  it("sends the same request on every attempt", async () => {
    const init = single("select 1")
    const { retrying, calls } = setup(connectTimeout(), ok())
    await retrying("https://db/sql", init)
    expect(calls).toEqual([init, init])
  })

  it("logs one warning per retry with its number and cause", async () => {
    const { retrying } = setup(connectTimeout(), connectTimeout(), ok())
    await retrying("https://db/sql", single("select 1"))
    expect(warn).toHaveBeenCalledTimes(2)
    expect(warn.mock.calls[0][0]).toContain("retry 1 of 2")
    expect(warn.mock.calls[1][0]).toContain("retry 2 of 2")
    expect(warn.mock.calls[0][0]).toContain("code=UND_ERR_CONNECT_TIMEOUT")
    expect(warn.mock.calls[0][0]).toContain('cause="ConnectTimeoutError: Connect Timeout Error"')
  })

  it("leaves database host names and addresses out of the warning", async () => {
    const { retrying } = setup(
      fetchFailed(
        "UND_ERR_CONNECT_TIMEOUT",
        "ConnectTimeoutError",
        "Connect Timeout Error (attempted addresses: 34.232.160.223:443, 52.204.15.108:443, timeout: 5000ms)"
      ),
      fetchFailed(
        "UND_ERR_CONNECT_TIMEOUT",
        "ConnectTimeoutError",
        "Connect Timeout Error (attempted address: ep-cool-name-123.us-east-1.aws.neon.tech:443, timeout: 5000ms)"
      ),
      ok()
    )
    await retrying("https://db/sql", single("select 1"))
    const [first, second] = warn.mock.calls.map((call: unknown[]) => String(call[0]))
    expect(first).toContain("(attempted addresses: <db-host>, timeout: 5000ms)")
    expect(second).toContain("(attempted address: <db-host>, timeout: 5000ms)")
    for (const line of [first, second]) {
      expect(line).not.toMatch(/\d+\.\d+\.\d+\.\d+|neon\.tech/)
    }
  })

  it("redacts the host in DNS failures", async () => {
    const { retrying } = setup(
      fetchFailed("ENOTFOUND", "Error", "getaddrinfo ENOTFOUND db.internal.example"),
      fetchFailed("EAI_AGAIN", "Error", "getaddrinfo EAI_AGAIN ep-x.neon.tech"),
      ok()
    )
    await retrying("https://db/sql", single("select 1"))
    const [first, second] = warn.mock.calls.map((call: unknown[]) => String(call[0]))
    expect(first).toContain("getaddrinfo ENOTFOUND <db-host>")
    expect(first).not.toContain("db.internal.example")
    expect(second).toContain("getaddrinfo EAI_AGAIN <db-host>")
    // The summary's own labels survive: only the host is replaced.
    expect(first).toContain('code=ENOTFOUND message="fetch failed"')
  })

  it("redacts the address in refused connections", async () => {
    const { retrying } = setup(
      fetchFailed("ECONNREFUSED", "Error", "connect ECONNREFUSED 34.232.160.223:443"),
      ok()
    )
    await retrying("https://db/sql", single("select 1"))
    const line = String(warn.mock.calls[0][0])
    expect(line).toContain("connect ECONNREFUSED <db-host>")
    expect(line).not.toMatch(/\d+\.\d+\.\d+\.\d+/)
  })
})
