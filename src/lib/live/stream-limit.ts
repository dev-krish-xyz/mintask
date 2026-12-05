/*
 * Caps how many live streams (GET /api/live) one user holds open on this
 * instance at once (AGI-39). Each stream keeps a function busy for up to
 * 240 s, so without a cap one signed-in user could open unlimited streams.
 * A board tab holds one stream and a hidden tab closes its stream after
 * 2 minutes, so 10 leaves plenty of room for real use.
 */

export const MAX_STREAMS_PER_USER = 10

export type StreamLimiter = {
  /** Takes a slot, returning its release, or null when the user is at the cap. */
  acquire(userId: string): (() => void) | null
  /** Open streams for one user (for tests). */
  count(userId: string): number
}

export function createStreamLimiter(max = MAX_STREAMS_PER_USER): StreamLimiter {
  const open = new Map<string, number>()

  return {
    acquire(userId) {
      const current = open.get(userId) ?? 0
      if (current >= max) return null
      open.set(userId, current + 1)
      let released = false
      return () => {
        if (released) return
        released = true
        const left = (open.get(userId) ?? 1) - 1
        if (left > 0) open.set(userId, left)
        else open.delete(userId)
      }
    },
    count(userId) {
      return open.get(userId) ?? 0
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
