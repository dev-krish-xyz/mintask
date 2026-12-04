"use client"

import { useRef, type KeyboardEvent, type RefObject } from "react"
import { ListFilter, Search } from "lucide-react"

import { FilterChips, FilterMenuItems } from "@/components/tickets/ticket-filters"
import {
  TICKET_VIEWS,
  VIEW_LABELS,
  type TicketsPhase,
  type TicketsView,
  type TicketsViewProps,
} from "@/components/tickets/tickets-view"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  useSlidingIndicator,
  useSwapIn,
  type SwapVariant,
} from "@/hooks/use-motion"
import { cn } from "@/lib/utils"

/** The region the view tabs control; Board, List and Table render inside. */
export const VIEW_PANEL_ID = "tickets-view-panel"

export function viewTabId(view: TicketsView) {
  return `tickets-view-tab-${view}`
}

const SWAP_KEY_SEPARATOR = "\n"

function viewPanelSwapVariant(previous: string, next: string): SwapVariant {
  const previousView = previous.split(SWAP_KEY_SEPARATOR)[1]
  const nextView = next.split(SWAP_KEY_SEPARATOR)[1]
  return previousView !== nextView ? "rise" : "fade"
}

/**
 * Motion spec sections 2.4 and 2.5: the view panel fades and rises 4px on a
 * view switch, and only fades on a project switch or when the skeleton is
 * replaced by the loaded view.
 */
export function useViewPanelSwap(
  panelRef: RefObject<HTMLElement | null>,
  projectId: string | null,
  view: TicketsView,
  phase: TicketsPhase
) {
  const key = [projectId ?? "", view, phase === "ready" ? "ready" : "waiting"].join(
    SWAP_KEY_SEPARATOR
  )
  useSwapIn(panelRef, key, { variant: viewPanelSwapVariant, duration: 200 })
}

const SELECTED_PILL =
  "rounded-[9px] bg-card shadow-[0_1px_2px_oklch(0_0_0/0.08)] ring-1 ring-black/[0.04] dark:bg-white/[0.11] dark:shadow-none dark:ring-white/10"

/**
 * Board, List, Table switcher (spec section 5.1): a tablist with roving
 * focus. Left and Right move and activate (wrapping), Home and End jump.
 */
export function ViewTabs({
  view,
  onViewChange,
  className,
  tabClassName,
}: Pick<TicketsViewProps, "view" | "onViewChange"> & {
  className?: string
  tabClassName?: string
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const { indicatorRef, ready: indicatorReady } = useSlidingIndicator(listRef, view)

  function select(next: TicketsView) {
    if (next !== view) onViewChange(next)
    listRef.current
      ?.querySelector<HTMLElement>(`#${viewTabId(next)}`)
      ?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = TICKET_VIEWS.indexOf(view)
    const last = TICKET_VIEWS.length - 1
    const target =
      event.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null
    if (target === null) return
    event.preventDefault()
    select(TICKET_VIEWS[target])
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="View"
      data-indicator-ready={indicatorReady ? "" : undefined}
      className={cn(
        "relative inline-flex h-9 items-center gap-0.5 rounded-[13px] bg-foreground/[0.05] p-1 dark:bg-white/[0.06]",
        className
      )}
      onKeyDown={onKeyDown}
    >
      {/* One pill slides between tabs; until it is measured, the selected tab draws its own. */}
      <span
        ref={indicatorRef}
        aria-hidden="true"
        className={cn(
          SELECTED_PILL,
          "pointer-events-none absolute top-0 left-0",
          !indicatorReady && "invisible"
        )}
      />
      {TICKET_VIEWS.map((item) => {
        const selected = item === view
        return (
          <button
            key={item}
            id={viewTabId(item)}
            type="button"
            role="tab"
            data-indicator-key={item}
            aria-selected={selected}
            aria-controls={VIEW_PANEL_ID}
            tabIndex={selected ? 0 : -1}
            className={cn(
              "relative z-10 h-7 rounded-[9px] px-3.5 text-[13px] font-medium transition-colors duration-150 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              selected
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
              selected && !indicatorReady && SELECTED_PILL,
              tabClassName
            )}
            onClick={() => select(item)}
          >
            {VIEW_LABELS[item]}
          </button>
        )
      })}
    </div>
  )
}

/** Desktop toolbar (spec section 5): tabs, chips, Clear, search, Filters. */
export function TicketToolbar(props: TicketsViewProps) {
  const {
    phase,
    projectEmpty,
    view,
    onViewChange,
    query,
    filtersActive,
    menuFilterCount,
    searchRef,
    onQueryChange,
    onClearFilters,
  } = props
  const filtersButtonRef = useRef<HTMLButtonElement>(null)

  if (phase === "no-projects") return null
  const ready = phase === "ready"
  const showSearch = ready && !projectEmpty
  // Chips and Clear also show in an empty project so a stale filter can go.
  const showClear = ready && filtersActive

  return (
    <div className="mb-4 flex min-w-0 shrink-0 flex-wrap items-center gap-2">
      <ViewTabs view={view} onViewChange={onViewChange} />

      {showSearch || showClear ? (
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
          {ready ? (
            <FilterChips {...props} fallbackFocusRef={filtersButtonRef} />
          ) : null}
          {showClear ? (
            <Button
              type="button"
              variant="ghost"
              className="h-9 rounded-[12px] px-2.5 text-[13px] text-muted-foreground hover:text-foreground"
              onClick={() => {
                onClearFilters()
                searchRef.current?.focus()
              }}
            >
              Clear
            </Button>
          ) : null}
          {showSearch ? (
            <>
              <div className="relative w-[240px]">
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
                  className="h-9 rounded-[12px] bg-card pr-3 pl-9 text-[13px] shadow-[0_1px_2px_oklch(0_0_0/0.04)]"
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
                    ref={filtersButtonRef}
                    type="button"
                    variant="outline"
                    data-tickets-filters=""
                    aria-label={
                      menuFilterCount > 0
                        ? `Filters, ${menuFilterCount} active`
                        : undefined
                    }
                    className="h-9 gap-2 rounded-[12px] bg-card px-3 text-[13px] font-medium"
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
                  className="max-h-[min(70dvh,34rem)] w-60"
                >
                  <FilterMenuItems {...props} />
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
