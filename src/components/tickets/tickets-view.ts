import type { ReactNode, RefObject } from "react"

import type { TicketKind, TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"

/** What the board shows instead of lanes, if anything (spec section 12). */
export type TicketsPhase = "loading" | "error" | "no-projects" | "ready"

/**
 * Callbacks Pass 2 wires up. Every control that triggers one already renders
 * in P1 (except the lane "+", which only renders once its callback is set).
 */
export type TicketsP2Callbacks = {
  onNewTicket?: (status?: TicketStatus) => void
  onNewProject?: () => void
  onOpenApiKeys?: () => void
  onOpenTicket?: (ticket: TicketDTO) => void
  onNewTicketInStatus?: (status: TicketStatus) => void
  /** Opens the project switcher; P1 renders the name as a plain title. */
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
  lanes: Record<TicketStatus, TicketDTO[]>
  milestones: string[]
  milestone: string | null
  kinds: TicketKind[]
  query: string
  filtersActive: boolean
  searchRef: RefObject<HTMLInputElement | null>
  onQueryChange: (query: string) => void
  onMilestoneChange: (milestone: string | null) => void
  onToggleKind: (kind: TicketKind) => void
  onClearFilters: () => void
  highlightId: string | null
}
