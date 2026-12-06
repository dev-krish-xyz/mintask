"use client"

import { useMemo, useState } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"

import { ModelBadge } from "@/components/tickets/model-badge"
import {
  BlockedMark,
  DueDateLabel,
  KIND_META,
  KindIcon,
  PriorityLabel,
  STATUS_META,
  StatusDot,
} from "@/components/tickets/ticket-meta"
import { NoMatches, NoTickets } from "@/components/tickets/ticket-states"
import { ticketExcerpt } from "@/lib/tickets/excerpt"
import type { TicketSort, TicketSortKey } from "@/lib/tickets/filters"
import { progressPercent } from "@/lib/tickets/progress"
import type { TicketStatus } from "@/lib/tickets/status"
import {
  nextTableSort,
  sortTickets,
  tableAriaSort,
} from "@/lib/tickets/table-sort"
import type { TicketDTO } from "@/lib/tickets/types"
import { surfaceClass } from "@/lib/surface"
import { cn } from "@/lib/utils"

/*
 * Table view (board redesign spec section 10). Fixed layout so long titles
 * truncate instead of widening the table; the Task column takes what the
 * fixed columns leave and stays frozen while the wrapper scrolls sideways.
 */

type Column = {
  id: string
  label: string
  sortKey: TicketSortKey | null
  className: string
}

const COLUMNS: readonly Column[] = [
  { id: "task", label: "Task", sortKey: "key", className: "" },
  { id: "status", label: "Status", sortKey: "status", className: "w-[140px]" },
  { id: "priority", label: "Priority", sortKey: "priority", className: "w-[112px]" },
  { id: "due", label: "Due date", sortKey: "due", className: "w-[112px]" },
  { id: "milestone", label: "Milestone", sortKey: null, className: "w-[128px]" },
  { id: "model", label: "Model", sortKey: null, className: "w-[136px]" },
  { id: "progress", label: "Progress", sortKey: "progress", className: "w-[168px]" },
]

/**
 * Desktop: Task gets at least 300px next to 796px of fixed columns.
 * Phone: the 240px frozen Task column plus the same 796px.
 */
const tableClass = (isPhone: boolean) =>
  cn(
    "w-full table-fixed border-separate border-spacing-0 text-left",
    isPhone ? "min-w-[1036px]" : "min-w-[1096px]"
  )

const thClass =
  "sticky top-0 z-[2] h-10 border-b border-border bg-card px-3 text-3 font-medium whitespace-nowrap text-muted-foreground first:pl-4 last:pr-4"

const tdClass =
  "border-b border-border/70 px-3 py-3 align-middle first:pl-4 last:pr-4 [tr:last-child>&]:border-b-0"

/** The frozen Task column; its own background covers the row's. */
const stickyClass = (isPhone: boolean, scrolled: boolean) =>
  cn(
    "sticky left-0 bg-card",
    isPhone && "w-[240px] min-w-[240px]",
    scrolled && "shadow-[1px_0_0_var(--border)]"
  )

export type TicketTableViewProps = {
  /** Visible (filtered) tickets per status, in board order. */
  lanes: Record<TicketStatus, TicketDTO[]>
  statuses: readonly TicketStatus[]
  /** Project name for the table caption. */
  title: string | null
  projectEmpty: boolean
  sort: TicketSort | null
  onSortChange: (sort: TicketSort | null) => void
  highlightId: string | null
  isPhone?: boolean
  className?: string
  onOpenTicket?: (ticket: TicketDTO) => void
  onNewTicket?: (status?: TicketStatus) => void
  onClearFilters: () => void
}

export function TicketTableView({
  lanes,
  statuses,
  title,
  projectEmpty,
  sort,
  onSortChange,
  highlightId,
  isPhone = false,
  className,
  onOpenTicket,
  onNewTicket,
  onClearFilters,
}: TicketTableViewProps) {
  const [scrolled, setScrolled] = useState(false)
  const rows = useMemo(
    () =>
      sortTickets(
        statuses.flatMap((status) => lanes[status]),
        sort
      ),
    [lanes, statuses, sort]
  )

  if (projectEmpty) return <NoTickets onNewTicket={() => onNewTicket?.()} />

  return (
    <div className={cn(surfaceClass, "flex min-h-0 max-h-full flex-col", className)}>
      {/*
       * `relative` makes the scroller the containing block of the sr-only
       * (absolute) labels in the cells; without it they escape the scroller's
       * clip and widen the page's scroll box on phone.
       */}
      <div
        className="no-scrollbar relative min-h-0 flex-1 overflow-auto overscroll-contain"
        onScroll={(event) => setScrolled(event.currentTarget.scrollLeft > 0)}
      >
        <table className={tableClass(isPhone)}>
          <caption className="sr-only">
            {title ? `Tickets in ${title}` : "Tickets"}
          </caption>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <HeaderCell
                  key={column.id}
                  column={column}
                  sort={sort}
                  onSortChange={onSortChange}
                  className={
                    column.id === "task"
                      ? cn(stickyClass(isPhone, scrolled), "z-[3]")
                      : column.className
                  }
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length} className="p-0">
                  {/* Sticky so the message stays in view on a scrolled phone table. */}
                  <div className="sticky left-0 w-full max-w-[calc(100vw-2rem)] px-6 py-16 text-center">
                    <NoMatches
                      text="No tickets match these filters."
                      onClear={onClearFilters}
                    />
                  </div>
                </td>
              </tr>
            ) : (
              rows.map((ticket) => (
                <TableRow
                  key={ticket.id}
                  ticket={ticket}
                  highlighted={highlightId === ticket.id}
                  stickyClassName={stickyClass(isPhone, scrolled)}
                  onOpen={() => onOpenTicket?.(ticket)}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function HeaderCell({
  column,
  sort,
  onSortChange,
  className,
}: {
  column: Column
  sort: TicketSort | null
  onSortChange: (sort: TicketSort | null) => void
  className: string
}) {
  const { sortKey, label } = column
  if (!sortKey) {
    return (
      <th scope="col" className={cn(thClass, className)}>
        {label}
      </th>
    )
  }

  const ariaSort = tableAriaSort(sort, sortKey)
  const active = ariaSort !== "none"

  return (
    <th scope="col" aria-sort={ariaSort} className={cn(thClass, className)}>
      <button
        type="button"
        className={cn(
          "group/sort relative -ml-1.5 inline-flex h-7 items-center before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2 gap-1 rounded-md px-1.5 outline-none transition-colors duration-150 ease-out hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
          active && "text-foreground"
        )}
        onClick={() => onSortChange(nextTableSort(sort, sortKey))}
      >
        {label}
        {ariaSort === "ascending" ? (
          <ArrowUp aria-hidden="true" className="size-3.5" />
        ) : ariaSort === "descending" ? (
          <ArrowDown aria-hidden="true" className="size-3.5" />
        ) : (
          <ArrowUpDown
            aria-hidden="true"
            className="size-3.5 text-muted-foreground/70 opacity-0 transition-opacity duration-150 ease-out group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100"
          />
        )}
      </button>
    </th>
  )
}

function EmptyCell({ label }: { label: string }) {
  return (
    <span className="text-2 text-muted-foreground/60">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}

function TableRow({
  ticket,
  highlighted,
  stickyClassName,
  onOpen,
}: {
  ticket: TicketDTO
  highlighted: boolean
  stickyClassName: string
  onOpen: () => void
}) {
  const excerpt = ticketExcerpt(ticket)
  const progress =
    ticket.kind === "milestone" && ticket.progress && ticket.progress.total > 0
      ? ticket.progress
      : null

  return (
    <tr
      className={cn(
        "group cursor-pointer transition-colors duration-150 ease-out hover:bg-foreground/[0.025]",
        highlighted && "bg-foreground/[0.05] hover:bg-foreground/[0.05]"
      )}
      onClick={onOpen}
    >
      <td
        className={cn(
          tdClass,
          stickyClassName,
          "z-[1] transition-colors duration-150 ease-out",
          // Opaque equivalents of the row tints, since this cell covers the row.
          highlighted
            ? "bg-[color-mix(in_oklch,var(--foreground)_5%,var(--card))]"
            : "group-hover:bg-[color-mix(in_oklch,var(--foreground)_2.5%,var(--card))]"
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <KindIcon kind={ticket.kind} />
          <span className="sr-only">{KIND_META[ticket.kind].label}</span>
          <span className="shrink-0 font-mono text-2 text-muted-foreground tabular-nums">
            {ticket.key}
          </span>
          <button
            type="button"
            data-ticket-id={ticket.key}
            className="min-w-0 truncate rounded-sm text-left text-4 font-bold text-foreground outline-none focus-visible:underline focus-visible:decoration-2 focus-visible:ring-2 focus-visible:ring-ring/50"
            onClick={(event) => {
              event.stopPropagation()
              onOpen()
            }}
          >
            {ticket.title}
          </button>
          <BlockedMark ticket={ticket} />
        </div>
        {excerpt ? (
          <p className="mt-0.5 truncate text-3 text-muted-foreground">
            {excerpt}
          </p>
        ) : null}
      </td>
      <td className={tdClass}>
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-foreground/[0.05] px-2 text-2 font-medium whitespace-nowrap text-foreground dark:bg-white/[0.07]">
          <StatusDot status={ticket.status} />
          {STATUS_META[ticket.status].label}
        </span>
      </td>
      <td className={tdClass}>
        <PriorityLabel priority={ticket.priority} emptyDash />
      </td>
      <td className={tdClass}>
        {ticket.due_date ? (
          <DueDateLabel
            dueDate={ticket.due_date}
            status={ticket.status}
            className="whitespace-nowrap [&>svg]:hidden"
          />
        ) : (
          <EmptyCell label="No due date" />
        )}
      </td>
      <td className={tdClass}>
        {ticket.milestone ? (
          <span className="block truncate text-3 text-muted-foreground">
            {ticket.milestone}
          </span>
        ) : (
          <EmptyCell label="No milestone" />
        )}
      </td>
      <td className={tdClass}>
        {ticket.model ? (
          <ModelBadge
            model={ticket.model}
            className="flex max-w-full"
            logoClassName="size-3.5"
            textClassName="text-3 text-muted-foreground"
            srLabel={false}
          />
        ) : (
          <EmptyCell label="No model" />
        )}
      </td>
      <td className={tdClass}>
        {progress ? (
          <ProgressBar done={progress.done} total={progress.total} />
        ) : (
          <EmptyCell label="No progress" />
        )}
      </td>
    </tr>
  )
}

function ProgressBar({ done, total }: { done: number; total: number }) {
  const percent = progressPercent(done, total)
  return (
    <span
      role="img"
      aria-label={`${done} of ${total} children done`}
      className="inline-flex items-center gap-2"
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-24 overflow-hidden rounded-full bg-foreground/[0.08]"
      >
        <span
          className={cn(
            "block h-full rounded-full",
            done >= total ? "bg-emerald-500 dark:bg-emerald-400" : "bg-foreground/70"
          )}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span
        aria-hidden="true"
        className="w-9 text-right text-2 text-muted-foreground tabular-nums"
      >
        {percent}%
      </span>
    </span>
  )
}

const SKELETON_BARS: Record<string, string> = {
  task: "w-[60%]",
  status: "h-5 w-20",
  priority: "w-14",
  due: "w-14",
  milestone: "w-16",
  model: "w-16",
  progress: "w-28",
}

/** Table loading state: the real header (no sort buttons) and 6 rows. */
export function TableSkeleton({
  isPhone = false,
  className,
}: {
  isPhone?: boolean
  className?: string
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading tickets"
      className={cn(surfaceClass, "flex min-h-0 max-h-full flex-col", className)}
    >
      <div
        aria-hidden="true"
        className="no-scrollbar relative min-h-0 flex-1 overflow-auto overscroll-contain"
      >
        <table className={tableClass(isPhone)}>
          <thead>
            <tr>
              {COLUMNS.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className={cn(
                    thClass,
                    column.id === "task"
                      ? cn(stickyClass(isPhone, false), "z-[3]")
                      : column.className
                  )}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 6 }, (_, row) => (
              <tr key={row}>
                {COLUMNS.map((column) => (
                  <td key={column.id} className={cn(tdClass, "h-[60px]")}>
                    <div
                      className={cn(
                        "h-3 animate-pulse rounded-full bg-foreground/[0.06] motion-reduce:animate-none",
                        SKELETON_BARS[column.id]
                      )}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
