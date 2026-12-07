import type { ReactNode, RefObject } from "react"

import type { LiveChoice, LiveMode } from "@/lib/live/mode"
import type {
  BlockerFilter,
  MilestoneOption,
  ModelFilterOption,
  PriorityFilter,
  TicketSort,
} from "@/lib/tickets/filters"
import type { TicketKind, TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"

/**
 * What the page shows instead of a view, if anything (spec section 12).
 * `not-found`: no project has the key in the path.
 */
export type TicketsPhase = "loading" | "error" | "not-found" | "ready"

export const TICKET_VIEWS = ["milestones", "board", "list", "table"] as const

export type TicketsView = (typeof TICKET_VIEWS)[number]

/** The view a project opens on when the URL names none. */
export const DEFAULT_VIEW: TicketsView = "milestones"

export const VIEW_LABELS: Record<TicketsView, string> = {
  milestones: "Milestones",
  board: "Board",
  list: "List",
  table: "Table",
}

/**
 * True when the milestone is a Filters menu facet (with its chip, summary and
 * count). On the Board the milestone switcher holds it as navigation instead.
 */
export function milestoneIsFilter(view: TicketsView) {
  return view !== "board"
}

/**
 * How many menu facets are set, and whether any filter or search is, in this
 * view. `query` is the trimmed search text.
 */
export function menuFilterState(
  facets: {
    statuses: readonly unknown[]
    priorities: readonly unknown[]
    kinds: readonly unknown[]
    models: readonly unknown[]
    blockers: unknown
    milestone: string | null
    query: string
  },
  view: TicketsView
) {
  const menuFilterCount = [
    facets.statuses.length > 0,
    facets.priorities.length > 0,
    facets.kinds.length > 0,
    facets.models.length > 0,
    facets.blockers !== null,
    facets.milestone !== null && milestoneIsFilter(view),
  ].filter(Boolean).length
  return { menuFilterCount, filtersActive: menuFilterCount > 0 || facets.query !== "" }
}

/** This browser's live update choice, and the server default "Auto" means. */
export type LiveUpdatesSetting = {
  choice: LiveChoice
  serverMode: LiveMode
  onChoiceChange: (choice: LiveChoice) => void
}

/** Page-level actions: dialogs, the sheet and the project switcher. */
export type TicketsP2Callbacks = {
  onNewTicket?: (status?: TicketStatus) => void
  onNewProject?: () => void
  /** Rename or delete the active project; absent when there is none. */
  onRenameProject?: () => void
  onDeleteProject?: () => void
  /** The header's "More" menu button; focus returns here after a dialog it opened. */
  projectMenuRef?: RefObject<HTMLButtonElement | null>
  onOpenApiKeys?: () => void
  /** The "Live updates" choice in the More menu. */
  liveUpdates?: LiveUpdatesSetting
  onOpenTicket?: (ticket: TicketDTO) => void
  onNewTicketInStatus?: (status: TicketStatus) => void
  /** Milestones view: a new ticket in this milestone, or with none when null. */
  onNewTicketInMilestone?: (milestone: TicketDTO | null) => void
  /** Milestones view: the new ticket dialog with kind preset to milestone. */
  onNewMilestone?: () => void
  /** Opens the project switcher; otherwise the name renders as a plain title. */
  renderProjectTitle?: (title: string) => ReactNode
}

/** Everything the desktop and phone layouts need to render. */
export type TicketsViewProps = TicketsP2Callbacks & {
  phase: TicketsPhase
  onRetry: () => void
  /** Project name; null while it is not known yet. */
  title: string | null
  subtitle: string | null
  /** True when the active project has no tickets at all. */
  projectEmpty: boolean
  view: TicketsView
  onViewChange: (view: TicketsView) => void
  /** Every ticket of the project, unfiltered (Milestones view totals). */
  tickets: TicketDTO[]
  /** True when the ticket would show under the current filters and search. */
  matchesFilters: (ticket: TicketDTO) => boolean
  /** Visible (filtered) tickets per status, in board order. */
  lanes: Record<TicketStatus, TicketDTO[]>
  /** Statuses shown as columns or lane tabs: the status filter, or all. */
  visibleStatuses: TicketStatus[]
  /** Milestone names, in milestone order (the names of `milestoneOptions`). */
  milestones: string[]
  /** The project's milestone tickets as filter choices, in milestone order. */
  milestoneOptions: MilestoneOption[]
  statuses: TicketStatus[]
  priorities: PriorityFilter[]
  milestone: string | null
  kinds: TicketKind[]
  /** Selected model short names ("Opus 5.5"); empty means all. */
  models: string[]
  /** Model filter choices, most-used first; empty when no ticket has a model. */
  modelOptions: ModelFilterOption[]
  /** Blocked or Ready; null means any. */
  blockers: BlockerFilter | null
  query: string
  /**
   * Any of status, priority, kind, model, blockers, milestone or search is
   * set; on the Board the milestone does not count (`milestoneIsFilter`).
   */
  filtersActive: boolean
  /**
   * How many menu facets (status, priority, kind, model, blockers, milestone)
   * are set; on the Board the milestone does not count.
   */
  menuFilterCount: number
  /** Table only; null means board order. */
  sort: TicketSort | null
  onSortChange: (sort: TicketSort | null) => void
  searchRef: RefObject<HTMLInputElement | null>
  onQueryChange: (query: string) => void
  onStatusesChange: (statuses: TicketStatus[]) => void
  onPrioritiesChange: (priorities: PriorityFilter[]) => void
  onKindsChange: (kinds: TicketKind[]) => void
  onToggleKind: (kind: TicketKind) => void
  onModelsChange: (models: string[]) => void
  onBlockersChange: (blockers: BlockerFilter | null) => void
  onMilestoneChange: (milestone: string | null) => void
  onClearFilters: () => void
  highlightId: string | null
  /** Key of a ticket just created that the filters hide, else null. */
  createdHiddenKey: string | null
  onDismissCreatedHidden: () => void
  /** Clears the filters and rings the hidden new ticket. */
  onShowCreatedHidden: () => void
}
