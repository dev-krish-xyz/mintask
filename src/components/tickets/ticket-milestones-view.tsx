"use client"

import { useMemo, useRef, useState } from "react"
import { CirclePlus, Plus } from "lucide-react"

import { KeyBadge } from "@/components/projects/key-badge"
import { ProgressBar } from "@/components/projects/progress-bar"
import { FoldChevron, FoldPanel } from "@/components/ui/fold"
import { sectionLabelClass } from "@/components/tickets/ticket-detail-fields"
import { DesktopRow, PhoneRow } from "@/components/tickets/ticket-list-view"
import {
  DueDateLabel,
  KindIcon,
  STATUS_META,
  StatusIcon,
} from "@/components/tickets/ticket-meta"
import { NoMatches, StateBlock } from "@/components/tickets/ticket-states"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useMilestonesMotion } from "@/hooks/use-motion"
import { holdCompleting, type SectionEntry } from "@/lib/tickets/milestone-changes"
import {
  groupByMilestone,
  type MilestoneGroups,
  type MilestoneSection,
} from "@/lib/tickets/milestone-groups"
import { progressPercent } from "@/lib/tickets/progress"
import type { TicketDTO } from "@/lib/tickets/types"
import { surfaceClass, surfaceScrollClass } from "@/lib/surface"
import { cn } from "@/lib/utils"

export type TicketMilestonesViewProps = {
  /** Every ticket of the project, unfiltered. */
  tickets: TicketDTO[]
  matchesFilters: (ticket: TicketDTO) => boolean
  filtersActive: boolean
  projectEmpty: boolean
  highlightId: string | null
  isPhone?: boolean
  className?: string
  onOpenTicket?: (ticket: TicketDTO) => void
  onNewTicket?: () => void
  onNewTicketInMilestone?: (milestone: TicketDTO | null) => void
  onNewMilestone?: () => void
  onClearFilters: () => void
}

/** "Done 3 Dec" date for a folded milestone. */
function doneDate(iso: string | null) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

function milestoneName(milestone: TicketDTO) {
  return milestone.ref ? `${milestone.ref} ${milestone.title}` : milestone.title
}

/** The section's motion key: its milestone id, or "none" (design 5.4). */
function sectionKey(section: MilestoneSection) {
  return section.milestone?.id ?? "none"
}

function sectionId(section: MilestoneSection) {
  return `milestone-${sectionKey(section)}`
}

/** The view in render order for `useMilestonesMotion`: each section head, then its rows; the Done label last. */
function motionEntries(groups: MilestoneGroups): SectionEntry[] {
  const entries: SectionEntry[] = []
  const sections = [...groups.open, ...(groups.noMilestone ? [groups.noMilestone] : []), ...groups.done]
  for (const section of sections) {
    const key = sectionKey(section)
    entries.push({
      kind: "section",
      id: key,
      status: section.milestone?.status ?? null,
      done: section.done,
      total: section.total,
    })
    for (const ticket of section.tickets) {
      entries.push({ kind: "row", id: ticket.id, section: key, status: ticket.status })
    }
  }
  if (groups.done.length > 0) {
    const count = groups.done.length
    entries.push({ kind: "section", id: "done-label", status: null, done: count, total: count })
  }
  return entries
}

/**
 * "4 of 7 · 57%", plus "· 2 shown" while a filter hides some of the section.
 * No milestone, and a milestone with no tickets, show no percent.
 */
function Counts({
  section,
  filtersActive,
  className,
}: {
  section: MilestoneSection
  filtersActive: boolean
  className?: string
}) {
  const hidden = filtersActive && section.tickets.length < section.total
  const showPercent = section.milestone !== null && section.total > 0
  return (
    <span
      data-section-count={sectionKey(section)}
      className={cn("inline-block text-2 whitespace-nowrap text-muted-foreground tabular-nums", className)}
    >
      {section.done} of {section.total}
      {showPercent ? ` · ${progressPercent(section.done, section.total)}%` : null}
      {hidden ? ` · ${section.tickets.length} shown` : null}
    </span>
  )
}

const iconButtonClass = "text-muted-foreground hover:text-foreground"
const coarseHitArea = "relative pointer-coarse:after:absolute pointer-coarse:after:-inset-2"

function FoldToggle({
  folded,
  name,
  controls,
  onToggle,
}: {
  folded: boolean
  name: string
  controls: string
  onToggle: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-expanded={!folded}
      aria-controls={controls}
      aria-label={`${folded ? "Unfold" : "Fold"} ${name}`}
      className={cn(iconButtonClass, coarseHitArea, "shrink-0")}
      onClick={onToggle}
    >
      <FoldChevron folded={folded} />
    </Button>
  )
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          className={cn(iconButtonClass, coarseHitArea, "shrink-0")}
          onClick={onClick}
        >
          <CirclePlus className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>New ticket</TooltipContent>
    </Tooltip>
  )
}

/**
 * Milestones view (projects UI design spec section 4): open milestones by
 * ref, then "No milestone", then the folded "Done" group. Grouping, order
 * and filtering come from `groupByMilestone`.
 */
export function TicketMilestonesView({
  tickets,
  matchesFilters,
  filtersActive,
  projectEmpty,
  highlightId,
  isPhone = false,
  className,
  onOpenTicket,
  onNewTicket,
  onNewTicketInMilestone,
  onNewMilestone,
  onClearFilters,
}: TicketMilestonesViewProps) {
  const groups = useMemo(
    () => groupByMilestone(tickets, filtersActive ? matchesFilters : null),
    [tickets, filtersActive, matchesFilters]
  )
  // Fold choices for this session, by milestone id; unset follows the rule
  // (open expanded, done folded).
  const [foldOverrides, setFoldOverrides] = useState<Record<string, boolean>>({})

  // Live row motion (milestone focus design 5). A new project or filter
  // state only re-measures: `matchesFilters` changes with the filters, so
  // each new one starts a new motion scope.
  const [filterScope, setFilterScope] = useState({ matches: matchesFilters, epoch: 0 })
  if (filterScope.matches !== matchesFilters) {
    setFilterScope({ matches: matchesFilters, epoch: filterScope.epoch + 1 })
  }
  const containerRef = useRef<HTMLDivElement>(null)
  const entries = useMemo(() => motionEntries(groups), [groups])
  const { completing, finish } = useMilestonesMotion(containerRef, entries, {
    resetKey: `${tickets[0]?.project ?? ""}:${filtersActive}:${filterScope.epoch}`,
  })
  // A milestone completing (design 5.3) stays in its open slot, out of the
  // Done group, until the hook releases it.
  const shown = holdCompleting(groups, completing?.id ?? null)
  const heldId = shown !== groups ? completing!.id : null
  const openSections = shown.open
  const doneSections = shown.done

  if (projectEmpty) {
    return (
      <StateBlock
        title="No tickets yet"
        body="Start with a milestone, like M1 Launch, then add the tickets that deliver it."
      >
        <div className="mt-6 flex gap-2">
          <Button type="button" className="h-8 rounded-[10px] px-3.5" onClick={onNewMilestone}>
            <KindIcon kind="milestone" className="text-current" />
            New milestone
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-8 rounded-[10px] px-3.5"
            onClick={() => onNewTicket?.()}
          >
            <Plus />
            New ticket
          </Button>
        </div>
      </StateBlock>
    )
  }

  const isFolded = (milestone: TicketDTO) =>
    foldOverrides[milestone.id] ?? milestone.status === "done"
  // A held milestone keeps the user's open or fold choice while it glows
  // (unset: open, as it was), then folds at the hook's "fold" phase unless
  // the user had unfolded it earlier in the session.
  const isShownFolded = (milestone: TicketDTO) =>
    milestone.id === heldId
      ? completing?.phase === "fold"
        ? foldOverrides[milestone.id] !== false
        : foldOverrides[milestone.id] === true
      : isFolded(milestone)
  // A fold toggle flips what is shown and ends a running completion at once
  // (design 5.3).
  const toggle = (milestone: TicketDTO) => {
    const folded = isShownFolded(milestone)
    finish()
    setFoldOverrides((previous) => ({ ...previous, [milestone.id]: !folded }))
  }

  const nothingShown =
    groups.open.length === 0 && !groups.noMilestone && groups.done.length === 0

  const sectionProps = {
    filtersActive,
    highlightId,
    isPhone,
    onOpenTicket,
    onNewTicketInMilestone,
  }

  return (
    // Same container as the List view: the phone scrolls inside the card, the
    // desktop page scrolls and overflow-clip keeps headers sticky to it.
    // Positioned: row spots and leaving-row ghosts are relative to it.
    <div
      ref={containerRef}
      className={cn(
        "relative",
        isPhone
          ? cn(surfaceScrollClass, "max-h-full flex-initial")
          : cn(surfaceClass, "overflow-clip"),
        className
      )}
    >
      {!groups.hasMilestones && !filtersActive ? (
        <div className="border-b border-border px-4 py-5">
          <p className="text-4 font-semibold text-foreground">Group work into milestones</p>
          <p className="mt-1 max-w-[56ch] text-3 text-muted-foreground">
            A milestone is one outcome, like M1 Launch. Its tickets show their
            progress here as they reach Done.
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 h-8 rounded-[10px] px-3.5"
            onClick={onNewMilestone}
          >
            <KindIcon kind="milestone" />
            New milestone
          </Button>
        </div>
      ) : null}

      {nothingShown && filtersActive ? (
        <NoMatches
          className="px-6 py-16 text-center"
          text="No tickets match these filters."
          onClear={onClearFilters}
        />
      ) : null}

      {openSections.map((section) => (
        <SectionBlock
          key={section.milestone?.id}
          section={section}
          folded={isShownFolded(section.milestone!)}
          onToggle={() => toggle(section.milestone!)}
          {...sectionProps}
        />
      ))}

      {groups.noMilestone ? (
        <SectionBlock section={groups.noMilestone} folded={false} {...sectionProps} />
      ) : null}

      {doneSections.length > 0 ? (
        <>
          <p
            data-section-key="done-label"
            className="flex items-baseline gap-2 border-b border-border/70 px-4 pt-5 pb-2"
          >
            <span className={sectionLabelClass}>Done</span>
            <span
              data-section-count="done-label"
              className="text-2 text-muted-foreground tabular-nums"
            >
              {doneSections.length}
            </span>
          </p>
          {doneSections.map((section) => {
            const milestone = section.milestone!
            return isFolded(milestone) ? (
              <FoldedRow
                key={milestone.id}
                section={section}
                filtersActive={filtersActive}
                onToggle={() => toggle(milestone)}
                onOpenTicket={onOpenTicket}
              />
            ) : (
              <SectionBlock
                key={milestone.id}
                section={section}
                folded={false}
                onToggle={() => toggle(milestone)}
                {...sectionProps}
              />
            )
          })}
        </>
      ) : null}
    </div>
  )
}

type SectionBlockProps = {
  section: MilestoneSection
  folded: boolean
  onToggle?: () => void
  filtersActive: boolean
  highlightId: string | null
  isPhone: boolean
  onOpenTicket?: (ticket: TicketDTO) => void
  onNewTicketInMilestone?: (milestone: TicketDTO | null) => void
}

/** One milestone (or "No milestone") with a sticky header and its rows. */
function SectionBlock({
  section,
  folded,
  onToggle,
  filtersActive,
  highlightId,
  isPhone,
  onOpenTicket,
  onNewTicketInMilestone,
}: SectionBlockProps) {
  const { milestone } = section
  const baseId = sectionId(section)
  const headingId = `${baseId}-title`
  const rowsId = `${baseId}-rows`
  const name = milestone ? milestoneName(milestone) : "No milestone"
  const add = (
    <AddButton
      label={`New ticket in ${milestone ? (milestone.ref ?? milestone.title) : "No milestone"}`}
      onClick={() => onNewTicketInMilestone?.(milestone)}
    />
  )
  const toggle =
    milestone && onToggle ? (
      <FoldToggle folded={folded} name={name} controls={rowsId} onToggle={onToggle} />
    ) : null
  const title = milestone ? (
    <h2 id={headingId} className="flex min-w-0">
      <button
        type="button"
        className="min-w-0 truncate rounded-sm text-left text-4 font-semibold text-foreground decoration-foreground/30 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
        onClick={() => onOpenTicket?.(milestone)}
      >
        {milestone.title}
      </button>
    </h2>
  ) : (
    <h2 id={headingId} className="truncate text-4 font-semibold text-muted-foreground">
      No milestone
    </h2>
  )
  const ref = milestone?.ref ? <KeyBadge>{milestone.ref}</KeyBadge> : null

  const header = isPhone ? (
    <header data-section-header className="sticky top-0 z-[2] flex flex-col gap-2 border-b border-border bg-card/95 px-3 py-2.5 backdrop-blur-sm">
      <div className="flex items-center gap-2">
        {toggle}
        {ref}
        {title}
        {milestone ? (
          <span className="ml-auto flex shrink-0 items-center">
            <StatusIcon status={milestone.status} />
            <span className="sr-only">{STATUS_META[milestone.status].label}</span>
          </span>
        ) : (
          <Counts section={section} filtersActive={filtersActive} className="ml-auto" />
        )}
        {add}
      </div>
      {milestone ? (
        <div className="flex items-center gap-2 pl-9">
          <ProgressBar done={section.done} total={section.total} className="flex-1" />
          <Counts section={section} filtersActive={filtersActive} />
          <DueDateLabel
            dueDate={milestone.due_date}
            status={milestone.status}
            className="whitespace-nowrap"
          />
        </div>
      ) : null}
    </header>
  ) : (
    <header data-section-header className="sticky top-0 z-[2] flex h-14 items-center gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-sm">
      {toggle}
      {ref}
      {title}
      {milestone ? (
        <div className="ml-auto flex shrink-0 items-center gap-4">
          <span className="flex w-[112px] items-center gap-1.5">
            <StatusIcon status={milestone.status} />
            <span className="text-2 text-muted-foreground">
              {STATUS_META[milestone.status].label}
            </span>
          </span>
          <span className="flex w-[72px] whitespace-nowrap">
            <DueDateLabel dueDate={milestone.due_date} status={milestone.status} />
          </span>
          <div className="flex w-[232px] items-center gap-2">
            <ProgressBar done={section.done} total={section.total} className="w-20" />
            <Counts
              section={section}
              filtersActive={filtersActive}
              className="flex-1 text-right"
            />
          </div>
          {add}
        </div>
      ) : (
        <>
          <Counts section={section} filtersActive={filtersActive} />
          <span className="ml-auto">{add}</span>
        </>
      )}
    </header>
  )

  return (
    <section aria-labelledby={headingId} data-section-key={sectionKey(section)}>
      {header}
      {/* Fold: rows collapse through grid-template-rows (design spec 4.5). */}
      <FoldPanel id={rowsId} folded={folded}>
        {section.tickets.length === 0 ? (
          <p className="border-b border-border/70 px-4 py-3 text-3 text-muted-foreground/80">
            No tickets in this milestone yet
          </p>
        ) : (
          <div role="list" aria-labelledby={headingId}>
            {section.tickets.map((ticket) => (
              <div
                key={ticket.id}
                data-flip-key={ticket.id}
                role="listitem"
                className="border-b border-border/70"
              >
                {isPhone ? (
                  <PhoneRow
                    ticket={ticket}
                    leading="status"
                    showMilestone={false}
                    highlighted={highlightId === ticket.id}
                    onOpen={() => onOpenTicket?.(ticket)}
                  />
                ) : (
                  <DesktopRow
                    ticket={ticket}
                    leading="status"
                    showMilestone={false}
                    highlighted={highlightId === ticket.id}
                    onOpen={() => onOpenTicket?.(ticket)}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </FoldPanel>
    </section>
  )
}

/** A done milestone folded to one line (design spec 4.5). */
function FoldedRow({
  section,
  filtersActive,
  onToggle,
  onOpenTicket,
}: {
  section: MilestoneSection
  filtersActive: boolean
  onToggle: () => void
  onOpenTicket?: (ticket: TicketDTO) => void
}) {
  const milestone = section.milestone!
  const rowsId = `${sectionId(section)}-rows`
  const date = doneDate(milestone.done_at)
  return (
    <div
      data-section-key={milestone.id}
      className="flex h-11 items-center gap-3 border-b border-border/70 px-4"
    >
      <FoldToggle
        folded
        name={milestoneName(milestone)}
        controls={rowsId}
        onToggle={onToggle}
      />
      {milestone.ref ? <KeyBadge>{milestone.ref}</KeyBadge> : null}
      <button
        type="button"
        className="min-w-0 truncate rounded-sm text-left text-3 font-medium text-muted-foreground decoration-foreground/30 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
        onClick={() => onOpenTicket?.(milestone)}
      >
        {milestone.title}
      </button>
      <Counts section={section} filtersActive={filtersActive} className="ml-auto" />
      <span className="w-[88px] shrink-0 text-right text-2 whitespace-nowrap text-muted-foreground">
        {date ? `Done ${date}` : null}
      </span>
    </div>
  )
}

/** Loading state (design spec 4.6): two groups of a header and four rows. */
export function MilestonesSkeleton({ className }: { className?: string }) {
  const bar = "animate-pulse rounded-full bg-foreground/[0.06] motion-reduce:animate-none"
  return (
    <div
      aria-busy="true"
      aria-label="Loading milestones"
      className={cn(surfaceClass, "min-h-0 flex-1", className)}
    >
      <div aria-hidden="true">
        {Array.from({ length: 2 }, (_, group) => (
          <div key={group}>
            <div className="flex h-14 items-center gap-3 border-b border-border px-4">
              <div className={cn(bar, "h-5 w-9 rounded-[6px]")} />
              <div className={cn(bar, "h-3.5 w-48")} />
              <div className={cn(bar, "ml-auto h-1.5 w-24")} />
            </div>
            {Array.from({ length: 4 }, (_, row) => (
              <div
                key={row}
                className="flex h-12 items-center border-b border-border/70 px-4"
              >
                <div className={cn(bar, "h-3 w-[40%]")} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
