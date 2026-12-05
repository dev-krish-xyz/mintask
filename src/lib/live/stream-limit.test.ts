import { describe, expect, it } from "vitest"

import {
  createStreamLimiter,
  MAX_STREAMS_PER_INSTANCE,
  MAX_STREAMS_PER_USER,
} from "./stream-limit"

describe("createStreamLimiter", () => {
  it("defaults to 10 streams per user and 100 per instance", () => {
    expect(MAX_STREAMS_PER_USER).toBe(10)
    expect(MAX_STREAMS_PER_INSTANCE).toBe(100)
  })

  it("refuses beyond the per-user cap and frees a slot on release", () => {
    const limiter = createStreamLimiter({ perUser: 2 })
    const first = limiter.acquire("u1")
    const second = limiter.acquire("u1")
    expect(first).not.toBeNull()
    expect(second).not.toBeNull()
    expect(limiter.acquire("u1")).toBeNull()
    expect(limiter.count("u1")).toBe(2)

    first!()
    expect(limiter.count("u1")).toBe(1)
    expect(limiter.acquire("u1")).not.toBeNull()
  })

  it("counts each user separately", () => {
    const limiter = createStreamLimiter({ perUser: 1 })
    expect(limiter.acquire("u1")).not.toBeNull()
    expect(limiter.acquire("u1")).toBeNull()
    expect(limiter.acquire("u2")).not.toBeNull()
  })

  it("refuses everyone beyond the per-instance cap", () => {
    const limiter = createStreamLimiter({ perUser: 5, perInstance: 3 })
    const first = limiter.acquire("u1")!
    limiter.acquire("u2")
    limiter.acquire("u3")
    expect(limiter.total()).toBe(3)
    expect(limiter.acquire("u4")).toBeNull()
    expect(limiter.acquire("u1")).toBeNull()

    first()
    expect(limiter.total()).toBe(2)
    expect(limiter.acquire("u4")).not.toBeNull()
  })

  it("ignores a second release of the same slot", () => {
    const limiter = createStreamLimiter({ perUser: 2 })
    const first = limiter.acquire("u1")!
    limiter.acquire("u1")
    first()
    first()
    expect(limiter.count("u1")).toBe(1)
    expect(limiter.total()).toBe(1)
  })
})
