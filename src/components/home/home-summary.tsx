"use client"

import { formatShortDate } from "@/lib/dates"
import { getDayProgress, type Task, type Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import {
  activityCells,
  completionStreak,
  stepCount,
  type ActivityCell,
  type ActivityLevel,
} from "./home-data"
import { hairline } from "./home-styles"
import { ProgressDial } from "./progress-dial"

type HomeSummaryProps = {
  tasks: Task[]
  workspaces: Workspace[]
  today: string
  /** "compact" is the phone layout: progress and steps side by side, activity below. */
  variant?: "full" | "compact"
}

const bigNumber =
  "leading-[1.15] font-extrabold tracking-[-0.04em] text-foreground tabular-nums"

const levelClass: Record<ActivityLevel, string> = {
  0: "bg-foreground/[0.06] dark:bg-foreground/[0.08]",
  1: "bg-foreground/[0.13] dark:bg-foreground/[0.16]",
  2: "bg-violet-300 dark:bg-violet-900",
  3: "bg-violet-500 dark:bg-violet-600",
  4: "bg-violet-800 dark:bg-violet-400",
}

const ACTIVITY_DAYS = 42

/** "Day at a glance": task progress, step progress, recent activity. */
export function HomeSummary({
  tasks,
  workspaces,
  today,
  variant = "full",
}: HomeSummaryProps) {
  const progress = getDayProgress(tasks)
  // Leaf-based, like every other percent in the app (sidebar, calendar, phone).
  const percent = progress.leafTotal === 0 ? 0 : progress.percent
  const count = stepCount(tasks)
  const countPercent = count.total === 0 ? 0 : Math.round((count.done / count.total) * 100)
  const compact = variant === "compact"
  const cellPadding = compact ? "px-4 py-4" : "px-[22px] py-5"
  const dial = compact
    ? { viewBox: 56, radius: 23.5, strokeWidth: 6, className: "size-14" }
    : { viewBox: 76, radius: 32, strokeWidth: 7, className: "size-[76px]" }

  return (
    <section
      aria-label="Day at a glance"
      className={cn(
        "grid overflow-hidden border bg-card shadow-[0_1px_2px_oklch(0_0_0/0.04),0_6px_20px_oklch(0_0_0/0.035)] dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)]",
        "border-black/[0.07] dark:border-white/10",
        compact ? "grid-cols-2 rounded-2xl" : "grid-cols-3 rounded-[18px]"
      )}
    >
      <div className={cn("flex min-w-0 items-center", compact ? "gap-3" : "gap-4", cellPadding)}>
        <ProgressDial percent={percent} label={`${percent} percent done`} {...dial} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className={cn(bigNumber, compact ? "text-[28px]" : "text-[34px]")}>
            {percent}%
          </span>
          <span className="text-[14px] text-muted-foreground">
            {progress.taskTotal === 0
              ? "No tasks yet"
              : compact
                ? `${progress.taskCompleted} of ${progress.taskTotal} tasks`
                : `${progress.taskCompleted} of ${progress.taskTotal} tasks done`}
          </span>
        </div>
      </div>

      <div
        className={cn(
          "flex min-w-0 flex-col justify-center gap-3 border-l",
          cellPadding,
          hairline
        )}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className={cn(bigNumber, compact ? "text-[28px]" : "text-[34px]")}>
            {count.done}
            <span className="text-[19px] font-semibold tracking-[-0.02em] text-muted-foreground">
              {" "}
              / {count.total}
            </span>
          </span>
          <span className="text-[14px] text-muted-foreground">
            {count.total === 1 ? count.unit.slice(0, -1) : count.unit}
          </span>
        </div>
        <div
          aria-hidden="true"
          className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.07] dark:bg-foreground/[0.12]"
        >
          <div
            className="h-full rounded-full bg-foreground transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${countPercent}%` }}
          />
        </div>
      </div>

      <ActivityCellView
        workspaces={workspaces}
        today={today}
        className={compact ? "col-span-2 border-t px-4 py-4" : "border-l px-[22px] py-[18px]"}
      />
    </section>
  )
}

function ActivityCellView({
  workspaces,
  today,
  className,
}: {
  workspaces: Workspace[]
  today: string
  className: string
}) {
  // Before the client clock is known, show neutral cells and no streak, so
  // the markup does not depend on the server's date.
  const known = today !== ""
  const cells = known ? activityCells(workspaces, today, ACTIVITY_DAYS) : []
  const streak = known ? completionStreak(workspaces, today) : 0
  const daysWithTasks = cells.filter((cell) => cell.level > 0).length
  const daysDone = cells.filter((cell) => cell.level === 4).length

  return (
    <div className={cn("flex min-w-0 flex-col gap-2.5", hairline, className)}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-foreground">Last 6 weeks</h2>
        {known ? (
          <span className="truncate text-[13px] text-muted-foreground">
            {streak > 0 ? `${streak} day streak` : "No streak yet"}
          </span>
        ) : null}
      </div>
      <div
        role="img"
        aria-label={
          known
            ? `${daysWithTasks} of the last ${cells.length} days had tasks, ${daysDone} fully done`
            : "Recent activity"
        }
        className="grid grid-cols-14 gap-[3px]"
      >
        {known
          ? cells.map((cell) => (
              <span
                key={cell.date}
                title={cellTitle(cell)}
                className={cn("block aspect-square rounded-[3px]", levelClass[cell.level])}
              />
            ))
          : Array.from({ length: ACTIVITY_DAYS }, (_, index) => (
              <span
                key={index}
                className={cn("block aspect-square rounded-[3px]", levelClass[0])}
              />
            ))}
      </div>
    </div>
  )
}

function cellTitle(cell: ActivityCell) {
  const day = formatShortDate(cell.date)
  if (cell.taskTotal === 0) return `${day}: no tasks`
  return `${day}: ${cell.percent}% done`
}
