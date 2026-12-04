"use client"

import { useSyncExternalStore } from "react"

import { todayKey } from "@/lib/dates"

/** Milliseconds until the next local midnight, plus a small margin. */
function msUntilMidnight(): number {
  const now = new Date()
  const next = new Date(now)
  next.setHours(24, 0, 0, 0)
  return next.getTime() - now.getTime() + 500
}

function subscribe(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>
  const arm = () => {
    timer = setTimeout(() => {
      onChange()
      arm()
    }, msUntilMidnight())
  }
  arm()
  // Timers stall while a laptop sleeps, so also re-check when the page
  // comes back into view.
  const onVisible = () => {
    if (document.visibilityState === "visible") onChange()
  }
  document.addEventListener("visibilitychange", onVisible)
  window.addEventListener("focus", onChange)
  return () => {
    clearTimeout(timer)
    document.removeEventListener("visibilitychange", onVisible)
    window.removeEventListener("focus", onChange)
  }
}

/** The server has no idea of the user's clock or time zone. */
function serverToday(): string {
  return ""
}

/**
 * Today's local calendar date (`YYYY-MM-DD`), updated at midnight and when
 * the page regains focus, so memoised date logic does not go stale.
 *
 * Returns `""` ("not known yet") on the server and during hydration, so
 * server and first client render agree. Callers must render no date- or
 * clock-dependent markup while it is `""`.
 */
export function useToday(): string {
  return useSyncExternalStore(subscribe, todayKey, serverToday)
}
