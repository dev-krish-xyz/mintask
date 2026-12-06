const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/**
 * Short relative time for activity lines: "just now", "5m ago", "3h ago",
 * "Yesterday", "4d ago", then "12 Nov", or "12 Nov 2025" in another year.
 * Calendar days use the local zone.
 */
export function formatRelativeTime(iso: string, now: Date): string {
  const then = new Date(iso)
  const elapsed = now.getTime() - then.getTime()
  if (elapsed < MINUTE) return "just now"
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m ago`
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h ago`
  const days = Math.round((startOfDay(now) - startOfDay(then)) / DAY)
  if (days <= 1) return "Yesterday"
  if (days < 7) return `${days}d ago`
  return then.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: then.getFullYear() === now.getFullYear() ? undefined : "numeric",
  })
}

/** Full local date and time, for the `title` of a relative time. */
export function formatFullTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })
}
