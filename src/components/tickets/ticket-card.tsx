"use client"

import { useEffect, useState, type ComponentProps } from "react"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GitPullRequest, ListTree, MessageSquare } from "lucide-react"

import { ModelBadge } from "@/components/tickets/model-badge"
import {
  BlockedMark,
  DueDateLabel,
  KIND_META,
  KindIcon,
  PriorityLabel,
  ProgressRing,
} from "@/components/tickets/ticket-meta"
import { ticketExcerpt } from "@/lib/tickets/excerpt"
import { progressPercent } from "@/lib/tickets/progress"
import type { TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

/** The line an empty lane or status group shows when no filters are on (projects UI spec section 8). */
export const EMPTY_LANE_TEXT: Record<TicketStatus, string> = {
  backlog: "Parked ideas live here",
  todo: "Nothing queued",
  in_progress: "Nothing being worked on",
  in_review: "Nothing waiting for you",
  done: "Finished work lands here",
}

// @container: the identity row drops the model name below 280px card width.
export const ticketCardClass =
  "group/card @container relative rounded-[12px] bg-card p-3.5 text-left ring-1 ring-black/[0.06] shadow-[0_1px_2px_oklch(0_0_0/0.04),0_4px_14px_oklch(0_0_0/0.035)] outline-none transition-[box-shadow,opacity] duration-150 ease-out hover:ring-black/[0.1] hover:shadow-[0_1px_2px_oklch(0_0_0/0.05),0_8px_20px_oklch(0_0_0/0.06)] focus-visible:ring-2 focus-visible:ring-ring/60 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)] dark:ring-white/10 dark:hover:ring-white/[0.16]"

export const ticketOverlayClass =
  "cursor-grabbing rotate-[1.5deg] scale-[1.02] ring-black/[0.08] shadow-[0_14px_32px_oklch(0_0_0/0.14)] motion-reduce:rotate-0 motion-reduce:scale-100 dark:shadow-[0_14px_32px_oklch(0_0_0/0.5)]"

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

type TicketCardProps = ComponentProps<"div"> & {
  ticket: TicketDTO
  /** New-card highlight; the caller times it and scrolls. */
  highlighted?: boolean
}

/**
 * The ticket card (board redesign spec section 7), used by the desktop
 * Board and the phone Board. Callers supply role, tabIndex and handlers.
 */
export function TicketCard({
  ticket,
  highlighted = false,
  className,
  ...props
}: TicketCardProps) {
  const excerpt = ticketExcerpt(ticket)
  const progress =
    ticket.kind === "milestone" && ticket.progress && ticket.progress.total > 0
      ? ticket.progress
      : null
  const showMilestone = ticket.milestone !== null && ticket.kind !== "milestone"
  const hasCounts = ticket.child_count > 0 || ticket.note_count > 0
  const showMeta = ticket.priority !== null || ticket.due_date !== null || hasCounts

  return (
    <div
      data-ticket-id={ticket.key}
      className={cn(
        ticketCardClass,
        highlighted && "ring-2 ring-foreground/20 dark:ring-foreground/20",
        className
      )}
      {...props}
    >
      <p
        className={cn(
          "line-clamp-2 text-5 font-bold break-words text-foreground"
        )}
      >
        {ticket.title}
      </p>
      {excerpt ? (
        <p className="mt-1 line-clamp-2 text-3 break-words text-muted-foreground">
          {excerpt}
        </p>
      ) : null}

      <div className="mt-3 flex h-5 min-w-0 items-center gap-2">
        <KindIcon kind={ticket.kind} />
        <span className="sr-only">{KIND_META[ticket.kind].label}</span>
        <span className="shrink-0 font-mono text-2 text-muted-foreground tabular-nums">
          {ticket.key}
        </span>
        <BlockedMark ticket={ticket} />
        {showMilestone ? (
          <span className="max-w-[7rem] shrink-0 truncate rounded-full bg-foreground/[0.06] px-1.5 py-0.5 text-1 font-medium text-muted-foreground">
            {ticket.milestone}
          </span>
        ) : null}
        {ticket.pr_url ? (
          <span className="flex shrink-0">
            <GitPullRequest
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            <span className="sr-only">Has pull request</span>
          </span>
        ) : null}
        {ticket.model ? (
          <ModelBadge
            model={ticket.model}
            className="ml-auto max-w-[45%]"
            logoClassName="size-3.5"
            // 252px content box = 280px card minus its 14px padding each side:
            // logo only there, the name stays for screen readers and the title.
            textClassName="text-1 text-muted-foreground @max-[252px]:sr-only"
          />
        ) : null}
        {progress ? (
          <ProgressRing
            done={progress.done}
            total={progress.total}
            className={ticket.model ? undefined : "ml-auto"}
          />
        ) : null}
      </div>

      {showMeta ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-2">
          <PriorityLabel priority={ticket.priority} />
          {ticket.priority && ticket.due_date ? (
            <span aria-hidden="true" className="text-muted-foreground/60">
              ·
            </span>
          ) : null}
          <DueDateLabel dueDate={ticket.due_date} status={ticket.status} />
          {hasCounts ? (
            <span className="ml-auto flex items-center gap-2.5 text-muted-foreground tabular-nums">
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
          ) : null}
        </div>
      ) : null}
      {ticket.kind === "milestone" ? (
        <MilestoneMark
          done={ticket.progress?.done ?? 0}
          total={ticket.progress?.total ?? 0}
        />
      ) : null}
    </div>
  )
}

/**
 * The milestone card's mark (M7 design spec section 2): a 3px progress line
 * on the bottom edge, clipped by the card's corners, green when complete.
 * Shown on every milestone card, so a milestone with no children shows the
 * bare track. Decorative: the progress ring carries the readable progress.
 */
function MilestoneMark({ done, total }: { done: number; total: number }) {
  const percent = progressPercent(done, total)
  // Off for the first paint so the line renders at its value without a sweep.
  const [animate, setAnimate] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setAnimate(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
    >
      <div
        data-milestone-mark
        className="absolute inset-x-0 bottom-0 h-[3px] bg-foreground/[0.08] dark:bg-white/[0.10]"
      >
        <div
          className={cn(
            "h-full",
            percent === 100
              ? "bg-emerald-500 dark:bg-emerald-400"
              : "bg-foreground/70",
            animate &&
              "transition-[width] duration-(--mt-dur-data) ease-(--mt-ease-out) motion-reduce:transition-none"
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}

/** A board card that drags with dnd-kit. Enter opens it when no drag is active. */
export function SortableTicketCard({
  ticket,
  highlighted,
  className,
  dragActive,
  onOpen,
}: {
  ticket: TicketDTO
  highlighted?: boolean
  /** Extra classes on the card, for example `mt-enter` on a new ticket. */
  className?: string
  dragActive: boolean
  onOpen?: (ticket: TicketDTO) => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: ticket.id, data: { status: ticket.status } })

  return (
    // data-board-card: the board's wheel routing scrolls a lane only while the
    // cursor is on one of its cards (board-wheel.ts).
    <div role="listitem" data-board-card="">
      <TicketCard
        ref={setNodeRef}
        ticket={ticket}
        highlighted={highlighted}
        data-glide-key={ticket.id}
        {...attributes}
        {...listeners}
        tabIndex={0}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={cn(
          "cursor-grab touch-manipulation",
          isDragging && "opacity-40",
          className
        )}
        onClick={() => onOpen?.(ticket)}
        onKeyDown={(event) => {
          listeners?.onKeyDown?.(event)
          if (event.key === "Enter" && !dragActive && !event.defaultPrevented) {
            event.preventDefault()
            onOpen?.(ticket)
          }
        }}
      />
    </div>
  )
}
