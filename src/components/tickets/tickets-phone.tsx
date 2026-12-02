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
  Plus,
  Search,
  Sun,
} from "lucide-react"
import { useTheme } from "next-themes"

import { TicketCard } from "@/components/tickets/ticket-card"
import {
  filterSummary,
  MilestoneRadioGroup,
} from "@/components/tickets/ticket-filters"
import {
  BOARD_STATUSES,
  KIND_META,
  KindIcon,
  STATUS_META,
  StatusDot,
} from "@/components/tickets/ticket-meta"
import {
  LoadError,
  NoMatches,
  NoProjects,
  NoTicketsPhone,
  PhoneSkeleton,
} from "@/components/tickets/ticket-states"
import type { TicketsViewProps } from "@/components/tickets/tickets-view"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { TICKET_KINDS, type TicketStatus } from "@/lib/tickets/status"
import { cn } from "@/lib/utils"

const ITEM = "min-h-11"

type TicketsPhoneProps = TicketsViewProps & {
  status: TicketStatus
  onStatusChange: (status: TicketStatus) => void
  searchOpen: boolean
  onSearchOpenChange: (open: boolean) => void
}

const noopSubscribe = () => () => {}

/** Phone page: status tabs and a single list, no drag (spec section 8). */
export function TicketsPhone(props: TicketsPhoneProps) {
  const {
    phase,
    title,
    projectEmpty,
    lanes,
    milestones,
    milestone,
    kinds,
    query,
    filtersActive,
    searchRef,
    status,
    onStatusChange,
    searchOpen,
    onSearchOpenChange,
    onQueryChange,
    onMilestoneChange,
    onToggleKind,
    onClearFilters,
    onRetry,
    onNewTicket,
    onNewProject,
    onOpenApiKeys,
    onOpenTicket,
    renderProjectTitle,
    highlightId,
  } = props

  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  )
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = mounted && resolvedTheme === "dark"

  const menuFiltersActive = milestone !== null || kinds.length > 0
  const summary = filterSummary({ milestone, kinds, query })
  const ready = phase === "ready"
  const tickets = lanes[status]
  const label = STATUS_META[status].label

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
          <h1 className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-[-0.03em] text-foreground">
            {title}
          </h1>
        )}

        {ready && !projectEmpty ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={searchOpen ? "Close search" : "Search tickets"}
              aria-pressed={searchOpen}
              className="rounded-full text-muted-foreground hover:text-foreground"
              onClick={() => {
                if (searchOpen) onQueryChange("")
                onSearchOpenChange(!searchOpen)
              }}
            >
              <Search />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={menuFiltersActive ? "Filters, active" : "Filters"}
                  className="relative rounded-full text-muted-foreground hover:text-foreground"
                >
                  <ListFilter />
                  {menuFiltersActive ? (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-foreground"
                    />
                  ) : null}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="max-h-[min(70dvh,32rem)] min-w-52"
              >
                <DropdownMenuLabel>Milestone</DropdownMenuLabel>
                <MilestoneRadioGroup
                  milestones={milestones}
                  milestone={milestone}
                  onMilestoneChange={onMilestoneChange}
                  itemClassName={ITEM}
                />
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Kind</DropdownMenuLabel>
                {TICKET_KINDS.map((kind) => (
                  <DropdownMenuCheckboxItem
                    key={kind}
                    className={ITEM}
                    checked={kinds.includes(kind)}
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={() => onToggleKind(kind)}
                  >
                    <KindIcon kind={kind} />
                    {KIND_META[kind].label}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className={ITEM}
                  disabled={!filtersActive}
                  onSelect={onClearFilters}
                >
                  Clear filters
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null}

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
            <DropdownMenuItem className={ITEM} onSelect={() => onNewProject?.()}>
              <Plus />
              New project
            </DropdownMenuItem>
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
            size="icon"
            aria-label="New ticket"
            className="rounded-full"
            onClick={() => onNewTicket?.(status)}
          >
            <Plus />
          </Button>
        ) : null}
      </header>

      {searchOpen && ready && !projectEmpty ? (
        <div className="shrink-0 px-4 pb-3">
          <Input
            ref={searchRef}
            autoFocus
            type="search"
            value={query}
            placeholder="Search tickets"
            aria-label="Search tickets"
            className="h-9 rounded-full px-3.5"
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return
              event.preventDefault()
              if (query) onQueryChange("")
              else event.currentTarget.blur()
            }}
          />
        </div>
      ) : null}

      {phase === "loading" ? (
        <PhoneSkeleton />
      ) : phase === "error" ? (
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-6">
          <LoadError onRetry={onRetry} />
        </div>
      ) : phase === "no-projects" ? (
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-6">
          <NoProjects onNewProject={onNewProject} />
        </div>
      ) : (
        <>
          <StatusTabs
            lanes={lanes}
            status={status}
            onStatusChange={onStatusChange}
          />
          {filtersActive ? (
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
          <div
            role="tabpanel"
            id="ticket-panel"
            aria-labelledby={`ticket-tab-${status}`}
            className="no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
          >
            {projectEmpty ? (
              <NoTicketsPhone onNewTicket={() => onNewTicket?.()} />
            ) : tickets.length === 0 ? (
              filtersActive ? (
                <NoMatches
                  className="px-1 py-6 text-center"
                  text={`No tickets in ${label} match these filters.`}
                  onClear={onClearFilters}
                />
              ) : (
                <p className="rounded-[10px] border border-dashed border-foreground/10 px-3 py-6 text-center text-[12px] text-muted-foreground/80">
                  Nothing in {label}.
                </p>
              )
            ) : (
              <div role="list" aria-label={label} className="flex flex-col gap-2">
                {tickets.map((ticket) => (
                  <div role="listitem" key={ticket.id}>
                    <TicketCard
                      ticket={ticket}
                      role="button"
                      tabIndex={0}
                      highlighted={highlightId === ticket.id}
                      onClick={() => onOpenTicket?.(ticket)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return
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
      )}
    </div>
  )
}

function StatusTabs({
  lanes,
  status,
  onStatusChange,
}: Pick<TicketsPhoneProps, "lanes" | "status" | "onStatusChange">) {
  const listRef = useRef<HTMLDivElement>(null)

  // Keep the selected tab in view, including on first load from the URL.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`#ticket-tab-${status}`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [status])

  function select(next: TicketStatus, focus: boolean) {
    onStatusChange(next)
    if (focus) {
      listRef.current
        ?.querySelector<HTMLElement>(`#ticket-tab-${next}`)
        ?.focus()
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = BOARD_STATUSES.indexOf(status)
    let next: number | null = null
    if (event.key === "ArrowRight") next = (index + 1) % BOARD_STATUSES.length
    if (event.key === "ArrowLeft") {
      next = (index - 1 + BOARD_STATUSES.length) % BOARD_STATUSES.length
    }
    if (event.key === "Home") next = 0
    if (event.key === "End") next = BOARD_STATUSES.length - 1
    if (next === null) return
    event.preventDefault()
    select(BOARD_STATUSES[next], true)
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Status"
      className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto px-4 pb-3"
      onKeyDown={onKeyDown}
    >
      {BOARD_STATUSES.map((item) => {
        const selected = item === status
        return (
          <button
            key={item}
            id={`ticket-tab-${item}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls="ticket-panel"
            tabIndex={selected ? 0 : -1}
            className={cn(
              "relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors outline-none before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:ring-2 focus-visible:ring-ring/50",
              selected
                ? "bg-foreground/12 text-foreground"
                : "text-foreground/70 hover:text-foreground"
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
