"use client"

import { useRef } from "react"
import Link from "next/link"
import {
  ChevronLeft,
  CirclePlus,
  Ellipsis,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react"

import { ThemeToggle } from "@/components/theme-toggle"
import { TicketBoard } from "@/components/tickets/ticket-board"
import { TicketListView } from "@/components/tickets/ticket-list-view"
import {
  BoardSkeleton,
  CreatedHiddenBanner,
  ListSkeleton,
  LoadError,
  MoveFailedBanner,
  NoMatches,
  NoProjects,
  TitleSkeleton,
} from "@/components/tickets/ticket-states"
import {
  TableSkeleton,
  TicketTableView,
} from "@/components/tickets/ticket-table-view"
import {
  TicketToolbar,
  useViewPanelSwap,
  VIEW_PANEL_ID,
  viewTabId,
} from "@/components/tickets/ticket-toolbar"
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
import { useSwapIn } from "@/hooks/use-motion"
import type { TicketStatus } from "@/lib/tickets/status"

type TicketsDesktopProps = TicketsViewProps & {
  /** Active project, so a project switch can fade the header and the view. */
  projectId: string | null
  /** The ticket just created, whose board card plays its entrance once. */
  enteringId: string | null
  moveError: string | null
  onDismissMoveError: () => void
  onMove: (ticketId: string, status: TicketStatus, visibleIds: string[]) => void
  onDragActiveChange?: (active: boolean) => void
}

/** Desktop page: header, toolbar and the current view (spec sections 4, 5, 12). */
export function TicketsDesktop(props: TicketsDesktopProps) {
  const {
    phase,
    title,
    subtitle,
    projectEmpty,
    view,
    lanes,
    visibleStatuses,
    filtersActive,
    moveError,
    onDismissMoveError,
    onRetry,
    onMove,
    onDragActiveChange,
    onClearFilters,
    onStatusesChange,
    onNewTicket,
    onNewProject,
    onRenameProject,
    onDeleteProject,
    projectMenuRef,
    onOpenApiKeys,
    onOpenTicket,
    onNewTicketInStatus,
    renderProjectTitle,
    highlightId,
    sort,
    onSortChange,
    createdHiddenKey,
    onDismissCreatedHidden,
    onShowCreatedHidden,
    projectId,
    enteringId,
  } = props

  const titleRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  useSwapIn(titleRef, projectId ?? "", { variant: "fade", duration: 200 })
  useViewPanelSwap(panelRef, projectId, view, phase)

  const visibleCount = Object.values(lanes).reduce(
    (total, lane) => total + lane.length,
    0
  )
  // List and Table show this inside their own container (spec section 12).
  const noMatches =
    view === "board" &&
    phase === "ready" &&
    !projectEmpty &&
    filtersActive &&
    visibleCount === 0

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden px-6 pt-5 pb-4">
      <header className="mb-5 flex w-full min-w-0 shrink-0 items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="mt-1 rounded-full text-muted-foreground hover:text-foreground"
              >
                <Link href="/" aria-label="Back to today">
                  <ChevronLeft />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Today</TooltipContent>
          </Tooltip>

          <div ref={titleRef} className="min-w-0">
            {title === null ? (
              // One line of the 26px / 1.15 title, so the toolbar below does
              // not shift when the real title replaces the skeleton.
              <div className="flex h-[1.15em] items-center text-[26px]">
                <TitleSkeleton />
              </div>
            ) : renderProjectTitle && phase !== "no-projects" ? (
              renderProjectTitle(title)
            ) : (
              <h1 className="truncate text-[26px] leading-[1.15] font-bold tracking-[-0.04em] text-foreground">
                {title}
              </h1>
            )}
            {subtitle ? (
              <p className="mt-1 text-[13.5px] text-muted-foreground">
                {subtitle}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                ref={projectMenuRef}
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
              {onRenameProject ? (
                <DropdownMenuItem onSelect={() => onRenameProject()}>
                  <Pencil />
                  Rename project…
                </DropdownMenuItem>
              ) : null}
              {onDeleteProject ? (
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => onDeleteProject()}
                >
                  <Trash2 />
                  Delete project…
                </DropdownMenuItem>
              ) : null}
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
                  className="h-9 gap-[7px] rounded-[10px] border border-transparent pr-3.5 pl-3 text-[13.5px] font-[550]"
                  onClick={() => onNewTicket?.()}
                >
                  <CirclePlus className="size-4" />
                  New ticket
                </Button>
              </TooltipTrigger>
              <TooltipContent>Press N</TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </header>

      <TicketToolbar {...props} />

      <MoveFailedBanner ticketKey={moveError} onDismiss={onDismissMoveError} />
      <CreatedHiddenBanner
        ticketKey={createdHiddenKey}
        onClearFilters={onShowCreatedHidden}
        onDismiss={onDismissCreatedHidden}
      />

      {noMatches ? (
        <NoMatches
          className="mb-3 shrink-0"
          text="No tickets match these filters."
          onClear={onClearFilters}
        />
      ) : null}

      {phase === "error" ? (
        <LoadError onRetry={onRetry} />
      ) : phase === "no-projects" ? (
        <NoProjects onNewProject={onNewProject} />
      ) : (
        // Keyed by view so switching starts the new view at the top.
        <div
          key={view}
          ref={panelRef}
          id={VIEW_PANEL_ID}
          role="tabpanel"
          aria-labelledby={viewTabId(view)}
          className="flex min-h-0 flex-1 flex-col outline-none"
        >
          {phase === "loading" ? (
            view === "list" ? (
              <ListSkeleton />
            ) : view === "table" ? (
              <TableSkeleton />
            ) : (
              <BoardSkeleton />
            )
          ) : view === "list" ? (
            <TicketListView
              lanes={lanes}
              statuses={visibleStatuses}
              projectEmpty={projectEmpty}
              filtersActive={filtersActive}
              highlightId={highlightId}
              onOpenTicket={onOpenTicket}
              onNewTicket={onNewTicket}
              onClearFilters={onClearFilters}
            />
          ) : view === "table" ? (
            <TicketTableView
              lanes={lanes}
              statuses={visibleStatuses}
              title={title}
              projectEmpty={projectEmpty}
              sort={sort}
              onSortChange={onSortChange}
              highlightId={highlightId}
              onOpenTicket={onOpenTicket}
              onNewTicket={onNewTicket}
              onClearFilters={onClearFilters}
            />
          ) : (
            <TicketBoard
              lanes={lanes}
              statuses={visibleStatuses}
              projectEmpty={projectEmpty}
              filtersActive={filtersActive}
              highlightId={highlightId}
              enteringId={enteringId}
              onMove={onMove}
              onDragActiveChange={onDragActiveChange}
              onOpenTicket={onOpenTicket}
              onNewTicketInStatus={onNewTicketInStatus}
              onStatusesChange={onStatusesChange}
            />
          )}
        </div>
      )}
    </div>
  )
}
