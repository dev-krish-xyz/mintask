const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
})

/**
 * Natural milestone order: M2 before M10, M1a before M1b.
 * Tickets without a milestone sort last.
 */
export function compareMilestones(a: string | null, b: string | null) {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return collator.compare(a, b)
}

type Sortable = {
  milestone: string | null
  sortOrder: number
  number: number
}

/** List order: milestone (natural), then sort order, then ticket number. */
export function compareTickets(a: Sortable, b: Sortable) {
  return (
    compareMilestones(a.milestone, b.milestone) ||
    a.sortOrder - b.sortOrder ||
    a.number - b.number
  )
}

/** Board column order: sort order, then ticket number. */
export function compareBoardTickets(a: Sortable, b: Sortable) {
  return a.sortOrder - b.sortOrder || a.number - b.number
}
