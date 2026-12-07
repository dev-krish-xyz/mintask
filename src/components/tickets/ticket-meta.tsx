import {
  Ban,
  Bug,
  CalendarDays,
  CircleDot,
  FileText,
  Milestone,
  type LucideIcon,
} from "lucide-react"

import { useBoardTicketIndex } from "@/components/tickets/board-tickets-context"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useToday } from "@/hooks/use-today"
import { blockerState } from "@/lib/tickets/board-blockers"
import { daysBetween, dueState, formatDue } from "@/lib/tickets/due"
import { NO_PRIORITY, type PriorityFilter } from "@/lib/tickets/filters"
import { progressPercent } from "@/lib/tickets/progress"
import {
  STATUS_LABELS,
  type TicketKind,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

/*
 * Status, kind and priority meta (spec section 3). Colour only lives in the
 * 8px dots, the complete progress ring, the bug icon tint and overdue or
 * due-today dates, always next to a text label or `sr-only` text.
 */

export const BOARD_STATUSES: readonly TicketStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
]

export const STATUS_META: Record<
  TicketStatus,
  { label: string; dotClassName: string }
> = {
  backlog: {
    label: STATUS_LABELS.backlog,
    dotClassName: "bg-zinc-400 dark:bg-zinc-500",
  },
  todo: { label: STATUS_LABELS.todo, dotClassName: "bg-sky-500 dark:bg-sky-400" },
  in_progress: {
    label: STATUS_LABELS.in_progress,
    dotClassName: "bg-violet-500 dark:bg-violet-400",
  },
  in_review: {
    label: STATUS_LABELS.in_review,
    dotClassName: "bg-amber-500 dark:bg-amber-400",
  },
  done: {
    label: STATUS_LABELS.done,
    dotClassName: "bg-emerald-500 dark:bg-emerald-400",
  },
}

/** Keyed by priority, plus `none` for tickets without one. */
export const PRIORITY_META: Record<
  PriorityFilter,
  { label: string; menuLabel: string; dotClassName: string; rank: number }
> = {
  high: {
    label: "High",
    menuLabel: "High priority",
    dotClassName: "bg-red-500 dark:bg-red-400",
    rank: 0,
  },
  medium: {
    label: "Medium",
    menuLabel: "Medium priority",
    dotClassName: "bg-amber-500 dark:bg-amber-400",
    rank: 1,
  },
  low: {
    label: "Low",
    menuLabel: "Low priority",
    dotClassName: "bg-zinc-400 dark:bg-zinc-500",
    rank: 2,
  },
  [NO_PRIORITY]: {
    label: "No priority",
    menuLabel: "No priority",
    dotClassName: "border border-dashed border-foreground/35",
    rank: 3,
  },
}

export const KIND_META: Record<
  TicketKind,
  { label: string; icon: LucideIcon; className: string }
> = {
  milestone: {
    label: "Milestone",
    icon: Milestone,
    className: "text-muted-foreground",
  },
  brief: { label: "Brief", icon: FileText, className: "text-muted-foreground" },
  task: { label: "Task", icon: CircleDot, className: "text-muted-foreground" },
  bug: {
    label: "Bug",
    icon: Bug,
    className: "text-rose-500/80 dark:text-rose-400/80",
  },
}

const dotClass = "size-2 shrink-0 rounded-full"

export function StatusDot({
  status,
  className,
}: {
  status: TicketStatus
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(dotClass, STATUS_META[status].dotClassName, className)}
    />
  )
}

const STATUS_ICON_COLOR: Record<TicketStatus, string> = {
  backlog: "text-zinc-400 dark:text-zinc-500",
  todo: "text-sky-500 dark:text-sky-400",
  in_progress: "text-violet-500 dark:text-violet-400",
  in_review: "text-amber-500 dark:text-amber-400",
  done: "text-emerald-500 dark:text-emerald-400",
}

/**
 * Board column title icon: a 14px circle that fills as work moves along
 * (dashed, empty, half, three quarters, checked), in the status colour, so
 * the shape alone tells the stage. Ring r=5.5 with a 1.5 stroke; the pie
 * (r=3) keeps a clear gap inside it so it never reads as the task icon's
 * centre dot. When `active` (the lane holds tickets) the in progress pie
 * sweeps round like a clock hand, filling and emptying without pause, and
 * the in review pie slowly glows and fades. Reduced motion keeps them still.
 */
export function StatusIcon({
  status,
  active = false,
  className,
}: {
  status: TicketStatus
  active?: boolean
  className?: string
}) {
  const ring = (
    <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
  )
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 14 14"
      className={cn("size-3.5 shrink-0", STATUS_ICON_COLOR[status], className)}
    >
      {status === "backlog" ? (
        <circle
          cx="7"
          cy="7"
          r="5.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="2.16 2.16"
          transform="rotate(-80 7 7)"
        />
      ) : status === "done" ? (
        <>
          <circle cx="7" cy="7" r="6.25" fill="currentColor" />
          <path
            d="M4.6 7.2 6.3 8.8 9.4 5.5"
            fill="none"
            className="stroke-background"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          {ring}
          {status === "in_progress" || status === "in_review" ? (
            // A 3px wide stroke on r=1.5 paints the r=3 pie as a wedge that
            // starts at 12 o'clock, so the dash offset sweeps it like a clock.
            <circle
              cx="7"
              cy="7"
              r="1.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              pathLength={100}
              strokeDasharray="100 100"
              strokeDashoffset={status === "in_progress" ? 50 : 25}
              transform="rotate(-90 7 7)"
              className={
                active
                  ? status === "in_progress"
                    ? "mt-status-clock"
                    : "mt-status-breathe"
                  : undefined
              }
            />
          ) : null}
        </>
      )}
    </svg>
  )
}

/** Accepts a ticket's priority (null means none) or a filter value. */
export function PriorityDot({
  priority,
  className,
}: {
  priority: PriorityFilter | null
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        dotClass,
        PRIORITY_META[priority ?? NO_PRIORITY].dotClassName,
        className
      )}
    />
  )
}

/**
 * Dot then label. A null priority renders nothing, or a muted en dash with
 * `sr-only` "No priority" when `emptyDash` is set (the Table).
 */
export function PriorityLabel({
  priority,
  emptyDash = false,
  className,
}: {
  priority: TicketPriority | null
  emptyDash?: boolean
  className?: string
}) {
  if (!priority) {
    if (!emptyDash) return null
    return (
      <span className={cn("text-2 text-muted-foreground/60", className)}>
        <span aria-hidden="true">–</span>
        <span className="sr-only">No priority</span>
      </span>
    )
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-2 text-foreground/80",
        className
      )}
    >
      <PriorityDot priority={priority} />
      {PRIORITY_META[priority].label}
    </span>
  )
}

/** Due date with today and overdue emphasis. Renders nothing without one. */
export function DueDateLabel({
  dueDate,
  status,
  className,
}: {
  dueDate: string | null
  status: TicketStatus
  className?: string
}) {
  // "" until hydrated: the date then renders neutrally, matching the server.
  const today = useToday()
  const state = dueState(dueDate, status, today)
  if (!dueDate || !state) return null
  const overdueDays = state === "overdue" ? daysBetween(dueDate, today) : 0

  return (
    <span
      title={
        state === "overdue"
          ? `Overdue by ${overdueDays} ${overdueDays === 1 ? "day" : "days"}`
          : undefined
      }
      className={cn(
        "inline-flex items-center gap-1 text-2 tabular-nums",
        state === "overdue"
          ? "font-medium text-red-600 dark:text-red-400"
          : state === "today"
            ? "font-medium text-amber-700 dark:text-amber-400"
            : "text-muted-foreground",
        className
      )}
    >
      <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
      {formatDue(dueDate, today)}
      {state === "today" ? <span className="sr-only">, due today</span> : null}
      {state === "overdue" ? <span className="sr-only">, overdue</span> : null}
    </span>
  )
}

/**
 * "Blocked" with a ban icon on a ticket that waits on an open blocker and is
 * not done. Worked out from the live board, so it clears the moment a blocker
 * reaches review or done. Hover lists the open blockers.
 */
export function BlockedMark({
  ticket,
  className,
}: {
  ticket: Pick<TicketDTO, "status" | "blocked" | "blocked_by">
  className?: string
}) {
  const board = useBoardTicketIndex()
  if (ticket.status === "done") return null
  const { blocked, open } = blockerState(ticket, board)
  if (!blocked) return null

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 text-2 font-medium whitespace-nowrap text-rose-600 dark:text-rose-400",
            className
          )}
        >
          <Ban aria-hidden="true" className="size-3.5 shrink-0" />
          <span aria-hidden="true">Blocked</span>
          <span className="sr-only">
            Blocked by {open.map((blocker) => blocker.key).join(", ")}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium">Blocked by</span>
          {open.map((blocker) => (
            <span key={blocker.key} className="truncate">
              <span className="font-mono tabular-nums">{blocker.key}</span>
              {blocker.title ? ` ${blocker.title}` : null}
            </span>
          ))}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}

const RING_RADIUS = 6.5
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

/** Milestone progress: a 16px ring and the percent. Nothing when total is 0. */
export function ProgressRing({
  done,
  total,
  className,
}: {
  done: number
  total: number
  className?: string
}) {
  if (total <= 0) return null
  const ratio = Math.min(1, Math.max(0, done / total))
  const complete = done >= total

  return (
    <span
      role="img"
      aria-label={`${done} of ${total} children done`}
      className={cn("inline-flex shrink-0 items-center gap-1.5", className)}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="size-4 -rotate-90"
        fill="none"
        strokeWidth={2}
      >
        <circle cx={8} cy={8} r={RING_RADIUS} className="stroke-foreground/12" />
        {ratio > 0 ? (
          <circle
            cx={8}
            cy={8}
            r={RING_RADIUS}
            strokeLinecap="round"
            strokeDasharray={`${RING_LENGTH * ratio} ${RING_LENGTH}`}
            className={
              complete
                ? "stroke-emerald-500 dark:stroke-emerald-400"
                : ratio >= 0.5
                  ? "stroke-amber-500 dark:stroke-amber-400"
                  : "stroke-violet-500 dark:stroke-violet-400"
            }
          />
        ) : null}
      </svg>
      <span
        aria-hidden="true"
        className="text-2 text-muted-foreground tabular-nums"
      >
        {progressPercent(done, total)}%
      </span>
    </span>
  )
}

export function KindIcon({
  kind,
  className,
}: {
  kind: TicketKind
  className?: string
}) {
  const meta = KIND_META[kind]
  const Icon = meta.icon
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-3.5 shrink-0", meta.className, className)}
    />
  )
}
