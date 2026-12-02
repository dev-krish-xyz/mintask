"use client"

import { useEffect, type ReactNode } from "react"
import { Plus, RotateCw, X } from "lucide-react"

import { BOARD_STATUSES } from "@/components/tickets/ticket-meta"
import { Button } from "@/components/ui/button"
import { surfaceClass } from "@/lib/surface"
import { cn } from "@/lib/utils"

/*
 * Board states from spec section 12.
 */

const skeletonCardClass =
  "animate-pulse rounded-[10px] bg-card/60 ring-1 ring-black/[0.04] motion-reduce:animate-none dark:ring-white/[0.06]"

const SKELETON_HEIGHTS = ["h-[72px]", "h-[88px]", "h-16"]

export function TitleSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-6 w-40 animate-pulse rounded-md bg-foreground/[0.06] motion-reduce:animate-none"
    />
  )
}

export function BoardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading tickets"
      className="no-scrollbar grid min-h-0 flex-1 auto-cols-[minmax(220px,1fr)] grid-flow-col gap-3 overflow-x-auto overscroll-x-contain"
    >
      {BOARD_STATUSES.map((status) => (
        <div
          key={status}
          aria-hidden="true"
          className="flex min-h-0 flex-col gap-2 rounded-[14px] bg-foreground/[0.03] px-2 pt-10 pb-2 dark:bg-white/[0.025]"
        >
          {SKELETON_HEIGHTS.map((height) => (
            <div key={height} className={cn(skeletonCardClass, height)} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function PhoneSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading tickets"
      className="flex min-h-0 flex-1 flex-col"
    >
      <div aria-hidden="true" className="flex shrink-0 gap-1 overflow-hidden px-4 pb-3">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="h-9 w-24 shrink-0 animate-pulse rounded-full bg-foreground/[0.06] motion-reduce:animate-none"
          />
        ))}
      </div>
      <div aria-hidden="true" className="flex flex-col gap-2 px-4">
        {["h-[72px]", "h-[88px]", "h-16", "h-[72px]"].map((height, index) => (
          <div key={index} className={cn(skeletonCardClass, height)} />
        ))}
      </div>
    </div>
  )
}

function StateBlock({
  title,
  body,
  alert = false,
  children,
}: {
  title: string
  body: string
  alert?: boolean
  children?: ReactNode
}) {
  return (
    <div
      role={alert ? "alert" : undefined}
      className={cn(
        surfaceClass,
        "flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-10 text-center sm:py-16"
      )}
    >
      <p className="text-[15px] font-semibold tracking-[-0.025em] text-foreground">
        {title}
      </p>
      <p className="mt-1.5 max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">
        {body}
      </p>
      {children}
    </div>
  )
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <StateBlock
      alert
      title="Couldn't load tickets"
      body="Check your connection and try again."
    >
      <Button
        type="button"
        variant="outline"
        className="mt-6 h-8 rounded-full px-3.5"
        onClick={onRetry}
      >
        <RotateCw />
        Try again
      </Button>
    </StateBlock>
  )
}

export function NoProjects({ onNewProject }: { onNewProject?: () => void }) {
  return (
    <StateBlock
      title="Start your first project"
      body="A project groups tickets under a short key, like CB for CB-12."
    >
      <Button
        type="button"
        className="mt-6 h-8 rounded-full px-3.5"
        onClick={onNewProject}
      >
        <Plus />
        New project
      </Button>
    </StateBlock>
  )
}

export function NoTicketsPhone({ onNewTicket }: { onNewTicket?: () => void }) {
  return (
    <StateBlock
      title="No tickets yet"
      body="Tickets you and your agents create show up here."
    >
      <Button
        type="button"
        className="mt-6 h-8 rounded-full px-3.5"
        onClick={onNewTicket}
      >
        <Plus />
        New ticket
      </Button>
    </StateBlock>
  )
}

export function NoMatches({
  text,
  onClear,
  className,
}: {
  text: string
  onClear: () => void
  className?: string
}) {
  return (
    <p className={cn("text-[13px] text-muted-foreground", className)}>
      {text}{" "}
      <Button
        type="button"
        variant="link"
        size="xs"
        className="h-auto px-0 text-[13px]"
        onClick={onClear}
      >
        Clear filters
      </Button>
    </p>
  )
}

/** "Couldn't move CB-12" banner. Closes on X or after 6 seconds. */
export function MoveFailedBanner({
  ticketKey,
  onDismiss,
}: {
  ticketKey: string
  onDismiss: () => void
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 6000)
    return () => window.clearTimeout(timer)
  }, [ticketKey, onDismiss])

  return (
    <div
      role="alert"
      className="mb-3 flex shrink-0 items-center gap-2 rounded-[10px] bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive"
    >
      <span className="min-w-0 flex-1">
        Couldn&apos;t move {ticketKey}. It&apos;s back where it was.
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Dismiss"
        className="rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={onDismiss}
      >
        <X />
      </Button>
    </div>
  )
}
