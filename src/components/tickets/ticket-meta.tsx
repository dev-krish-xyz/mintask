import {
  Bug,
  CircleDot,
  FileText,
  Milestone,
  type LucideIcon,
} from "lucide-react"

import type { TicketKind, TicketStatus } from "@/lib/tickets/status"
import { cn } from "@/lib/utils"

/*
 * Muted status and kind colours (spec section 3). Colour only ever lives in
 * the 8px dots and the bug icon tint, always next to a text label.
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
    label: "Backlog",
    dotClassName: "border border-dashed border-foreground/40",
  },
  todo: { label: "To do", dotClassName: "border border-foreground/45" },
  in_progress: { label: "In progress", dotClassName: "bg-amber-500/75" },
  in_review: { label: "In review", dotClassName: "bg-violet-500/70" },
  done: { label: "Done", dotClassName: "bg-emerald-500/70" },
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
      className={cn(
        "size-2 shrink-0 rounded-full",
        STATUS_META[status].dotClassName,
        className
      )}
    />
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
