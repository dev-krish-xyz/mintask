"use client"

import { ChevronDown, Search } from "lucide-react"

import { KIND_META, KindIcon } from "@/components/tickets/ticket-meta"
import type { TicketsViewProps } from "@/components/tickets/tickets-view"
import { NO_MILESTONE } from "@/components/tickets/use-ticket-params"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { TICKET_KINDS } from "@/lib/tickets/status"
import { cn } from "@/lib/utils"

const ALL_MILESTONES = "__all"

const chipClass =
  "inline-flex h-7 items-center gap-1.5 rounded-full bg-foreground/[0.06] px-2.5 text-[12px] font-medium text-foreground transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-ring/50"

function chipState(selected: boolean) {
  return selected
    ? "opacity-100 ring-1 ring-foreground/15"
    : "opacity-55 hover:opacity-80"
}

export function milestoneLabel(milestone: string) {
  return milestone === NO_MILESTONE ? "No milestone" : milestone
}

/** "M1a, Bug" for the phone filter summary. */
export function filterSummary({
  milestone,
  kinds,
  query,
}: Pick<TicketsViewProps, "milestone" | "kinds" | "query">) {
  const parts: string[] = []
  if (milestone) parts.push(milestoneLabel(milestone))
  for (const kind of kinds) parts.push(KIND_META[kind].label)
  if (query.trim()) parts.push(`“${query.trim()}”`)
  return parts.join(", ")
}

export function MilestoneRadioGroup({
  milestones,
  milestone,
  onMilestoneChange,
  itemClassName,
}: Pick<TicketsViewProps, "milestones" | "milestone" | "onMilestoneChange"> & {
  itemClassName?: string
}) {
  return (
    <DropdownMenuRadioGroup
      value={milestone ?? ALL_MILESTONES}
      onValueChange={(value) =>
        onMilestoneChange(value === ALL_MILESTONES ? null : value)
      }
    >
      <DropdownMenuRadioItem value={ALL_MILESTONES} className={itemClassName}>
        All milestones
      </DropdownMenuRadioItem>
      <DropdownMenuRadioItem value={NO_MILESTONE} className={itemClassName}>
        No milestone
      </DropdownMenuRadioItem>
      {milestones.map((value) => (
        <DropdownMenuRadioItem
          key={value}
          value={value}
          className={cn("truncate", itemClassName)}
        >
          {value}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )
}

/** Desktop filter row (spec section 4). */
export function TicketFilterRow({
  milestones,
  milestone,
  kinds,
  query,
  filtersActive,
  searchRef,
  onQueryChange,
  onMilestoneChange,
  onToggleKind,
  onClearFilters,
}: TicketsViewProps) {
  return (
    <div className="mb-3 flex min-w-0 shrink-0 flex-wrap items-center gap-2">
      <div className="relative w-[220px]">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={searchRef}
          type="search"
          value={query}
          placeholder="Search tickets"
          aria-label="Search tickets"
          className="h-8 rounded-full pr-3 pl-8 text-[13px]"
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
          <button
            type="button"
            className={cn(chipClass, chipState(milestone !== null))}
          >
            <span className="max-w-[12rem] truncate">
              {milestone ? `Milestone: ${milestoneLabel(milestone)}` : "Milestone"}
            </span>
            <ChevronDown aria-hidden="true" className="size-3" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 min-w-44">
          <MilestoneRadioGroup
            milestones={milestones}
            milestone={milestone}
            onMilestoneChange={onMilestoneChange}
          />
        </DropdownMenuContent>
      </DropdownMenu>

      {TICKET_KINDS.map((kind) => {
        const selected = kinds.includes(kind)
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={selected}
            className={cn(chipClass, chipState(selected))}
            onClick={() => onToggleKind(kind)}
          >
            <KindIcon kind={kind} />
            {KIND_META[kind].label}
          </button>
        )
      })}

      {filtersActive ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="ml-auto rounded-full text-muted-foreground hover:text-foreground"
          onClick={onClearFilters}
        >
          Clear
        </Button>
      ) : null}
    </div>
  )
}
