"use client"

import { useEffect, useRef, type ReactNode, type RefObject } from "react"
import { X } from "lucide-react"

import {
  BOARD_STATUSES,
  KIND_META,
  KindIcon,
  PRIORITY_META,
  PriorityDot,
  STATUS_META,
  StatusDot,
} from "@/components/tickets/ticket-meta"
import type { TicketsViewProps } from "@/components/tickets/tickets-view"
import { NO_MILESTONE } from "@/components/tickets/use-ticket-params"
import { Button } from "@/components/ui/button"
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { PRIORITY_FILTERS, toggleListValue } from "@/lib/tickets/filters"
import { TICKET_KINDS } from "@/lib/tickets/status"
import { cn } from "@/lib/utils"

const ALL_MILESTONES = "__all"

export function milestoneLabel(milestone: string) {
  return milestone === NO_MILESTONE ? "No milestone" : milestone
}

/** "In progress, High, M1a, Bug" for the phone filter summary. */
export function filterSummary({
  statuses = [],
  priorities = [],
  milestone,
  kinds,
  query,
}: Pick<TicketsViewProps, "milestone" | "kinds" | "query"> &
  Partial<Pick<TicketsViewProps, "statuses" | "priorities">>) {
  const parts: string[] = []
  for (const status of statuses) parts.push(STATUS_META[status].label)
  for (const priority of priorities) parts.push(PRIORITY_META[priority].label)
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

const menuLabelClass =
  "text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase"

/** Picking an item keeps the menu open. */
const keepOpen = (event: Event) => event.preventDefault()

type FilterMenuProps = Pick<
  TicketsViewProps,
  | "statuses"
  | "priorities"
  | "kinds"
  | "milestones"
  | "milestone"
  | "filtersActive"
  | "onStatusesChange"
  | "onPrioritiesChange"
  | "onToggleKind"
  | "onMilestoneChange"
  | "onClearFilters"
> & {
  /** Phone: milestone radios inline instead of a submenu. */
  milestoneInline?: boolean
  itemClassName?: string
}

/** Filters menu body (spec section 5.3); goes inside `DropdownMenuContent`. */
export function FilterMenuItems({
  statuses,
  priorities,
  kinds,
  milestones,
  milestone,
  filtersActive,
  onStatusesChange,
  onPrioritiesChange,
  onToggleKind,
  onMilestoneChange,
  onClearFilters,
  milestoneInline = false,
  itemClassName,
}: FilterMenuProps) {
  const radios = (
    <MilestoneRadioGroup
      milestones={milestones}
      milestone={milestone}
      onMilestoneChange={onMilestoneChange}
      itemClassName={itemClassName}
    />
  )

  return (
    <>
      <DropdownMenuLabel className={menuLabelClass}>Status</DropdownMenuLabel>
      {BOARD_STATUSES.map((status) => (
        <DropdownMenuCheckboxItem
          key={status}
          checked={statuses.includes(status)}
          className={itemClassName}
          onSelect={keepOpen}
          onCheckedChange={() =>
            onStatusesChange(toggleListValue(statuses, status, BOARD_STATUSES))
          }
        >
          <StatusDot status={status} />
          {STATUS_META[status].label}
        </DropdownMenuCheckboxItem>
      ))}

      <DropdownMenuSeparator />
      <DropdownMenuLabel className={menuLabelClass}>Priority</DropdownMenuLabel>
      {PRIORITY_FILTERS.map((priority) => (
        <DropdownMenuCheckboxItem
          key={priority}
          checked={priorities.includes(priority)}
          className={itemClassName}
          onSelect={keepOpen}
          onCheckedChange={() =>
            onPrioritiesChange(
              toggleListValue(priorities, priority, PRIORITY_FILTERS)
            )
          }
        >
          <PriorityDot priority={priority} />
          {PRIORITY_META[priority].menuLabel}
        </DropdownMenuCheckboxItem>
      ))}

      <DropdownMenuSeparator />
      <DropdownMenuLabel className={menuLabelClass}>Kind</DropdownMenuLabel>
      {TICKET_KINDS.map((kind) => (
        <DropdownMenuCheckboxItem
          key={kind}
          checked={kinds.includes(kind)}
          className={itemClassName}
          onSelect={keepOpen}
          onCheckedChange={() => onToggleKind(kind)}
        >
          <KindIcon kind={kind} />
          {KIND_META[kind].label}
        </DropdownMenuCheckboxItem>
      ))}

      <DropdownMenuSeparator />
      {milestoneInline ? (
        <>
          <DropdownMenuLabel className={menuLabelClass}>Milestone</DropdownMenuLabel>
          {radios}
        </>
      ) : (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className={itemClassName}>
            Milestone
            <span className="ml-auto max-w-[7rem] truncate pl-3 text-muted-foreground">
              {milestone ? milestoneLabel(milestone) : "All"}
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 min-w-44 overflow-y-auto">
            {radios}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}

      <DropdownMenuSeparator />
      <DropdownMenuItem
        disabled={!filtersActive}
        className={itemClassName}
        onSelect={(event) => {
          event.preventDefault()
          onClearFilters()
        }}
      >
        Clear filters
      </DropdownMenuItem>
    </>
  )
}

type Chip = {
  facet: "status" | "priority" | "kind" | "milestone"
  name: string
  marks: ReactNode[]
  value: string
  onRemove: () => void
}

/** "In progress", "In progress, In review", or "3 statuses". */
function chipValue(labels: string[], plural: string) {
  return labels.length >= 3 ? `${labels.length} ${plural}` : labels.join(", ")
}

/**
 * One chip per active menu facet (spec section 5.4). Removing a chip moves
 * focus to the next chip's remove button, or to `fallbackFocusRef`.
 */
export function FilterChips({
  statuses,
  priorities,
  kinds,
  milestone,
  onStatusesChange,
  onPrioritiesChange,
  onKindsChange,
  onMilestoneChange,
  fallbackFocusRef,
}: Pick<
  TicketsViewProps,
  | "statuses"
  | "priorities"
  | "kinds"
  | "milestone"
  | "onStatusesChange"
  | "onPrioritiesChange"
  | "onKindsChange"
  | "onMilestoneChange"
> & { fallbackFocusRef: RefObject<HTMLElement | null> }) {
  const chips: Chip[] = []
  if (statuses.length > 0) {
    chips.push({
      facet: "status",
      name: "Status",
      marks: statuses.slice(0, 3).map((status) => (
        <StatusDot key={status} status={status} className="ring-2 ring-card" />
      )),
      value: chipValue(
        statuses.map((status) => STATUS_META[status].label),
        "statuses"
      ),
      onRemove: () => onStatusesChange([]),
    })
  }
  if (priorities.length > 0) {
    chips.push({
      facet: "priority",
      name: "Priority",
      marks: priorities.slice(0, 3).map((priority) => (
        <PriorityDot
          key={priority}
          priority={priority}
          className="ring-2 ring-card"
        />
      )),
      value: chipValue(
        priorities.map((priority) => PRIORITY_META[priority].label),
        "priorities"
      ),
      onRemove: () => onPrioritiesChange([]),
    })
  }
  if (kinds.length > 0) {
    chips.push({
      facet: "kind",
      name: "Kind",
      marks: kinds
        .slice(0, 3)
        .map((kind) => <KindIcon key={kind} kind={kind} />),
      value: chipValue(
        kinds.map((kind) => KIND_META[kind].label),
        "kinds"
      ),
      onRemove: () => onKindsChange([]),
    })
  }
  if (milestone) {
    chips.push({
      facet: "milestone",
      name: "Milestone",
      marks: [],
      value: milestoneLabel(milestone),
      onRemove: () => onMilestoneChange(null),
    })
  }

  const containerRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<number | null>(null)
  const facetsKey = chips.map((chip) => chip.facet).join(",")

  // Once a removed chip is gone, focus the chip that took its place.
  useEffect(() => {
    const index = pendingFocus.current
    if (index === null) return
    pendingFocus.current = null
    const buttons =
      containerRef.current?.querySelectorAll<HTMLElement>("[data-chip-remove]")
    const next = buttons?.[Math.min(index, buttons.length - 1)]
    if (next) next.focus()
    else fallbackFocusRef.current?.focus()
  }, [facetsKey, fallbackFocusRef])

  if (chips.length === 0) return null

  return (
    <div ref={containerRef} className="contents">
      {chips.map((chip, index) => (
        <span
          key={chip.facet}
          className="inline-flex h-9 max-w-[18rem] min-w-0 items-center gap-1.5 rounded-[12px] bg-card pr-1 pl-3 text-[13px] ring-1 ring-black/[0.06] dark:ring-white/10"
        >
          <span className="shrink-0 text-muted-foreground">{chip.name}</span>
          {chip.marks.length > 0 ? (
            <span
              className={cn(
                "flex shrink-0 items-center",
                chip.facet === "kind" ? "gap-0.5" : "-space-x-0.5"
              )}
            >
              {chip.marks}
            </span>
          ) : null}
          <span className="min-w-0 truncate font-medium text-foreground">
            {chip.value}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            data-chip-remove=""
            aria-label={`Remove ${chip.facet} filter`}
            className="size-7 shrink-0 rounded-[9px] text-muted-foreground hover:text-foreground"
            onClick={() => {
              pendingFocus.current = index
              chip.onRemove()
            }}
          >
            <X className="size-3.5" />
          </Button>
        </span>
      ))}
    </div>
  )
}
