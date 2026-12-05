import type { ReactNode, RefObject } from "react"

import type { LiveChoice, LiveMode } from "@/lib/live/mode"
import type {
  ModelFilterOption,
  PriorityFilter,
  TicketSort,
} from "@/lib/tickets/filters"
import type { TicketKind, TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"

/** What the page shows instead of a view, if anything (spec section 12). */
export type TicketsPhase = "loading" | "error" | "no-projects" | "ready"

export const TICKET_VIEWS = ["board", "list", "table"] as const

export type TicketsView = (typeof TICKET_VIEWS)[number]

export const VIEW_LABELS: Record<TicketsView, string> = {
  board: "Board",
  list: "List",
  table: "Table",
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
  /** Visible (filtered) tickets per status, in board order. */
  lanes: Record<TicketStatus, TicketDTO[]>
  /** Statuses shown as columns or lane tabs: the status filter, or all. */
  visibleStatuses: TicketStatus[]
  milestones: string[]
  statuses: TicketStatus[]
  priorities: PriorityFilter[]
  milestone: string | null
  kinds: TicketKind[]
  /** Selected model short names ("Opus 5.5"); empty means all. */
  models: string[]
  /** Model filter choices, most-used first; empty when no ticket has a model. */
  modelOptions: ModelFilterOption[]
  query: string
  /** Any of status, priority, kind, model, milestone or search is set. */
  filtersActive: boolean
  /** How many menu facets (status, priority, kind, model, milestone) are set. */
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
  onMilestoneChange: (milestone: string | null) => void
  onClearFilters: () => void
  highlightId: string | null
  /** Key of a ticket just created that the filters hide, else null. */
  createdHiddenKey: string | null
  onDismissCreatedHidden: () => void
  /** Clears the filters and rings the hidden new ticket. */
  onShowCreatedHidden: () => void
}
