"use client"

import { useId, useRef, useState, type KeyboardEvent } from "react"
import { Plus } from "lucide-react"

import type { Task } from "@/lib/tasks"
import { useEnterIds, useFlipList, useSlidingIndicator, useSwapIn } from "@/hooks/use-motion"
import { ghostExit } from "@/lib/motion"
import { cn } from "@/lib/utils"

import {
  newlyCompletedIds,
  nextHeldIds,
  TASK_FILTERS,
  taskFilterCounts,
  visibleTasks,
  type TaskFilter,
} from "./home-filters"
import { focusRing } from "./home-styles"
import { estimateCardHeight, masonryColumns, shortestColumn } from "./masonry"
import { TaskCard, type TaskCardActions } from "./task-card"

type TaskGridProps = TaskCardActions & {
  tasks: Task[]
  editingId: string | null
  onEditingIdChange: (id: string | null) => void
  onCreate: () => void
  /** The workspace shown; completed tasks held on the Open tab are released when it changes. */
  scopeKey: string
  /** "auto" is two columns once the section is wide enough; "single" always stacks. */
  columns?: "auto" | "single"
  /** Shows "Click a step to tick it off" beside the tabs. */
  showHint?: boolean
  className?: string
}

const EMPTY_FILTER: Record<TaskFilter, { title: string; body: string }> = {
  open: { title: "Everything is done", body: "Nice work. Add a task when something new comes up." },
  done: { title: "Nothing done yet", body: "Tick off a task or all of its steps and it lands here." },
  all: { title: "No tasks yet", body: "Add a task and break it into steps." },
}

/** Desktop home task area: Open / Done / All tabs, a grid of task cards, a New task tile. */
export function TaskGrid({
  tasks,
  editingId,
  onEditingIdChange,
  onCreate,
  scopeKey,
  columns = "auto",
  showHint = true,
  className,
  ...actions
}: TaskGridProps) {
  const [filter, setFilter] = useState<TaskFilter>("open")
  // Tasks completed on the Open tab stay (shown done) until the tab or workspace changes.
  const [heldIds, setHeldIds] = useState<readonly string[]>([])
  const [previousTasks, setPreviousTasks] = useState(tasks)
  const [heldScope, setHeldScope] = useState(scopeKey)
  const [announcement, setAnnouncement] = useState("")
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const tabListRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const panelId = useId()

  let held = heldIds
  if (scopeKey !== heldScope) {
    setHeldScope(scopeKey)
    setPreviousTasks(tasks)
    held = []
    setHeldIds(held)
  } else if (tasks !== previousTasks) {
    setPreviousTasks(tasks)
    held = nextHeldIds(heldIds, previousTasks, tasks, filter)
    if (held !== heldIds) setHeldIds(held)
    if (newlyCompletedIds(previousTasks, tasks).length > 0) {
      // The trailing no-break space toggles so a repeat still counts as new text.
      setAnnouncement((text) => (text === "Task done" ? "Task done " : "Task done"))
    }
  }

  const counts = taskFilterCounts(tasks)
  const visible = visibleTasks(tasks, filter, editingId, held)
  const heights = visible.map(estimateCardHeight)
  const masonryCols = masonryColumns(heights, columns === "auto" ? 2 : 1)
  const masonry = {
    columns: masonryCols,
    tileColumn: shortestColumn(heights, masonryCols),
  }

  const listKey = `${scopeKey}:${filter}`
  // New tasks rise in; the scope includes the filter so switching tabs never replays it.
  const entering = useEnterIds(
    tasks.map((task) => task.id),
    listKey
  )
  const { indicatorRef, ready: indicatorReady } = useSlidingIndicator(tabListRef, filter)
  useSwapIn(panelRef, filter, { variant: "fade" })
  useFlipList(panelRef, { resetKey: listKey })

  // The deleted card fades out as a ghost while the real one leaves at once,
  // so siblings glide into the gap at the same time.
  const { onDelete } = actions
  function deleteTask(taskId: string) {
    ghostExit(panelRef.current, taskId)
    onDelete(taskId)
  }

  function selectFilter(next: TaskFilter) {
    if (next === filter) return
    setFilter(next)
    setHeldIds([])
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TASK_FILTERS.length - 1
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % TASK_FILTERS.length
        : event.key === "ArrowLeft"
          ? (index + last) % TASK_FILTERS.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null
    if (next === null) return
    event.preventDefault()
    selectFilter(TASK_FILTERS[next].value)
    tabRefs.current[next]?.focus()
  }

  const liveRegion = (
    <p role="status" aria-live="polite" className="sr-only">
      {announcement}
    </p>
  )

  if (tasks.length === 0) {
    return (
      <section aria-label="Tasks" className={cn("flex min-w-0 flex-col", className)}>
        <NewTaskTile onCreate={onCreate} empty />
        {liveRegion}
      </section>
    )
  }

  return (
    <section aria-label="Tasks" className={cn("@container/tasks flex min-w-0 flex-col gap-3.5", className)}>
      {liveRegion}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          ref={tabListRef}
          role="tablist"
          aria-label="Filter tasks"
          data-indicator-ready={indicatorReady ? "" : undefined}
          className="relative inline-flex gap-0.5 rounded-[13px] bg-muted p-1"
        >
          {/* One pill slides between tabs; until it is measured, the selected tab draws its own. */}
          <span
            ref={indicatorRef}
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute top-0 left-0 rounded-[9px] bg-card shadow-[0_1px_2px_oklch(0_0_0/0.08)] dark:bg-foreground/[0.12] dark:shadow-none",
              !indicatorReady && "invisible"
            )}
          />
          {TASK_FILTERS.map(({ value, label }, index) => {
            const selected = filter === value
            return (
              <button
                key={value}
                ref={(node) => {
                  tabRefs.current[index] = node
                }}
                type="button"
                data-indicator-key={value}
                role="tab"
                aria-selected={selected}
                aria-controls={panelId}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectFilter(value)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={cn(
                  focusRing,
                  "relative z-10 rounded-[9px] px-[13px] py-1.5 text-[13px] transition-colors duration-150",
                  // 44px tall hit area on touch; the pill stays compact.
                  "pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-[7px]",
                  selected
                    ? "font-semibold text-foreground"
                    : "font-medium text-muted-foreground hover:text-foreground",
                  selected &&
                    !indicatorReady &&
                    "bg-card shadow-[0_1px_2px_oklch(0_0_0/0.08)] dark:bg-foreground/[0.12] dark:shadow-none"
                )}
              >
                {label} <span className="tabular-nums text-muted-foreground">{counts[value]}</span>
              </button>
            )
          })}
        </div>
        {showHint ? (
          <span className="text-[12.5px] text-muted-foreground">Click a step to tick it off</span>
        ) : null}
      </div>

      <div
        ref={panelRef}
        id={panelId}
        role="tabpanel"
        aria-label={`${TASK_FILTERS.find((item) => item.value === filter)?.label} tasks`}
        className={cn(
          "relative flex flex-col",
          columns === "auto"
            ? "gap-3.5 @min-[640px]/tasks:flex-row @min-[640px]/tasks:items-start"
            : "gap-3"
        )}
      >
        {visible.length === 0 ? (
          <>
            <div className="flex flex-col items-center gap-1 rounded-2xl bg-foreground/[0.025] px-6 py-9 text-center dark:bg-foreground/[0.04]">
              <p className="text-[14px] font-semibold tracking-[-0.015em] text-foreground">
                {EMPTY_FILTER[filter].title}
              </p>
              <p className="max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">
                {EMPTY_FILTER[filter].body}
              </p>
            </div>
            <NewTaskTile onCreate={onCreate} />
          </>
        ) : (
          // Masonry: each card goes into the shorter column and keeps its own
          // height. On a narrow panel the columns dissolve (`contents`) and
          // `order` restores the original top-to-bottom sequence.
          masonry.columns.map((indexes, column) => (
            <div
              key={column}
              className={cn(
                "contents",
                columns === "auto" &&
                  "@min-[640px]/tasks:flex @min-[640px]/tasks:min-w-0 @min-[640px]/tasks:flex-1 @min-[640px]/tasks:flex-col @min-[640px]/tasks:gap-3.5"
              )}
            >
              {indexes.map((index) => {
                const task = visible[index]
                return (
                  <div key={task.id} className="min-w-0" style={{ order: index }}>
                    <TaskCard
                      task={task}
                      editingId={editingId}
                      onEditingIdChange={onEditingIdChange}
                      {...actions}
                      onDelete={deleteTask}
                      className={entering.has(task.id) ? "mt-enter" : undefined}
                    />
                  </div>
                )
              })}
              {column === masonry.tileColumn ? (
                <div className="flex min-w-0 flex-col" style={{ order: visible.length }}>
                  <NewTaskTile onCreate={onCreate} />
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
    </section>
  )
}

function NewTaskTile({ onCreate, empty = false }: { onCreate: () => void; empty?: boolean }) {
  return (
    <button
      type="button"
      onClick={onCreate}
      aria-label="New task"
      data-flip-key={empty ? undefined : "new-task-tile"}
      className={cn(
        focusRing,
        "mt-press flex flex-col items-center justify-center gap-2 self-stretch rounded-2xl border-[1.5px] border-dashed border-black/[0.12] px-6 text-muted-foreground hover:border-black/[0.18] hover:bg-foreground/[0.02] hover:text-foreground dark:border-white/15 dark:hover:border-white/25 dark:hover:bg-foreground/[0.03]",
        empty ? "min-h-[240px] py-12" : "min-h-[120px] py-6"
      )}
    >
      {empty ? (
        <>
          <span className="text-[15px] font-semibold tracking-[-0.025em] text-foreground">No tasks yet</span>
          <span className="mb-2 max-w-[260px] text-center text-[13px] leading-relaxed">
            Add a task and break it into steps when the work needs it.
          </span>
        </>
      ) : null}
      <Plus aria-hidden="true" className="size-5" />
      <span className="text-[13.5px] font-medium">New task</span>
      <kbd className="rounded-[5px] border border-black/10 px-1.5 py-px font-mono text-[11px] text-muted-foreground dark:border-white/15">
        N
      </kbd>
    </button>
  )
}
