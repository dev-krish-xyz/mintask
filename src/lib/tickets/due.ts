import { addDaysToKey, parseDateKey } from "@/lib/dates"
import type { TicketStatus } from "@/lib/tickets/status"

/*
 * Due dates are calendar dates (`YYYY-MM-DD`), never instants. Everything
 * here compares the strings or builds local dates, never UTC ones.
 */

export type DueState = "done" | "overdue" | "today" | "tomorrow" | "later"

/**
 * How a due date should read on a ticket in `status` (spec section 3).
 * `today` is `""` while the client clock is unknown (see `useToday`); the
 * date then reads neutrally as "later", with no overdue or today emphasis.
 */
export function dueState(
  dueDate: string | null,
  status: TicketStatus,
  today: string
): DueState | null {
  if (!dueDate) return null
  if (status === "done") return "done"
  if (!today) return "later"
  if (dueDate < today) return "overdue"
  if (dueDate === today) return "today"
  if (dueDate === addDaysToKey(today, 1)) return "tomorrow"
  return "later"
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** Whole calendar days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  // Local midnights differ by 23 or 25 hours across DST; rounding fixes that.
  return Math.round(
    (parseDateKey(to).getTime() - parseDateKey(from).getTime()) / MS_PER_DAY
  )
}

/**
 * "Today", "Tomorrow", "Yesterday", "Sep 04", or "Sep 04, 2027". With an
 * unknown `today` (`""`), just the short date, so server and client agree.
 */
export function formatDue(dueDate: string, today: string): string {
  const text = parseDateKey(dueDate).toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
  })
  if (!today) return text
  if (dueDate === today) return "Today"
  if (dueDate === addDaysToKey(today, 1)) return "Tomorrow"
  if (dueDate === addDaysToKey(today, -1)) return "Yesterday"
  return dueDate.slice(0, 4) === today.slice(0, 4)
    ? text
    : `${text}, ${dueDate.slice(0, 4)}`
}
