"use client"

import { useRef } from "react"
import Link from "next/link"
import {
  CirclePlus,
  Ellipsis,
  House,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react"

import { ThemeToggle } from "@/components/theme-toggle"
import { LiveUpdatesMenu } from "@/components/tickets/live-updates-menu"
import { TicketBoard } from "@/components/tickets/ticket-board"
import { TicketListView } from "@/components/tickets/ticket-list-view"
import {
  MilestonesSkeleton,
  TicketMilestonesView,
} from "@/components/tickets/ticket-milestones-view"
import {
  BoardSkeleton,
  CreatedHiddenBanner,
  ListSkeleton,
  LoadError,
  MoveFailedBanner,
  NoMatches,
  ProjectNotFound,
  TitleSkeleton,
} from "@/components/tickets/ticket-states"
import {
  TableSkeleton,
  TicketTableView,
} from "@/components/tickets/ticket-table-view"
import {
  ToolbarChips,
  ToolbarSearch,
  toolbarState,
  useViewPanelSwap,
  VIEW_PANEL_ID,
  ViewTabs,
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
import { PROJECTS_PATH } from "@/lib/tickets/project-routes"
import type { TicketStatus } from "@/lib/tickets/status"
import { cn } from "@/lib/utils"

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
    onViewChange,
    tickets,
    matchesFilters,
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
    liveUpdates,
    onOpenTicket,
    onNewTicketInStatus,
    onNewTicketInMilestone,
    onNewMilestone,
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
  // Chip removal falls back to the Filters button when no chip is left.
  const filtersButtonRef = useRef<HTMLButtonElement>(null)
  const { showToolbar, showSearch } = toolbarState(props)
  useSwapIn(titleRef, projectId ?? "", { variant: "fade", duration: 200 })
  useViewPanelSwap(panelRef, projectId, view, phase, props.milestone)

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
    // The page scrolls as a whole in Board and List; Table keeps its own scroll
    // (pinned header row and first column), so its panel stays viewport-tall.
    // A board wider than the window scrolls sideways here too, which is what
    // lets its lane headers stick to the top; the block above the board stays
    // put sideways (sticky left).
    // The top gap is the header's margin, not padding: Chrome pins sticky
    // headers inside the scroller's padding, which left a see-through gap.
    // A size container, so Board lanes can cap their height at 100cqh.
    <div className="flex h-full min-h-0 w-full flex-col overflow-auto overscroll-contain px-6 pb-4 [container-type:size]">
      <div className="sticky left-0 shrink-0">
        {/*
          One grid, so each control renders once. The subtitle ("7 open") sits
          on the title's baseline, so the title block is one line and every
          control centres on it. Below a 1200px page (72rem of
          content inside px-6) the toolbar is a second row: title and actions,
          then tabs and search. From 1200px it all sits on one line, in Tab
          order: title, tabs, search, Filters, then the actions.
        */}
        <header
          className={cn(
            "mt-5 grid w-full min-w-0 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4",
            showToolbar
              ? "mb-4 gap-y-5 [grid-template-areas:'title_actions'_'tabs_search'] @min-[72rem]:grid-cols-[minmax(0,max-content)_auto_minmax(0,1fr)_auto_auto_auto] @min-[72rem]:gap-x-3 @min-[72rem]:[grid-template-areas:'title_tabs_._search_divider_actions']"
              : "mb-5 [grid-template-areas:'title_actions']"
          )}
        >
          <div
            ref={titleRef}
            className="flex min-w-0 items-baseline gap-2 [grid-area:title]"
          >
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-baseline gap-2"
            >
              <Link
                href={PROJECTS_PATH}
                className="-ml-1.5 shrink-0 rounded-lg px-1.5 text-6 font-semibold text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                Projects
              </Link>
              <span
                aria-hidden="true"
                className="shrink-0 text-6 text-muted-foreground/50"
              >
                /
              </span>
              {title === null ? (
                // One line of the text-6 title (26px line), so the header does
                // not change height when the real title replaces the skeleton.
                // On the wide one-line header the tabs follow the title's
                // width, so they move with the project name.
                <div className="flex h-[26px] items-center self-center text-6">
                  <TitleSkeleton />
                </div>
              ) : renderProjectTitle ? (
                renderProjectTitle(title)
              ) : (
                <h1 className="min-w-0 truncate text-6 font-bold text-foreground">
                  {title}
                </h1>
              )}
            </nav>
            {subtitle ? (
              <p className="shrink-0 text-4 whitespace-nowrap text-muted-foreground">
                {subtitle}
              </p>
            ) : null}
          </div>

          {showToolbar ? (
            <ViewTabs
              view={view}
              onViewChange={onViewChange}
              className="justify-self-start [grid-area:tabs] @min-[72rem]:ml-3"
            />
          ) : null}
          <ToolbarSearch
            {...props}
            filtersButtonRef={filtersButtonRef}
            className="justify-self-end [grid-area:search]"
          />
          {showSearch ? (
            <span
              aria-hidden="true"
              className="hidden h-5 w-px bg-border [grid-area:divider] @min-[72rem]:block"
            />
          ) : null}

          <div className="flex shrink-0 items-center gap-1.5 justify-self-end [grid-area:actions]">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  asChild
                  variant="ghost"
                  size="icon"
                  className="rounded-full text-muted-foreground hover:text-foreground"
                >
                  <Link href="/" aria-label="Home">
                    <House />
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Home</TooltipContent>
            </Tooltip>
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
              <DropdownMenuContent align="end" className="min-w-60">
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
                {liveUpdates ? <LiveUpdatesMenu setting={liveUpdates} /> : null}
              </DropdownMenuContent>
            </DropdownMenu>
            <ThemeToggle />
            {phase !== "not-found" ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    className="h-9 gap-[7px] rounded-[10px] border border-transparent pr-3.5 pl-3 text-3 font-[550]"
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

        <ToolbarChips
          {...props}
          filtersButtonRef={filtersButtonRef}
          className="mb-3"
        />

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
      </div>

      {phase === "error" ? (
        <LoadError onRetry={onRetry} />
      ) : phase === "not-found" ? (
        <ProjectNotFound projectKey={title ?? ""} />
      ) : (
        // Keyed by view so switching starts the new view at the top.
        <div
          key={view}
          ref={panelRef}
          id={VIEW_PANEL_ID}
          role="tabpanel"
          aria-labelledby={viewTabId(view)}
          className={cn(
            "flex flex-1 flex-col outline-none",
            view === "table" && "min-h-0"
          )}
        >
          {phase === "loading" ? (
            view === "milestones" ? (
              <MilestonesSkeleton />
            ) : view === "list" ? (
              <ListSkeleton />
            ) : view === "table" ? (
              <TableSkeleton />
            ) : (
              <BoardSkeleton />
            )
          ) : view === "milestones" ? (
            <TicketMilestonesView
              tickets={tickets}
              matchesFilters={matchesFilters}
              filtersActive={filtersActive}
              projectEmpty={projectEmpty}
              highlightId={highlightId}
              onOpenTicket={onOpenTicket}
              onNewTicket={onNewTicket}
              onNewTicketInMilestone={onNewTicketInMilestone}
              onNewMilestone={onNewMilestone}
              onClearFilters={onClearFilters}
            />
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
              milestone={props.milestone}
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
