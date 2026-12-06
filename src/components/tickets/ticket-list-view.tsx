"use client"

import { useMemo, useRef } from "react"
import { CirclePlus, ListTree, MessageSquare } from "lucide-react"

import { ModelBadge } from "@/components/tickets/model-badge"
import { EMPTY_LANE_TEXT } from "@/components/tickets/ticket-card"
import {
  BOARD_STATUSES,
  BlockedMark,
  DueDateLabel,
  KIND_META,
  KindIcon,
  PRIORITY_META,
  PriorityDot,
  PriorityLabel,
  ProgressRing,
  STATUS_META,
  StatusDot,
  StatusIcon,
} from "@/components/tickets/ticket-meta"
import { NoMatches, NoTickets } from "@/components/tickets/ticket-states"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useDoneGlow } from "@/hooks/use-motion"
import { ticketExcerpt } from "@/lib/tickets/excerpt"
import type { LaneEntry } from "@/lib/tickets/lane-changes"
import type { TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"
import { surfaceClass, surfaceScrollClass } from "@/lib/surface"
import { cn } from "@/lib/utils"

export type TicketListViewProps = {
  /** Visible (filtered) tickets per status, in board order. */
  lanes: Record<TicketStatus, TicketDTO[]>
  /** Groups to show, in board order (the status filter, or all five). */
  statuses: readonly TicketStatus[]
  projectEmpty: boolean
  filtersActive: boolean
  highlightId: string | null
  isPhone?: boolean
  className?: string
  onOpenTicket?: (ticket: TicketDTO) => void
  onNewTicket?: (status?: TicketStatus) => void
  onClearFilters: () => void
}

const rowClass =
  "grid w-full cursor-pointer items-center gap-3 px-4 text-left transition-colors duration-150 ease-out hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

/**
 * List view (board redesign spec section 9): tickets grouped by status with
 * sticky group headers. Rows are buttons, so Enter and Space open them.
 */
export function TicketListView({
  lanes,
  statuses,
  projectEmpty,
  filtersActive,
  highlightId,
  isPhone = false,
  className,
  onOpenTicket,
  onNewTicket,
  onClearFilters,
}: TicketListViewProps) {
  // Rows reorder instantly; a row that moves into Done glows.
  const containerRef = useRef<HTMLDivElement>(null)
  const entries = useMemo<LaneEntry[]>(
    () =>
      BOARD_STATUSES.flatMap((status) =>
        lanes[status].map((ticket) => ({ id: ticket.id, status }))
      ),
    [lanes]
  )
  useDoneGlow(containerRef, entries)

  if (projectEmpty) return <NoTickets onNewTicket={() => onNewTicket?.()} />

  // Filtering hides empty groups; otherwise they stay with a quiet row.
  const groups = filtersActive
    ? statuses.filter((status) => lanes[status].length > 0)
    : statuses

  return (
    // Phone: hug the rows (flex-initial) and cap at the panel height, so a long
    // list scrolls inside the card. Desktop: the page scrolls; overflow-clip
    // (not hidden) keeps the group headers sticky to the page scroller.
    <div
      ref={containerRef}
      className={cn(
        isPhone
          ? cn(surfaceScrollClass, "max-h-full flex-initial")
          : cn(surfaceClass, "overflow-clip"),
        className
      )}
    >
      {groups.length === 0 ? (
        <NoMatches
          className="px-6 py-16 text-center"
          text="No tickets match these filters."
          onClear={onClearFilters}
        />
      ) : (
        groups.map((status, index) => (
          <ListGroup
            key={status}
            status={status}
            tickets={lanes[status]}
            first={index === 0}
            highlightId={highlightId}
            isPhone={isPhone}
            onOpenTicket={onOpenTicket}
            onNewTicket={onNewTicket}
          />
        ))
      )}
    </div>
  )
}

function ListGroup({
  status,
  tickets,
  first,
  highlightId,
  isPhone,
  onOpenTicket,
  onNewTicket,
}: {
  status: TicketStatus
  tickets: TicketDTO[]
  first: boolean
  highlightId: string | null
  isPhone: boolean
  onOpenTicket?: (ticket: TicketDTO) => void
  onNewTicket?: (status?: TicketStatus) => void
}) {
  const label = STATUS_META[status].label
  const headingId = `ticket-list-group-${status}`

  return (
    <section aria-labelledby={headingId}>
      <header
        className={cn(
          "sticky top-0 z-[1] flex h-10 items-center gap-2 border-b border-border bg-card/95 px-4 backdrop-blur-sm",
          !first && "border-t"
        )}
      >
        <StatusDot status={status} />
        <h2 id={headingId} className="text-3 font-semibold text-foreground">
          {label}
        </h2>
        <span className="text-2 text-muted-foreground tabular-nums">
          {tickets.length}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`New ticket in ${label}`}
              className={cn(
                "ml-auto text-muted-foreground hover:text-foreground",
                // Phone: extend the 28px button to a 44px hit area.
                isPhone && "relative before:absolute before:-inset-2"
              )}
              onClick={() => onNewTicket?.(status)}
            >
              <CirclePlus className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>New ticket</TooltipContent>
        </Tooltip>
      </header>

      {tickets.length === 0 ? (
        <p className="px-4 py-3 text-3 text-muted-foreground/80">
          {EMPTY_LANE_TEXT[status]}
        </p>
      ) : (
        <div role="list" aria-labelledby={headingId}>
          {tickets.map((ticket) => (
            <div
              key={ticket.id}
              role="listitem"
              className="border-b border-border/70 last:border-b-0"
            >
              {isPhone ? (
                <PhoneRow
                  ticket={ticket}
                  highlighted={highlightId === ticket.id}
                  onOpen={() => onOpenTicket?.(ticket)}
                />
              ) : (
                <DesktopRow
                  ticket={ticket}
                  highlighted={highlightId === ticket.id}
                  onOpen={() => onOpenTicket?.(ticket)}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export type RowProps = {
  ticket: TicketDTO
  highlighted: boolean
  onOpen: () => void
  /**
   * What leads the key: the kind icon (List, grouped by status) or the
   * status icon (Milestones view, where rows are not grouped by status).
   */
  leading?: "kind" | "status"
  /** False drops the milestone chip, for views whose section names it. */
  showMilestone?: boolean
}

function KeyLabel({
  ticket,
  leading,
  className,
}: {
  ticket: TicketDTO
  leading: "kind" | "status"
  className?: string
}) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      {leading === "status" ? (
        <>
          <StatusIcon status={ticket.status} />
          <span className="sr-only">{STATUS_META[ticket.status].label}</span>
        </>
      ) : (
        <>
          <KindIcon kind={ticket.kind} />
          <span className="sr-only">{KIND_META[ticket.kind].label}</span>
        </>
      )}
      <span className="truncate font-mono text-2 text-muted-foreground tabular-nums">
        {ticket.key}
      </span>
      {/* Bugs keep their icon when status leads; other kinds show none. */}
      {leading === "status" && ticket.kind === "bug" ? (
        <>
          <KindIcon kind="bug" />
          <span className="sr-only">{KIND_META.bug.label}</span>
        </>
      ) : null}
    </span>
  )
}

/** Done rows read quieter where they mix with open work (Milestones view). */
function titleTone(ticket: TicketDTO, leading: "kind" | "status") {
  return leading === "status" && ticket.status === "done"
    ? "text-muted-foreground"
    : "text-foreground"
}

export function DesktopRow({
  ticket,
  highlighted,
  onOpen,
  leading = "kind",
  showMilestone: milestoneSlot = true,
}: RowProps) {
  const excerpt = ticketExcerpt(ticket)
  const progress =
    ticket.kind === "milestone" && ticket.progress && ticket.progress.total > 0
      ? ticket.progress
      : null
  const showMilestone = ticket.milestone !== null && ticket.kind !== "milestone"

  return (
    <button
      type="button"
      data-ticket-id={ticket.key}
      data-glide-key={ticket.id}
      className={cn(
        rowClass,
        "h-12 grid-cols-[88px_minmax(0,1fr)_auto]",
        highlighted && "bg-foreground/[0.05]"
      )}
      onClick={onOpen}
    >
      <KeyLabel ticket={ticket} leading={leading} />

      <span className="flex min-w-0 items-baseline gap-2">
        <span
          className={cn(
            "truncate text-4 font-semibold min-[1100px]:max-w-[60%] min-[1100px]:shrink-0",
            titleTone(ticket, leading)
          )}
        >
          {ticket.title}
        </span>
        <BlockedMark ticket={ticket} className="self-center" />
        {excerpt ? (
          <span
            aria-hidden="true"
            className="hidden min-w-0 truncate text-3 text-muted-foreground min-[1100px]:block"
          >
            {excerpt}
          </span>
        ) : null}
      </span>

      <span className="flex items-center gap-4">
        {/* Hidden below 1100px so the title keeps its room on narrow screens. */}
        <span className="hidden w-[112px] min-w-0 min-[1100px]:flex">
          {ticket.model ? (
            <ModelBadge
              model={ticket.model}
              logoClassName="size-3.5"
              textClassName="text-2 text-muted-foreground"
            />
          ) : null}
        </span>
        {milestoneSlot ? (
          <span className="flex w-[96px] min-w-0">
            {showMilestone ? (
              <span className="max-w-full truncate rounded-full bg-foreground/[0.06] px-1.5 py-0.5 text-1 font-medium text-muted-foreground">
                {ticket.milestone}
              </span>
            ) : null}
          </span>
        ) : null}
        <span className="flex w-[76px]">
          <PriorityLabel priority={ticket.priority} />
        </span>
        <span className="flex w-[72px] whitespace-nowrap">
          <DueDateLabel dueDate={ticket.due_date} status={ticket.status} />
        </span>
        <span className="flex w-[52px]">
          {progress ? (
            <ProgressRing done={progress.done} total={progress.total} />
          ) : null}
        </span>
        <span className="flex w-[64px] items-center justify-end gap-2.5 text-2 text-muted-foreground tabular-nums">
          {ticket.child_count > 0 ? (
            <span className="inline-flex items-center gap-1">
              <ListTree aria-hidden="true" className="size-3.5" />
              <span aria-hidden="true">{ticket.child_count}</span>
              <span className="sr-only">
                {plural(ticket.child_count, "child ticket", "child tickets")}
              </span>
            </span>
          ) : null}
          {ticket.note_count > 0 ? (
            <span className="inline-flex items-center gap-1">
              <MessageSquare aria-hidden="true" className="size-3.5" />
              <span aria-hidden="true">{ticket.note_count}</span>
              <span className="sr-only">
                {plural(ticket.note_count, "note", "notes")}
              </span>
            </span>
          ) : null}
        </span>
      </span>
    </button>
  )
}

/** Phone: title on line one, key, due date and model on line two, priority dot. */
export function PhoneRow({
  ticket,
  highlighted,
  onOpen,
  leading = "kind",
}: RowProps) {
  return (
    <button
      type="button"
      data-ticket-id={ticket.key}
      data-glide-key={ticket.id}
      className={cn(
        rowClass,
        "h-14 grid-cols-[minmax(0,1fr)_auto]",
        highlighted && "bg-foreground/[0.05]"
      )}
      onClick={onOpen}
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cn("truncate text-4 font-semibold", titleTone(ticket, leading))}
        >
          {ticket.title}
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <KeyLabel
            ticket={ticket}
            leading={leading}
            className={cn("shrink-0", leading === "status" ? "w-[88px]" : "w-[72px]")}
          />
          <BlockedMark ticket={ticket} />
          <DueDateLabel
            dueDate={ticket.due_date}
            status={ticket.status}
            className="whitespace-nowrap"
          />
          {ticket.model ? (
            <ModelBadge
              model={ticket.model}
              logoClassName="size-3"
              textClassName="text-1 text-muted-foreground"
            />
          ) : null}
        </span>
      </span>
      {ticket.priority ? (
        <span className="flex items-center">
          <PriorityDot priority={ticket.priority} />
          <span className="sr-only">{PRIORITY_META[ticket.priority].menuLabel}</span>
        </span>
      ) : null}
    </button>
  )
}
