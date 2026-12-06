import { compareMilestoneOrder } from "@/lib/tickets/milestone-order"
import { compareMilestones } from "@/lib/tickets/sort"
import { STATUS_RANK } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"

/*
 * Milestones view rules (projects UI spec, "Milestones view"), shared by the
 * desktop and phone layouts.
 */

/** One milestone, or the "No milestone" group when `milestone` is null. */
export type MilestoneSection = {
  milestone: TicketDTO | null
  /** Tickets the filters show, in view order. */
  tickets: TicketDTO[]
  /** True totals, ignoring filters. */
  total: number
  done: number
}

export type MilestoneGroups = {
  /** Milestones not done, by ref. */
  open: MilestoneSection[]
  /** Tickets outside every milestone; null when there are none to show. */
  noMilestone: MilestoneSection | null
  /** Done milestones, by ref; folded by default. */
  done: MilestoneSection[]
  /** The project has at least one milestone, shown or not. */
  hasMilestones: boolean
}

function byRef(a: TicketDTO, b: TicketDTO) {
  return compareMilestones(a.ref, b.ref) || a.number - b.number
}

/** Order inside a section: work in flight first, then by ref. */
function byStatusThenRef(a: TicketDTO, b: TicketDTO) {
  return STATUS_RANK[a.status] - STATUS_RANK[b.status] || byRef(a, b)
}

/**
 * Groups a project's tickets by milestone. A ticket belongs to the milestone
 * that is its parent, else to "No milestone"; the `milestone` field alone
 * does not count, matching the server's milestone `progress`. While filters
 * are on, sections list only matching tickets and sections with no matches
 * drop out; totals always count every ticket.
 *
 * `matches` is the active filter test (built on `matchesTicketFilters`), or
 * null while no filter or search is on.
 */
export function groupByMilestone(
  tickets: readonly TicketDTO[],
  matches: ((ticket: TicketDTO) => boolean) | null
): MilestoneGroups {
  const milestones = tickets
    .filter((ticket) => ticket.kind === "milestone")
    .sort(compareMilestoneOrder)

  const byId = new Map(milestones.map((item) => [item.id, item]))

  const members = new Map<string | null, TicketDTO[]>()
  for (const ticket of tickets) {
    if (ticket.kind === "milestone") continue
    const owner = ticket.parent_id ? byId.get(ticket.parent_id) : undefined
    const key = owner?.id ?? null
    const list = members.get(key)
    if (list) list.push(ticket)
    else members.set(key, [ticket])
  }

  function section(milestone: TicketDTO | null): MilestoneSection | null {
    const all = members.get(milestone?.id ?? null) ?? []
    const shown = matches ? all.filter(matches) : all
    if (matches && shown.length === 0) return null
    if (!milestone && all.length === 0) return null
    return {
      milestone,
      tickets: [...shown].sort(byStatusThenRef),
      total: all.length,
      done: all.filter((ticket) => ticket.status === "done").length,
    }
  }

  const sections = (list: TicketDTO[]) =>
    list.flatMap((item) => section(item) ?? [])

  return {
    open: sections(milestones.filter((item) => item.status !== "done")),
    noMilestone: section(null),
    done: sections(milestones.filter((item) => item.status === "done")),
    hasMilestones: milestones.length > 0,
  }
}
