/*
 * Caps how many live streams (GET /api/live) this server instance holds open
 * (AGI-39, AGI-40): at most 10 per user and 100 in total. Each stream keeps a
 * function busy for up to 240 s, so without a cap one signed-in user could
 * open unlimited streams. A board tab holds one stream and a hidden tab
 * closes its stream after 2 minutes, so 10 per user leaves plenty of room.
 */

export const MAX_STREAMS_PER_USER = 10
export const MAX_STREAMS_PER_INSTANCE = 100

export type StreamLimiter = {
  /** Takes a slot, returning its release, or null when a cap is reached. */
  acquire(userId: string): (() => void) | null
  /** Open streams for one user (for tests). */
  count(userId: string): number
  /** Open streams on this instance (for tests). */
  total(): number
}

export function createStreamLimiter({
  perUser = MAX_STREAMS_PER_USER,
  perInstance = MAX_STREAMS_PER_INSTANCE,
} = {}): StreamLimiter {
  const open = new Map<string, number>()
  let total = 0

  return {
    acquire(userId) {
      const current = open.get(userId) ?? 0
      if (current >= perUser || total >= perInstance) return null
      open.set(userId, current + 1)
      total += 1
      let released = false
      return () => {
        if (released) return
        released = true
        total -= 1
        const left = (open.get(userId) ?? 1) - 1
        if (left > 0) open.set(userId, left)
        else open.delete(userId)
      }
    },
    count(userId) {
      return open.get(userId) ?? 0
    },
    total() {
      return total
    },
  }
}

// Kept on globalThis so dev hot reload keeps one count instead of resetting it.
const globalLimiter = globalThis as typeof globalThis & {
  __mintaskLiveStreamLimiter?: StreamLimiter
}

export function streamLimiter(): StreamLimiter {
  globalLimiter.__mintaskLiveStreamLimiter ??= createStreamLimiter()
  return globalLimiter.__mintaskLiveStreamLimiter
}
