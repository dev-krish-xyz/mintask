"use client"

import { useEffect, useRef, type ReactNode, type RefObject } from "react"
import { Ban, CircleCheck, CirclePlay, X } from "lucide-react"

import { KeyBadge } from "@/components/projects/key-badge"
import { ModelLogo } from "@/components/tickets/model-badge"
import {
  BOARD_STATUSES,
  KIND_META,
  KindIcon,
  PRIORITY_META,
  PriorityDot,
  STATUS_META,
  StatusDot,
} from "@/components/tickets/ticket-meta"
import {
  milestoneIsFilter,
  type TicketsViewProps,
} from "@/components/tickets/tickets-view"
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
import {
  BLOCKER_FILTERS,
  PRIORITY_FILTERS,
  toggleListValue,
  type BlockerFilter,
  type MilestoneOption,
} from "@/lib/tickets/filters"
import { modelProvider } from "@/lib/tickets/model-provider"
import { progressPercent } from "@/lib/tickets/progress"
import { TICKET_KINDS } from "@/lib/tickets/status"
import { cn } from "@/lib/utils"

const ALL_MILESTONES = "__all"
const ANY_BLOCKERS = "__any"

/** Blockers filter values (design spec section 6). */
const BLOCKER_META: Record<
  BlockerFilter,
  { label: string; Icon: typeof Ban; color: string }
> = {
  blocked: {
    label: "Blocked",
    Icon: Ban,
    color: "text-rose-600 dark:text-rose-400",
  },
  ready: {
    label: "Ready",
    Icon: CirclePlay,
    color: "text-sky-600 dark:text-sky-400",
  },
}

function BlockerIcon({ value }: { value: BlockerFilter }) {
  const { Icon, color } = BLOCKER_META[value]
  return <Icon aria-hidden className={cn("size-4 shrink-0", color)} />
}

export function milestoneLabel(milestone: string) {
  return milestone === NO_MILESTONE ? "No milestone" : milestone
}

/** "In progress, High, M1a, Bug, Opus 5.5, Blocked" for the phone filter summary. */
export function filterSummary({
  statuses = [],
  priorities = [],
  milestone,
  kinds,
  models = [],
  blockers = null,
  query,
  view,
}: Pick<TicketsViewProps, "milestone" | "kinds" | "query"> &
  Partial<
    Pick<
      TicketsViewProps,
      "statuses" | "priorities" | "models" | "blockers" | "view"
    >
  >) {
  const parts: string[] = []
  for (const status of statuses) parts.push(STATUS_META[status].label)
  for (const priority of priorities) parts.push(PRIORITY_META[priority].label)
  if (milestone && (view === undefined || milestoneIsFilter(view))) {
    parts.push(milestoneLabel(milestone))
  }
  for (const kind of kinds) parts.push(KIND_META[kind].label)
  parts.push(...models)
  if (blockers) parts.push(BLOCKER_META[blockers].label)
  if (query.trim()) parts.push(`“${query.trim()}”`)
  return parts.join(", ")
}

/**
 * Percent at the end of a milestone choice (design spec 0), with the done mark
 * for a done milestone. The percent is always its children's real progress,
 * so a milestone closed early never reads 100% here while the Milestones page
 * shows less (one milestone, one number).
 */
function MilestoneProgress({ option }: { option: MilestoneOption }) {
  const { done, total } = option.progress
  if (option.done) {
    return (
      <span
        data-milestone-done=""
        className="inline-flex items-center gap-1 text-2 text-emerald-700 tabular-nums dark:text-emerald-400"
      >
        <CircleCheck aria-hidden className="size-3.5" />
        {total > 0 ? `${progressPercent(done, total)}%` : null}
      </span>
    )
  }
  if (total === 0) return <span />
  return (
    <span className="text-2 text-muted-foreground tabular-nums">
      {progressPercent(done, total)}%
    </span>
  )
}

/**
 * The milestone choices, shared by the Board switcher and the Filters menu
 * facet: All, the milestones in milestone order, then No milestone.
 */
export function MilestoneRadioGroup({
  milestoneOptions,
  milestone,
  onMilestoneChange,
  itemClassName,
}: Pick<
  TicketsViewProps,
  "milestoneOptions" | "milestone" | "onMilestoneChange"
> & {
  itemClassName?: string
}) {
  return (
    <DropdownMenuRadioGroup
      value={milestone ?? ALL_MILESTONES}
      onValueChange={(value) =>
        onMilestoneChange(value === ALL_MILESTONES ? null : value)
      }
    >
      <DropdownMenuRadioItem
        value={ALL_MILESTONES}
        className={cn("font-medium", itemClassName)}
      >
        All milestones
      </DropdownMenuRadioItem>
      {milestoneOptions.length > 0 ? <DropdownMenuSeparator /> : null}
      {milestoneOptions.map((option) => (
        <DropdownMenuRadioItem
          key={option.name}
          value={option.name}
          textValue={`${option.name} ${option.title}`}
          title={option.title}
          className={itemClassName}
        >
          <span className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
            <KeyBadge>{option.name}</KeyBadge>
            <span
              className={cn(
                "truncate text-3",
                option.done && "text-muted-foreground"
              )}
            >
              {option.title}
            </span>
            <MilestoneProgress option={option} />
          </span>
        </DropdownMenuRadioItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuRadioItem value={NO_MILESTONE} className={itemClassName}>
        No milestone
      </DropdownMenuRadioItem>
    </DropdownMenuRadioGroup>
  )
}

export const menuLabelClass =
  "text-1 font-semibold tracking-caps text-muted-foreground uppercase"

/** Picking an item keeps the menu open. */
const keepOpen = (event: Event) => event.preventDefault()

type FilterMenuProps = Pick<
  TicketsViewProps,
  | "statuses"
  | "priorities"
  | "kinds"
  | "models"
  | "modelOptions"
  | "blockers"
  | "milestoneOptions"
  | "milestone"
  | "view"
  | "filtersActive"
  | "onStatusesChange"
  | "onPrioritiesChange"
  | "onToggleKind"
  | "onModelsChange"
  | "onBlockersChange"
  | "onMilestoneChange"
  | "onClearFilters"
> & {
  /**
   * Phone: the open-ended lists (model, milestone) inline instead of as
   * submenus, which keep the desktop menu a fixed height.
   */
  inlineLists?: boolean
  itemClassName?: string
}

/** Filters menu body (spec section 5.3); goes inside `DropdownMenuContent`. */
export function FilterMenuItems({
  statuses,
  priorities,
  kinds,
  models,
  modelOptions,
  blockers,
  milestoneOptions,
  milestone,
  view,
  filtersActive,
  onStatusesChange,
  onPrioritiesChange,
  onToggleKind,
  onModelsChange,
  onBlockersChange,
  onMilestoneChange,
  onClearFilters,
  inlineLists = false,
  itemClassName,
}: FilterMenuProps) {
  const modelItems = modelOptions.map((option) => (
    <DropdownMenuCheckboxItem
      key={option.name}
      checked={models.includes(option.name)}
      className={itemClassName}
      onSelect={keepOpen}
      onCheckedChange={() =>
        onModelsChange(
          toggleListValue(
            models,
            option.name,
            modelOptions.map((item) => item.name)
          )
        )
      }
    >
      <ModelLogo model={option.model} className="size-3.5" />
      {option.name}
    </DropdownMenuCheckboxItem>
  ))

  const radios = (
    <MilestoneRadioGroup
      milestoneOptions={milestoneOptions}
      milestone={milestone}
      onMilestoneChange={onMilestoneChange}
      itemClassName={itemClassName}
    />
  )
  // On the Board the switcher holds the milestone instead.
  const showMilestone = milestoneIsFilter(view)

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
      <DropdownMenuLabel className={menuLabelClass}>Blockers</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={blockers ?? ANY_BLOCKERS}
        onValueChange={(value) =>
          onBlockersChange(
            value === ANY_BLOCKERS ? null : (value as BlockerFilter)
          )
        }
      >
        <DropdownMenuRadioItem
          value={ANY_BLOCKERS}
          className={itemClassName}
          onSelect={keepOpen}
        >
          Any
        </DropdownMenuRadioItem>
        {BLOCKER_FILTERS.map((value) => (
          <DropdownMenuRadioItem
            key={value}
            value={value}
            className={itemClassName}
            onSelect={keepOpen}
          >
            <BlockerIcon value={value} />
            {BLOCKER_META[value].label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>

      {inlineLists && modelOptions.length > 0 ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className={menuLabelClass}>Model</DropdownMenuLabel>
          {modelItems}
        </>
      ) : null}

      {showMilestone || (!inlineLists && modelOptions.length > 0) ? (
        <DropdownMenuSeparator />
      ) : null}
      {!inlineLists && modelOptions.length > 0 ? (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className={itemClassName}>
            Model
            <span className="min-w-0 flex-1 truncate pl-3 text-right text-muted-foreground">
              {models.length === 0
                ? "All"
                : models.length === 1
                  ? models[0]
                  : `${models.length} models`}
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 min-w-44 overflow-y-auto">
            {modelItems}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      ) : null}
      {!showMilestone ? null : inlineLists ? (
        <>
          <DropdownMenuLabel className={menuLabelClass}>Milestone</DropdownMenuLabel>
          {radios}
        </>
      ) : (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className={itemClassName}>
            Milestone
            <span className="min-w-0 flex-1 truncate pl-3 text-right text-muted-foreground">
              {milestone ? milestoneLabel(milestone) : "All"}
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 w-[22rem] overflow-y-auto">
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
  facet: "status" | "priority" | "kind" | "blockers" | "model" | "milestone"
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
  models,
  modelOptions,
  blockers,
  milestone,
  view,
  onStatusesChange,
  onPrioritiesChange,
  onKindsChange,
  onModelsChange,
  onBlockersChange,
  onMilestoneChange,
  fallbackFocusRef,
}: Pick<
  TicketsViewProps,
  | "statuses"
  | "priorities"
  | "kinds"
  | "models"
  | "modelOptions"
  | "blockers"
  | "milestone"
  | "view"
  | "onStatusesChange"
  | "onPrioritiesChange"
  | "onKindsChange"
  | "onModelsChange"
  | "onBlockersChange"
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
  if (blockers) {
    chips.push({
      facet: "blockers",
      name: "Blockers",
      marks: [<BlockerIcon key={blockers} value={blockers} />],
      value: BLOCKER_META[blockers].label,
      onRemove: () => onBlockersChange(null),
    })
  }
  if (models.length > 0) {
    // Up to three logos like the other chips, one per provider.
    const logoModels = new Map<string, string>()
    for (const name of models) {
      const model =
        modelOptions.find((option) => option.name === name)?.model ?? name
      const key = modelProvider(model) ?? "other"
      if (!logoModels.has(key)) logoModels.set(key, model)
    }
    chips.push({
      facet: "model",
      name: "Model",
      marks: [...logoModels.values()]
        .slice(0, 3)
        .map((model) => (
          <ModelLogo key={model} model={model} className="size-3.5" />
        )),
      value: chipValue(models, "models"),
      onRemove: () => onModelsChange([]),
    })
  }
  if (milestone && milestoneIsFilter(view)) {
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
          className="inline-flex h-9 max-w-[18rem] min-w-0 items-center gap-1.5 rounded-[12px] bg-card pr-1 pl-3 text-3 ring-1 ring-black/[0.06] dark:ring-white/10"
        >
          <span className="shrink-0 text-muted-foreground">{chip.name}</span>
          {chip.marks.length > 0 ? (
            <span
              className={cn(
                "flex shrink-0 items-center",
                chip.facet === "kind" || chip.facet === "model"
                  ? "gap-0.5"
                  : "-space-x-0.5"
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
            className="size-7 shrink-0 rounded-[8px] text-muted-foreground hover:text-foreground"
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
