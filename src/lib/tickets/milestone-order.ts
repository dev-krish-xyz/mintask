/*
 * The one milestone order, used wherever milestones are listed in order.
 * The project summary's current milestone and milestones list
 * (`milestoneOrder` in src/lib/tickets/server/projects.ts) run the same rule
 * in SQL, so keep the two in step:
 *   1. the first run of digits in the ref, as a number; refs without one last
 *   2. the ref's text, by code point (`collate "C"`); no ref last
 *   3. the ticket number
 */

type Orderable = { ref: string | null; number: number }

/** The first run of digits in `ref`, without leading zeros; null if none. */
function firstNumber(ref: string | null) {
  const digits = ref?.match(/[0-9]+/)?.[0]
  return digits === undefined ? null : digits.replace(/^0+(?=.)/, "")
}

/** Compares digit strings without leading zeros by value, at any length. */
function compareDigits(a: string, b: string) {
  return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)
}

/** Nulls last; otherwise `compare`. */
function nullsLast<T>(a: T | null, b: T | null, compare: (a: T, b: T) => number) {
  if (a === null) return b === null ? 0 : 1
  if (b === null) return -1
  return compare(a, b)
}

const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Milestone order: M1, M2, M10, then refs without a number, then no ref. */
export function compareMilestoneOrder(a: Orderable, b: Orderable) {
  return (
    nullsLast(firstNumber(a.ref), firstNumber(b.ref), compareDigits) ||
    nullsLast(a.ref, b.ref, byCodePoint) ||
    a.number - b.number
  )
}
