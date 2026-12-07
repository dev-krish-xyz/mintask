import { isIP } from "node:net"

import { and, eq, gt, sql } from "drizzle-orm"

import { getDb } from "@/db"
import { limitCounters } from "@/db/schema"

/*
 * Fixed-window limits shared by every server instance (spec:
 * notes/plans/login-hardening-spec.md, "Shared limit counters").
 *
 * A hit counts and reads the new count in one statement, so parallel requests
 * cannot all see a count under the limit. Windows are aligned to their length
 * (a 600 s window starts at :00, :10, ...), not rolling. Callers delete old
 * windows themselves (the login start path does).
 */

/**
 * Headers naming the client IP, most trusted first. Vercel sets all three and
 * replaces any client value; `x-forwarded-for` may list proxies after the
 * client, so only its first entry counts. Better Auth reads the same list.
 */
export const CLIENT_IP_HEADERS = ["x-real-ip", "x-vercel-forwarded-for", "x-forwarded-for"]

/**
 * The caller's IP for login limits. Only Vercel's edge sets the IP headers
 * reliably; anywhere else a client could forge them, so all callers share one
 * "direct" bucket. A header whose value is not an IP is skipped; with none
 * left, callers share the "unknown" bucket.
 */
export function clientIp(headers: Headers) {
  if (!process.env.VERCEL) return "direct"
  for (const name of CLIENT_IP_HEADERS) {
    const ip = limitIp(headers.get(name)?.split(",")[0]?.trim() ?? "")
    if (ip) return ip
  }
  return "unknown"
}

/**
 * The limit bucket for one IP, or null when `value` is not an IP. IPv4 stays
 * as it is. An IPv6 client usually holds a whole /64 and can pick any address
 * in it, so IPv6 is keyed by its /64 prefix; IPv4-mapped IPv6 counts as the
 * IPv4 address it carries.
 */
function limitIp(value: string): string | null {
  const version = isIP(value)
  if (version === 4) return value
  if (version !== 6) return null
  const groups = ipv6Groups(value.split("%")[0].toLowerCase())
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join(".")
  }
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(":")}::/64`
}

/** The eight 16-bit groups of a valid IPv6 address (with any zone removed). */
function ipv6Groups(ip: string): number[] {
  const parse = (part: string) =>
    part
      ? part.split(":").flatMap((group) => {
          if (!group.includes(".")) return [parseInt(group, 16)]
          const [a, b, c, d] = group.split(".").map(Number)
          return [(a << 8) | b, (c << 8) | d]
        })
      : []
  const [head, tail] = ip.split("::")
  const front = parse(head)
  const back = tail === undefined ? [] : parse(tail)
  return [...front, ...Array<number>(8 - front.length - back.length).fill(0), ...back]
}

const windowStart = (windowSeconds: number) =>
  sql`to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds})`

/**
 * An allowed hit carries the start of the window it was counted in, so a
 * refund takes back exactly that hit even once the next window has begun.
 */
export type LimitHit =
  | { allowed: true; windowStart: Date }
  | { allowed: false; retryAfterSeconds: number }

/** Counts one hit on `key`; refused once the window holds more than `limit`. */
export async function hitLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<LimitHit> {
  const [row] = await getDb()
    .insert(limitCounters)
    .values({ key, windowStart: windowStart(windowSeconds), count: 1 })
    .onConflictDoUpdate({
      target: [limitCounters.key, limitCounters.windowStart],
      set: { count: sql`${limitCounters.count} + 1` },
    })
    .returning({
      count: limitCounters.count,
      windowStart: limitCounters.windowStart,
      retryAfterSeconds: sql<number>`greatest(1, ceil(extract(epoch from ${limitCounters.windowStart} - now()) + ${windowSeconds}))::int`,
    })
  if (!row) throw new Error("Limit hit returned no row")
  if (row.count <= limit) return { allowed: true, windowStart: row.windowStart }
  return { allowed: false, retryAfterSeconds: Number(row.retryAfterSeconds) }
}

/**
 * Takes back one hit on `key` in the window it was charged to (`windowStart`
 * from `hitLimit`), for a hit that should not count. Never goes below zero.
 */
export async function refundLimit(key: string, windowStart: Date) {
  await getDb()
    .update(limitCounters)
    .set({ count: sql`${limitCounters.count} - 1` })
    .where(
      and(
        eq(limitCounters.key, key),
        eq(limitCounters.windowStart, windowStart),
        gt(limitCounters.count, 0)
      )
    )
}
