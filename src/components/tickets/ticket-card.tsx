"use client"

import type { ComponentProps } from "react"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GitPullRequest } from "lucide-react"

import { KIND_META, KindIcon } from "@/components/tickets/ticket-meta"
import type { TicketDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

export const ticketCardClass =
  "group/card relative rounded-[10px] bg-card px-3 py-2.5 text-left shadow-[0_1px_2px_oklch(0_0_0/0.04)] ring-1 ring-black/[0.05] outline-none transition-[box-shadow,opacity] duration-150 hover:ring-black/[0.1] focus-visible:ring-2 focus-visible:ring-ring/50 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)] dark:ring-white/10 dark:hover:ring-white/[0.16]"

export const ticketOverlayClass =
  "scale-[1.02] cursor-grabbing shadow-[0_8px_24px_oklch(0_0_0/0.12)] ring-black/[0.08] motion-reduce:scale-100 dark:shadow-[0_8px_24px_oklch(0_0_0/0.45)]"

type TicketCardProps = ComponentProps<"div"> & {
  ticket: TicketDTO
  /** New-card highlight (spec section 6); the caller times it and scrolls. */
  highlighted?: boolean
}

/** The ticket card. Callers supply role, tabIndex and handlers. */
export function TicketCard({
  ticket,
  highlighted = false,
  className,
  ...props
}: TicketCardProps) {
  const done = ticket.status === "done"
  const progress =
    ticket.kind === "milestone" && ticket.progress && ticket.progress.total > 0
      ? ticket.progress
      : null
  const showFooter = Boolean(ticket.milestone) || progress !== null

  return (
    <div
      data-ticket-id={ticket.key}
      className={cn(
        ticketCardClass,
        highlighted && "ring-foreground/20 dark:ring-foreground/20",
        className
      )}
      {...props}
    >
      <div className="flex items-center gap-1.5">
        <KindIcon kind={ticket.kind} />
        <span className="sr-only">{KIND_META[ticket.kind].label}</span>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          {ticket.key}
        </span>
        {ticket.pr_url ? (
          <span className="ml-auto flex">
            <GitPullRequest
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            <span className="sr-only">Has pull request</span>
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "mt-1 line-clamp-3 text-[13.5px] leading-snug font-medium tracking-[-0.015em] break-words",
          done ? "text-muted-foreground" : "text-foreground"
        )}
      >
        {ticket.title}
      </p>
      {showFooter ? (
        <div className="mt-2 flex items-center gap-2">
          {ticket.milestone ? (
            <span className="max-w-[8rem] truncate rounded-full bg-foreground/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
              {ticket.milestone}
            </span>
          ) : null}
          {progress ? (
            <span className="ml-auto flex items-center gap-1.5">
              <span
                role="progressbar"
                aria-label={`${progress.done} of ${progress.total} children done`}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
                className="relative h-1 w-12 overflow-hidden rounded-full bg-foreground/[0.08] dark:bg-foreground/12"
              >
                <span
                  className="block h-full rounded-full bg-foreground/70"
                  style={{
                    width: `${Math.min(100, (progress.done / progress.total) * 100)}%`,
                  }}
                />
              </span>
              <span
                aria-hidden="true"
                className="text-[11px] text-muted-foreground tabular-nums"
              >
                {progress.done}/{progress.total}
              </span>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** A board card that drags with dnd-kit. Enter opens it when no drag is active. */
export function SortableTicketCard({
  ticket,
  highlighted,
  dragActive,
  onOpen,
}: {
  ticket: TicketDTO
  highlighted?: boolean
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
    <div role="listitem">
      <TicketCard
        ref={setNodeRef}
        ticket={ticket}
        highlighted={highlighted}
        {...attributes}
        {...listeners}
        tabIndex={0}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={cn("touch-manipulation", isDragging && "opacity-40")}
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
