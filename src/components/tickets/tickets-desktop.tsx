"use client"

import Link from "next/link"
import { ChevronLeft, Ellipsis, KeyRound, Plus } from "lucide-react"

import { ThemeToggle } from "@/components/theme-toggle"
import { TicketBoard } from "@/components/tickets/ticket-board"
import { TicketFilterRow } from "@/components/tickets/ticket-filters"
import {
  BoardSkeleton,
  LoadError,
  MoveFailedBanner,
  NoMatches,
  NoProjects,
  TitleSkeleton,
} from "@/components/tickets/ticket-states"
import type { TicketsViewProps } from "@/components/tickets/tickets-view"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { TicketStatus } from "@/lib/tickets/status"

type TicketsDesktopProps = TicketsViewProps & {
  moveError: string | null
  onDismissMoveError: () => void
  onMove: (ticketId: string, status: TicketStatus, visibleIds: string[]) => void
  onDragActiveChange?: (active: boolean) => void
}

/** Desktop page: header, filter row and board (spec sections 4, 5, 12). */
export function TicketsDesktop(props: TicketsDesktopProps) {
  const {
    phase,
    title,
    subtitle,
    projectEmpty,
    lanes,
    filtersActive,
    moveError,
    onDismissMoveError,
    onRetry,
    onMove,
    onDragActiveChange,
    onClearFilters,
    onNewTicket,
    onNewProject,
    onOpenApiKeys,
    onOpenTicket,
    onNewTicketInStatus,
    renderProjectTitle,
    highlightId,
  } = props

  const visibleCount = Object.values(lanes).reduce(
    (total, lane) => total + lane.length,
    0
  )
  const showFilters = phase === "ready" && !projectEmpty
  const noMatches = showFilters && filtersActive && visibleCount === 0

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden px-4 pt-4 pb-4 sm:px-6">
      <header className="mb-4 flex w-full min-w-0 shrink-0 items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="mt-0.5 rounded-full text-muted-foreground hover:text-foreground"
              >
                <Link href="/" aria-label="Back to today">
                  <ChevronLeft />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Today</TooltipContent>
          </Tooltip>

          <div className="min-w-0">
            {title === null ? (
              <div className="py-0.5">
                <TitleSkeleton />
              </div>
            ) : renderProjectTitle && phase !== "no-projects" ? (
              renderProjectTitle(title)
            ) : (
              <h1 className="truncate text-[22px] font-semibold tracking-[-0.035em] text-foreground">
                {title}
              </h1>
            )}
            {subtitle ? (
              <p className="mt-1 text-[13px] text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="More"
                className="rounded-full text-muted-foreground hover:text-foreground"
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem onSelect={() => onNewProject?.()}>
                <Plus />
                New project
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onOpenApiKeys?.()}>
                <KeyRound />
                API keys
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <ThemeToggle />
          {phase !== "no-projects" ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  className="h-8 rounded-full px-3.5"
                  onClick={() => onNewTicket?.()}
                >
                  <Plus />
                  New ticket
                </Button>
              </TooltipTrigger>
              <TooltipContent>Press N</TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </header>

      {showFilters ? <TicketFilterRow {...props} /> : null}

      {moveError ? (
        <MoveFailedBanner ticketKey={moveError} onDismiss={onDismissMoveError} />
      ) : null}

      {noMatches ? (
        <NoMatches
          className="mb-3 shrink-0"
          text="No tickets match these filters."
          onClear={onClearFilters}
        />
      ) : null}

      {phase === "loading" ? (
        <BoardSkeleton />
      ) : phase === "error" ? (
        <LoadError onRetry={onRetry} />
      ) : phase === "no-projects" ? (
        <NoProjects onNewProject={onNewProject} />
      ) : (
        <TicketBoard
          lanes={lanes}
          projectEmpty={projectEmpty}
          filtersActive={filtersActive}
          highlightId={highlightId}
          onMove={onMove}
          onDragActiveChange={onDragActiveChange}
          onOpenTicket={onOpenTicket}
          onNewTicketInStatus={onNewTicketInStatus}
        />
      )}
    </div>
  )
}
