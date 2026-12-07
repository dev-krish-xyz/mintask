"use client"

import { useId, useState } from "react"
import Link from "next/link"
import { CircleCheck, Ellipsis, Pencil, Trash2 } from "lucide-react"

import { hairline } from "@/components/home/home-styles"
import { KeyBadge } from "@/components/projects/key-badge"
import { ProgressBar } from "@/components/projects/progress-bar"
import {
  formatFullTime,
  formatRelativeTime,
} from "@/components/projects/relative-time"
import { ModelLogo } from "@/components/tickets/model-badge"
import { ProgressRing, StatusDot } from "@/components/tickets/ticket-meta"
import { Button } from "@/components/ui/button"
import { FoldChevron, FoldPanel } from "@/components/ui/fold"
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
import { modelProvider, modelShortName } from "@/lib/tickets/model-provider"
import type { TicketStatus } from "@/lib/tickets/status"
import { progressPercent } from "@/lib/tickets/progress"
import type {
  ProjectMilestoneDTO,
  ProjectSummaryDTO,
} from "@/lib/tickets/types"
import { milestoneBoardPath, projectPath } from "@/lib/tickets/project-routes"
import { cn } from "@/lib/utils"

const sectionLabelClass =
  "text-1 font-semibold tracking-caps uppercase text-muted-foreground"

/** Open statuses in the order the card lists them, with their labels. */
const OPEN_COUNTS: { status: TicketStatus; label: string }[] = [
  { status: "in_progress", label: "in progress" },
  { status: "in_review", label: "in review" },
  { status: "todo", label: "todo" },
  { status: "backlog", label: "backlog" },
]

const MAX_LOGOS = 3

/** One model per provider (unknown providers share one slot), first seen first. */
function logoModels(models: string[]) {
  const seen = new Map<string, string>()
  for (const model of models) {
    const provider = modelProvider(model) ?? "other"
    if (!seen.has(provider)) seen.set(provider, model)
  }
  return [...seen.values()]
}

/** Toggle and rows: 32px, 44px on phones and touch (design spec 4). */
const accordionRowHeight = "h-8 max-sm:h-11 pointer-coarse:h-11"

/** The milestone's board, or the project when the milestone has no name. */
function milestoneHref(projectKey: string, milestone: ProjectMilestoneDTO) {
  return milestone.name
    ? milestoneBoardPath(projectKey, milestone.name)
    : projectPath(projectKey)
}

/**
 * Every milestone under the current milestone showcase (design spec 4):
 * folded by default, open state per card and in memory only. The toggle and
 * list sit above the card's stretched link, so they act on their own.
 */
function MilestoneAccordion({
  projectKey,
  milestones,
}: {
  projectKey: string
  milestones: ProjectMilestoneDTO[]
}) {
  const [open, setOpen] = useState(false)
  const listId = useId()

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "relative z-10 mt-2 -mx-2 flex w-[calc(100%+1rem)] items-center gap-1.5 rounded-lg px-2 text-2 font-medium text-muted-foreground outline-none",
          "hover:bg-foreground/[0.04] hover:text-foreground dark:hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-ring/60",
          accordionRowHeight
        )}
      >
        <FoldChevron folded={!open} className="size-3.5" />
        All milestones ({milestones.length})
      </button>
      {/* Rows span the toggle's width (content + 2 × 8px); the extra 2px each
          side and below keeps their focus ring inside the fold's clip. */}
      <FoldPanel id={listId} folded={!open} className="-mx-2.5">
        <ul
          aria-label="Milestones"
          className="relative z-10 mt-1 flex flex-col px-0.5 pb-0.5"
        >
          {milestones.map((milestone) => {
            const isDone = milestone.status === "done"
            const { done, total } = milestone.progress
            return (
              <li key={milestone.key}>
                <Link
                  href={milestoneHref(projectKey, milestone)}
                  title={milestone.title}
                  className={cn(
                    "group/milestone grid grid-cols-[auto_minmax(0,1fr)_3rem_3.5rem] items-center gap-2 rounded-lg px-2 outline-none",
                    "hover:bg-foreground/[0.04] dark:hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-ring/60",
                    accordionRowHeight
                  )}
                >
                  {milestone.ref ? <KeyBadge>{milestone.ref}</KeyBadge> : <span />}
                  <span
                    className={cn(
                      "truncate text-3 group-hover/milestone:text-foreground",
                      isDone ? "text-muted-foreground" : "text-foreground"
                    )}
                  >
                    {milestone.title}
                  </span>
                  <ProgressBar done={done} total={total} className="h-1 w-12" />
                  {isDone ? (
                    <span className="inline-flex items-center justify-end gap-1 text-2 tabular-nums text-emerald-700 dark:text-emerald-400">
                      <CircleCheck aria-label="Done" className="size-3.5 shrink-0" />
                      {total > 0 ? `${progressPercent(done, total)}%` : null}
                    </span>
                  ) : (
                    <span className="text-right text-2 tabular-nums text-muted-foreground">
                      {total > 0 ? `${progressPercent(done, total)}%` : null}
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </FoldPanel>
    </>
  )
}

export const projectCardClass = cn(
  "group/project relative flex flex-col rounded-[14px] bg-card p-4",
  "ring-1 ring-black/[0.06] shadow-[0_1px_2px_oklch(0_0_0/0.04),0_4px_14px_oklch(0_0_0/0.035)]",
  "dark:ring-white/10 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)]"
)

/** One project on the Projects page (design spec 1.3). */
export function ProjectCard({
  project,
  now,
  onRename,
  onDelete,
}: {
  project: ProjectSummaryDTO
  now: Date
  onRename: () => void
  onDelete: () => void
}) {
  const { counts, total, done, current_milestone: milestone } = project
  const empty = total === 0
  const allDone = !empty && done >= total
  const percent = total > 0 ? Math.round((done / total) * 100) : 0
  const logos = logoModels(project.models)
  const shownLogos = logos.slice(0, MAX_LOGOS)
  const modelNames = project.models.map(modelShortName)

  return (
    <article
      className={cn(
        projectCardClass,
        "transition-[box-shadow] duration-150 hover:ring-black/[0.1] hover:shadow-[0_1px_2px_oklch(0_0_0/0.05),0_8px_22px_oklch(0_0_0/0.06)] dark:hover:ring-white/[0.16]",
        // Only the stretched name link rings the card; the milestone rows ring themselves.
        "has-[a[data-card-link]:focus-visible]:ring-2 has-[a[data-card-link]:focus-visible]:ring-ring/60"
      )}
    >
      <div className="flex h-7 items-center gap-2">
        <KeyBadge size="md">{project.key}</KeyBadge>
        <Link
          data-card-link
          href={projectPath(project.key)}
          title={project.name}
          className="min-w-0 flex-1 truncate text-5 font-bold text-foreground outline-none after:absolute after:inset-0 after:rounded-[14px] after:content-['']"
        >
          {project.name}
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`${project.name} options`}
              className="relative z-10 text-muted-foreground hover:text-foreground"
            >
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onRename}>
              <Pencil />
              Rename project…
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 />
              Delete project…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-4">
        {empty ? (
          <p className="text-3 text-muted-foreground">No tickets yet</p>
        ) : (
          <div className="flex items-baseline justify-between text-3 tabular-nums">
            <p className="text-muted-foreground">
              <span className="font-semibold text-foreground">{done}</span> of{" "}
              {total} done
            </p>
            {allDone ? (
              <span className="inline-flex items-center gap-1 text-2 font-medium text-emerald-700 dark:text-emerald-400">
                <CircleCheck aria-hidden="true" className="size-3.5" />
                All done
              </span>
            ) : (
              <span className="text-2 text-muted-foreground">{percent}%</span>
            )}
          </div>
        )}
        <ProgressBar done={done} total={total} className="mt-2 w-full" />
      </div>

      {empty ? null : allDone ? (
        <p className="mt-3 text-2 text-muted-foreground">Nothing open</p>
      ) : (
        <ul className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-2 tabular-nums text-muted-foreground">
          {OPEN_COUNTS.filter(({ status }) => counts[status] > 0).map(
            ({ status, label }) => (
              <li key={status} className="inline-flex items-center gap-1.5">
                <StatusDot status={status} />
                <span>
                  <span className="font-medium text-foreground">
                    {counts[status]}
                  </span>{" "}
                  {label}
                </span>
              </li>
            )
          )}
        </ul>
      )}

      <div className={cn("mt-4 border-t pt-3", hairline)}>
        <p className={sectionLabelClass}>Current milestone</p>
        {milestone ? (
          <div className="mt-1.5 flex items-center gap-2">
            {milestone.ref ? <KeyBadge>{milestone.ref}</KeyBadge> : null}
            <span
              title={milestone.title}
              className="min-w-0 flex-1 truncate text-3 font-medium text-foreground"
            >
              {milestone.title}
            </span>
            <ProgressRing
              done={milestone.progress.done}
              total={milestone.progress.total}
            />
            <span className="text-2 tabular-nums text-muted-foreground">
              {milestone.progress.done} of {milestone.progress.total}
            </span>
          </div>
        ) : allDone && !empty ? (
          <p className="mt-1.5 flex items-center gap-1.5 text-3 text-muted-foreground">
            <CircleCheck
              aria-hidden="true"
              className="size-3.5 text-emerald-600 dark:text-emerald-400"
            />
            All milestones done
          </p>
        ) : (
          <p className="mt-1.5 text-3 text-muted-foreground">
            No milestones yet
          </p>
        )}
        {project.milestones.length > 0 ? (
          <MilestoneAccordion
            projectKey={project.key}
            milestones={project.milestones}
          />
        ) : null}
      </div>

      <div className="mt-auto flex items-center gap-2 pt-4 text-2 text-muted-foreground">
        <span>
          {empty ? "Created " : "Active "}
          <time
            dateTime={project.last_activity_at}
            title={formatFullTime(project.last_activity_at)}
          >
            {formatRelativeTime(project.last_activity_at, now)}
          </time>
        </span>
        {logos.length > 0 ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                aria-label={`Models: ${modelNames.join(", ")}`}
                className="relative z-10 ml-auto flex items-center gap-1.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                {shownLogos.map((model) => (
                  <ModelLogo key={model} model={model} className="size-3.5" />
                ))}
                {logos.length > MAX_LOGOS ? (
                  <span className="tabular-nums">
                    +{logos.length - MAX_LOGOS}
                  </span>
                ) : null}
              </span>
            </TooltipTrigger>
            <TooltipContent>{modelNames.join(", ")}</TooltipContent>
          </Tooltip>
        ) : null}
      </div>
    </article>
  )
}
