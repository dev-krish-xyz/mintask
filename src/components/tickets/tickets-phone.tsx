"use client"

import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react"
import Link from "next/link"
import {
  ChevronLeft,
  Ellipsis,
  KeyRound,
  ListFilter,
  Moon,
  Pencil,
  Plus,
  Search,
  Sun,
  Trash2,
} from "lucide-react"
import { useTheme } from "next-themes"

import { TicketCard } from "@/components/tickets/ticket-card"
import {
  FilterMenuItems,
  filterSummary,
} from "@/components/tickets/ticket-filters"
import { TicketListView } from "@/components/tickets/ticket-list-view"
import { STATUS_META, StatusDot } from "@/components/tickets/ticket-meta"
import {
  CreatedHiddenBanner,
  ListSkeleton,
  LoadError,
  NoMatches,
  NoProjects,
  NoTickets,
  PhoneSkeleton,
} from "@/components/tickets/ticket-states"
import {
  TableSkeleton,
  TicketTableView,
} from "@/components/tickets/ticket-table-view"
import {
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
import { Input } from "@/components/ui/input"
import { useSlidingIndicator, useSwapIn } from "@/hooks/use-motion"
import type { TicketStatus } from "@/lib/tickets/status"
import { cn } from "@/lib/utils"

const ITEM = "min-h-11"

/** Bottom room for the home indicator, on whatever scrolls last. */
const SAFE_BOTTOM = "pb-[calc(1.5rem+env(safe-area-inset-bottom))]"

type TicketsPhoneProps = TicketsViewProps & {
  /** Selected Board lane tab (`?lane=`), always one of `visibleStatuses`. */
  lane: TicketStatus
  onLaneChange: (lane: TicketStatus) => void
  /** Active project, so a project switch can fade the view. */
  projectId: string | null
  /** The ticket just created, whose lane card plays its entrance once. */
  enteringId: string | null
}

const noopSubscribe = () => () => {}

/** Phone page (board redesign spec section 11). No drag. */
export function TicketsPhone(props: TicketsPhoneProps) {
  const {
    phase,
    title,
    projectEmpty,
    view,
    onViewChange,
    lanes,
    visibleStatuses,
    query,
    filtersActive,
    menuFilterCount,
    sort,
    onSortChange,
    searchRef,
    lane,
    onLaneChange,
    onQueryChange,
    onClearFilters,
    onRetry,
    onNewTicket,
    onNewProject,
    onRenameProject,
    onDeleteProject,
    projectMenuRef,
    onOpenApiKeys,
    onOpenTicket,
    renderProjectTitle,
    highlightId,
    createdHiddenKey,
    onDismissCreatedHidden,
    onShowCreatedHidden,
    projectId,
    enteringId,
  } = props

  const panelRef = useRef<HTMLDivElement>(null)
  const lanePanelRef = useRef<HTMLDivElement>(null)
  useViewPanelSwap(panelRef, projectId, view, phase)
  // Content enters from the side of travel: a lane further right slides in from the right.
  useSwapIn(lanePanelRef, lane, {
    variant: (previous, next) =>
      visibleStatuses.indexOf(next) > visibleStatuses.indexOf(previous)
        ? "from-right"
        : "from-left",
  })

  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  )
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = mounted && resolvedTheme === "dark"

  const summary = filterSummary(props)
  const ready = phase === "ready"
  const tickets = lanes[lane]
  const label = STATUS_META[lane].label

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 items-center gap-1 px-4 pt-3 pb-2">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="rounded-full text-muted-foreground hover:text-foreground"
        >
          <Link href="/" aria-label="Back to today">
            <ChevronLeft />
          </Link>
        </Button>
        {title === null ? (
          <div className="min-w-0 flex-1">
            <div
              aria-hidden="true"
              className="h-5 w-32 animate-pulse rounded-md bg-foreground/[0.06] motion-reduce:animate-none"
            />
          </div>
        ) : renderProjectTitle && phase !== "no-projects" ? (
          <div className="min-w-0 flex-1">{renderProjectTitle(title)}</div>
        ) : (
          <h1 className="min-w-0 flex-1 truncate text-[20px] font-bold tracking-[-0.035em] text-foreground">
            {title}
          </h1>
        )}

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
            <DropdownMenuItem className={ITEM} onSelect={() => onNewProject?.()}>
              <Plus />
              New project
            </DropdownMenuItem>
            {onRenameProject ? (
              <DropdownMenuItem className={ITEM} onSelect={() => onRenameProject()}>
                <Pencil />
                Rename project…
              </DropdownMenuItem>
            ) : null}
            {onDeleteProject ? (
              <DropdownMenuItem
                className={ITEM}
                variant="destructive"
                onSelect={() => onDeleteProject()}
              >
                <Trash2 />
                Delete project…
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem className={ITEM} onSelect={() => onOpenApiKeys?.()}>
              <KeyRound />
              API keys
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={ITEM}
              disabled={!mounted}
              onSelect={() => setTheme(isDark ? "light" : "dark")}
            >
              {isDark ? <Sun /> : <Moon />}
              {isDark ? "Light mode" : "Dark mode"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {phase !== "no-projects" ? (
          <Button
            type="button"
            aria-label="New ticket"
            className="size-9 rounded-[10px]"
            onClick={() => onNewTicket?.(view === "board" ? lane : undefined)}
          >
            <Plus className="size-4" />
          </Button>
        ) : null}
      </header>

      {phase !== "no-projects" ? (
        <div className="shrink-0 px-4 pb-3">
          <ViewTabs
            view={view}
            onViewChange={onViewChange}
            className="grid w-full grid-cols-3"
            tabClassName="h-8"
          />
        </div>
      ) : null}

      {ready && !projectEmpty ? (
        <div className="flex shrink-0 gap-2 px-4 pb-3">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={searchRef}
              type="search"
              value={query}
              placeholder="Search tickets"
              aria-label="Search tickets"
              className="h-10 rounded-[12px] bg-card pr-3 pl-9 text-[14px] shadow-[0_1px_2px_oklch(0_0_0/0.04)]"
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return
                event.preventDefault()
                if (query) onQueryChange("")
                else event.currentTarget.blur()
              }}
            />
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                data-tickets-filters=""
                aria-label={
                  menuFilterCount > 0
                    ? `Filters, ${menuFilterCount} active`
                    : undefined
                }
                className="h-10 shrink-0 gap-2 rounded-[12px] bg-card px-3 text-[13px] font-medium"
              >
                <ListFilter className="size-4" />
                Filters
                {menuFilterCount > 0 ? (
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground px-1 text-[11px] font-semibold text-background tabular-nums"
                  >
                    {menuFilterCount}
                  </span>
                ) : null}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={6}
              className="max-h-[min(70dvh,34rem)] w-[min(18rem,calc(100vw-2rem))]"
            >
              <FilterMenuItems {...props} milestoneInline itemClassName={ITEM} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}

      {ready && filtersActive ? (
        <p className="shrink-0 truncate px-4 pb-2 text-[12px] text-muted-foreground">
          Filtered: {summary}{" "}
          <Button
            type="button"
            variant="link"
            size="xs"
            className="h-auto px-0 text-[12px]"
            onClick={onClearFilters}
          >
            Clear
          </Button>
        </p>
      ) : null}

      <CreatedHiddenBanner
        ticketKey={createdHiddenKey}
        onClearFilters={onShowCreatedHidden}
        onDismiss={onDismissCreatedHidden}
        className="mx-4 mb-2"
      />

      {phase === "error" ? (
        <div className={cn("flex min-h-0 flex-1 flex-col px-4", SAFE_BOTTOM)}>
          <LoadError onRetry={onRetry} />
        </div>
      ) : phase === "no-projects" ? (
        <div className={cn("flex min-h-0 flex-1 flex-col px-4", SAFE_BOTTOM)}>
          <NoProjects onNewProject={onNewProject} />
        </div>
      ) : (
        <div
          key={view}
          ref={panelRef}
          id={VIEW_PANEL_ID}
          role="tabpanel"
          aria-labelledby={viewTabId(view)}
          className="flex min-h-0 flex-1 flex-col outline-none"
        >
          {view === "board" ? (
            phase === "loading" ? (
              <PhoneSkeleton />
            ) : (
              <>
                <LaneTabs
                  lanes={lanes}
                  statuses={visibleStatuses}
                  lane={lane}
                  onLaneChange={onLaneChange}
                />
                <div
                  ref={lanePanelRef}
                  role="tabpanel"
                  id="ticket-lane-panel"
                  aria-labelledby={`ticket-lane-tab-${lane}`}
                  className={cn(
                    "no-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain px-4",
                    SAFE_BOTTOM
                  )}
                >
                  {projectEmpty ? (
                    <NoTickets onNewTicket={() => onNewTicket?.()} />
                  ) : tickets.length === 0 ? (
                    filtersActive ? (
                      <NoMatches
                        className="px-1 py-6 text-center"
                        text={`No tickets in ${label} match these filters.`}
                        onClear={onClearFilters}
                      />
                    ) : (
                      <p className="rounded-[12px] border border-dashed border-foreground/10 px-3 py-6 text-center text-[12px] text-muted-foreground/80">
                        No tickets
                      </p>
                    )
                  ) : (
                    <div
                      role="list"
                      aria-label={label}
                      className="flex flex-col gap-2.5"
                    >
                      {tickets.map((ticket) => (
                        <div role="listitem" key={ticket.id}>
                          <TicketCard
                            ticket={ticket}
                            role="button"
                            tabIndex={0}
                            className={cn(
                              "cursor-pointer",
                              enteringId === ticket.id && "mt-enter"
                            )}
                            highlighted={highlightId === ticket.id}
                            onClick={() => onOpenTicket?.(ticket)}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ") {
                                return
                              }
                              event.preventDefault()
                              onOpenTicket?.(ticket)
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )
          ) : (
            // List and Table scroll inside their own surface; the margin keeps
            // the surface's bottom edge clear of the home indicator.
            <div className={cn("flex min-h-0 flex-1 flex-col px-4", SAFE_BOTTOM)}>
              {view === "list" ? (
                phase === "loading" ? (
                  <ListSkeleton />
                ) : (
                  <TicketListView
                    isPhone
                    lanes={lanes}
                    statuses={visibleStatuses}
                    projectEmpty={projectEmpty}
                    filtersActive={filtersActive}
                    highlightId={highlightId}
                    onOpenTicket={onOpenTicket}
                    onNewTicket={onNewTicket}
                    onClearFilters={onClearFilters}
                  />
                )
              ) : phase === "loading" ? (
                <TableSkeleton isPhone />
              ) : (
                <TicketTableView
                  isPhone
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
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const LANE_PILL = "rounded-full bg-foreground/12"

/** Board lane tabs: only the statuses the status filter allows. */
function LaneTabs({
  lanes,
  statuses,
  lane,
  onLaneChange,
}: {
  lanes: TicketsViewProps["lanes"]
  statuses: readonly TicketStatus[]
  lane: TicketStatus
  onLaneChange: (lane: TicketStatus) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const { indicatorRef, ready: indicatorReady } = useSlidingIndicator(listRef, lane)

  // Keep the selected tab in view, including on first load from the URL.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`#ticket-lane-tab-${lane}`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [lane])

  function select(next: TicketStatus, focus: boolean) {
    onLaneChange(next)
    if (focus) {
      listRef.current
        ?.querySelector<HTMLElement>(`#ticket-lane-tab-${next}`)
        ?.focus()
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = statuses.indexOf(lane)
    const count = statuses.length
    let next: number | null = null
    if (event.key === "ArrowRight") next = (index + 1) % count
    if (event.key === "ArrowLeft") next = (index - 1 + count) % count
    if (event.key === "Home") next = 0
    if (event.key === "End") next = count - 1
    if (next === null) return
    event.preventDefault()
    select(statuses[next], true)
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Status"
      data-indicator-ready={indicatorReady ? "" : undefined}
      className="no-scrollbar relative flex shrink-0 gap-1 overflow-x-auto px-4 pb-3"
      onKeyDown={onKeyDown}
    >
      {/* One pill slides between lanes and scrolls with them; until it is measured, the selected tab draws its own. */}
      <span
        ref={indicatorRef}
        aria-hidden="true"
        className={cn(
          LANE_PILL,
          "pointer-events-none absolute top-0 left-0",
          !indicatorReady && "invisible"
        )}
      />
      {statuses.map((item) => {
        const selected = item === lane
        return (
          <button
            key={item}
            id={`ticket-lane-tab-${item}`}
            type="button"
            role="tab"
            data-indicator-key={item}
            aria-selected={selected}
            aria-controls="ticket-lane-panel"
            tabIndex={selected ? 0 : -1}
            className={cn(
              "relative z-10 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors outline-none before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:ring-2 focus-visible:ring-ring/50",
              selected
                ? "text-foreground"
                : "text-foreground/70 hover:text-foreground",
              selected && !indicatorReady && LANE_PILL
            )}
            onClick={() => select(item, false)}
          >
            <StatusDot status={item} />
            {STATUS_META[item].label}
            <span className="text-[12px] text-muted-foreground tabular-nums">
              {lanes[item].length}
            </span>
          </button>
        )
      })}
    </div>
  )
}
