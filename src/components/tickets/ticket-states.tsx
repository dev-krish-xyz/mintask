"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { LayoutGrid, Plus, RotateCw, X } from "lucide-react"

import { BOARD_STATUSES } from "@/components/tickets/ticket-meta"
import { Button } from "@/components/ui/button"
import { surfaceClass } from "@/lib/surface"
import { cn } from "@/lib/utils"

/*
 * Board, List and Table states from spec section 12. The Table skeleton
 * lives in `ticket-table-view.tsx` because it shares the column set.
 */

const skeletonCardClass =
  "animate-pulse rounded-[10px] bg-card/60 ring-1 ring-black/[0.04] motion-reduce:animate-none dark:ring-white/[0.06]"


export function TitleSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-6 w-40 animate-pulse rounded-md bg-foreground/[0.06] motion-reduce:animate-none"
    />
  )
}

const BOARD_SKELETON_HEIGHTS = ["h-[104px]", "h-[128px]", "h-[92px]"]

/** Board loading state: columns without backgrounds, like the board itself. */
export function BoardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading tickets"
      className="no-scrollbar grid min-h-0 flex-1 auto-cols-[minmax(232px,1fr)] grid-flow-col gap-4 overflow-x-auto overscroll-x-contain"
    >
      {BOARD_STATUSES.map((status) => (
        <div key={status} aria-hidden="true" className="flex min-h-0 flex-col">
          <div className="mb-1 flex h-9 shrink-0 items-center pl-1.5">
            <div className="h-5 w-24 animate-pulse rounded-md bg-foreground/[0.06] motion-reduce:animate-none" />
          </div>
          <div className="flex flex-col gap-2.5 p-1">
            {BOARD_SKELETON_HEIGHTS.map((height) => (
              <div
                key={height}
                className={cn(skeletonCardClass, "rounded-[12px]", height)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** List loading state: 8 rows, a title bar and a short bar at the right. */
export function ListSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading tickets"
      className={cn(surfaceClass, "min-h-0 flex-1", className)}
    >
      <div aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => (
          <div
            key={index}
            className="flex h-12 items-center justify-between gap-3 border-b border-border/70 px-4 last:border-b-0"
          >
            <div className="h-3 w-[40%] animate-pulse rounded-full bg-foreground/[0.06] motion-reduce:animate-none" />
            <div className="h-3 w-16 animate-pulse rounded-full bg-foreground/[0.06] motion-reduce:animate-none" />
          </div>
        ))}
      </div>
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
            className="h-9 w-24 shrink-0 animate-pulse rounded-[10px] bg-foreground/[0.06] motion-reduce:animate-none"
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

/**
 * Centered empty or error state on a surface card: a title, one line of
 * body, and an optional action (children) below. Shared with the Projects
 * page and the Milestones view.
 */
export function StateBlock({
  title,
  body,
  alert = false,
  children,
}: {
  title: ReactNode
  body: ReactNode
  /** Announce as an alert (load errors). */
  alert?: boolean
  /** The action, such as a button; it sets its own top margin. */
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
      <p className="text-5 font-semibold text-foreground">
        {title}
      </p>
      <p className="mt-1.5 max-w-[280px] text-3 leading-relaxed text-muted-foreground">
        {body}
      </p>
      {children}
    </div>
  )
}

export function LoadError({
  title = "Couldn't load tickets",
  body = "Check your connection and try again.",
  onRetry,
}: {
  title?: ReactNode
  body?: ReactNode
  onRetry: () => void
}) {
  return (
    <StateBlock alert title={title} body={body}>
      <Button
        type="button"
        variant="outline"
        className="mt-6 h-8 rounded-[10px] px-3.5"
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
        className="mt-6 h-8 rounded-[10px] px-3.5"
        onClick={onNewProject}
      >
        <Plus />
        New project
      </Button>
    </StateBlock>
  )
}

/** No project has the key in the path (projects UI spec section 3.1). */
export function ProjectNotFound({ projectKey }: { projectKey: string }) {
  return (
    <StateBlock
      title="Project not found"
      body={`There is no project with the key ${projectKey}. It may have been deleted.`}
    >
      <Button
        asChild
        variant="outline"
        className="mt-6 h-8 rounded-[10px] px-3.5"
      >
        <Link href="/projects">
          <LayoutGrid />
          All projects
        </Link>
      </Button>
    </StateBlock>
  )
}

/** Empty project in List, Table and the phone Board. */
export function NoTickets({ onNewTicket }: { onNewTicket?: () => void }) {
  return (
    <StateBlock
      title="No tickets yet"
      body="Tickets you and your agents create show up here."
    >
      <Button
        type="button"
        className="mt-6 h-8 rounded-[10px] px-3.5"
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
    <p className={cn("text-3 text-muted-foreground", className)}>
      {text}{" "}
      <Button
        type="button"
        variant="link"
        size="xs"
        className="h-auto px-0 text-3"
        onClick={onClear}
      >
        Clear filters
      </Button>
    </p>
  )
}

/** Moves focus to the visible toolbar Filters button (desktop or phone). */
export function focusFiltersButton() {
  const buttons = document.querySelectorAll<HTMLElement>("[data-tickets-filters]")
  for (const button of buttons) {
    if (button.getClientRects().length > 0) {
      button.focus()
      return
    }
  }
}

const CREATED_HIDDEN_MS = 6000
/** Banner close duration (--mt-dur-exit) plus a frame, before its text empties. */
const BANNER_EXIT_MS = 160

/**
 * The banner key to render: the current one, or the last one while the
 * banner plays its close, so the text does not vanish before it collapses.
 */
function useClosingKey(key: string | null): string | null {
  const [last, setLast] = useState(key)
  // Adjusting state during render, as React recommends over an effect.
  if (key !== null && key !== last) setLast(key)

  useEffect(() => {
    if (key !== null || last === null) return
    const timer = window.setTimeout(() => setLast(null), BANNER_EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [key, last])

  return key ?? last
}

/**
 * Banner open and close (motion spec section 2.4): the height grows from
 * 0fr to 1fr while the content fades and drops 4px. Closing is shorter.
 * Reduced motion keeps the fade and switches the height at once; keyboard
 * actions are instant. Closed content is inert so focus cannot reach it.
 */
function BannerReveal({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      data-open={open ? "" : undefined}
      inert={!open}
      className="group/banner grid grid-rows-[0fr] transition-[grid-template-rows] duration-(--mt-dur-exit) ease-(--mt-ease-out) data-open:grid-rows-[1fr] data-open:duration-(--mt-dur-base) motion-reduce:transition-none [[data-mt-input=keyboard]_&]:transition-none"
    >
      <div className="min-h-0 overflow-hidden">
        <div className="-translate-y-1 opacity-0 transition-[opacity,translate] duration-(--mt-dur-exit) ease-(--mt-ease-out) group-data-open/banner:translate-y-0 group-data-open/banner:opacity-100 group-data-open/banner:duration-(--mt-dur-base) motion-reduce:translate-y-0 [[data-mt-input=keyboard]_&]:transition-none">
          {children}
        </div>
      </div>
    </div>
  )
}

/**
 * "Created CB-12, hidden by filters" note, shown when a new ticket does not
 * match the current filters. Closes on X or after 6 seconds, but the timer
 * pauses while the note is hovered or holds focus (WCAG 2.2.1). The live
 * region stays mounted so screen readers announce the text when it appears.
 */
export function CreatedHiddenBanner({
  ticketKey,
  onClearFilters,
  onDismiss,
  className,
}: {
  /** Null closes the note and leaves only the empty live region. */
  ticketKey: string | null
  onClearFilters: () => void
  onDismiss: () => void
  className?: string
}) {
  const shownKey = useClosingKey(ticketKey)
  const open = ticketKey !== null

  return (
    <div role="status" className="shrink-0">
      <BannerReveal open={open}>
        {shownKey ? (
          // Keyed so each new ticket starts with a fresh timer and pause state.
          <CreatedHiddenNote
            key={shownKey}
            ticketKey={shownKey}
            open={open}
            onClearFilters={onClearFilters}
            onDismiss={onDismiss}
            className={className}
          />
        ) : null}
      </BannerReveal>
    </div>
  )
}

function CreatedHiddenNote({
  ticketKey,
  open,
  onClearFilters,
  onDismiss,
  className,
}: {
  ticketKey: string
  /** False while the note plays its close; its timer stops. */
  open: boolean
  onClearFilters: () => void
  onDismiss: () => void
  className?: string
}) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const paused = hovered || focused

  useEffect(() => {
    if (paused || !open) return
    const timer = window.setTimeout(onDismiss, CREATED_HIDDEN_MS)
    return () => window.clearTimeout(timer)
  }, [paused, open, onDismiss])

  const dismiss = () => {
    onDismiss()
    // The X unmounts with focus on it; land on the Filters button instead.
    window.requestAnimationFrame(focusFiltersButton)
  }

  return (
    <div
      className={cn(
        "mb-3 flex items-center gap-2 rounded-[12px] bg-foreground/[0.06] py-1.5 pr-1.5 pl-3 text-3 text-foreground",
        className
      )}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false)
        }
      }}
    >
      <span className="min-w-0 flex-1 truncate">
        Created {ticketKey}, hidden by filters
      </span>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="rounded-[6px]"
        onClick={onClearFilters}
      >
        Clear filters
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Dismiss"
        className="rounded-[6px] text-muted-foreground hover:text-foreground"
        onClick={dismiss}
      >
        <X />
      </Button>
    </div>
  )
}

/**
 * "Couldn't move CB-12" banner. Closes on X or after 6 seconds. Always
 * mounted, so it can open and close smoothly and the alert region exists
 * before its text arrives.
 */
export function MoveFailedBanner({
  ticketKey,
  onDismiss,
}: {
  /** Null closes the banner. */
  ticketKey: string | null
  onDismiss: () => void
}) {
  const shownKey = useClosingKey(ticketKey)
  const open = ticketKey !== null

  useEffect(() => {
    if (ticketKey === null) return
    const timer = window.setTimeout(onDismiss, 6000)
    return () => window.clearTimeout(timer)
  }, [ticketKey, onDismiss])

  return (
    <div role="alert" className="shrink-0">
      <BannerReveal open={open}>
        {shownKey ? (
          <div className="mb-3 flex items-center gap-2 rounded-[14px] bg-destructive/10 px-3 py-2 text-3 text-destructive">
            <span className="min-w-0 flex-1">
              Couldn&apos;t move {shownKey}. It&apos;s back where it was.
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Dismiss"
              className="rounded-[6px] text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={onDismiss}
            >
              <X />
            </Button>
          </div>
        ) : null}
      </BannerReveal>
    </div>
  )
}
