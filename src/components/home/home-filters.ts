import { addDaysToKey, formatShortDate, parseDateKey, toDateKey } from "@/lib/dates"
import type { IdeaLabel } from "@/lib/idea-labels"
import { getTaskProgress, type Idea, type Task } from "@/lib/tasks"

export type TaskFilter = "open" | "done" | "all"

export const TASK_FILTERS: { value: TaskFilter; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "done", label: "Done" },
  { value: "all", label: "All" },
]

function isComplete(task: Task) {
  return getTaskProgress(task).isComplete
}

export function taskFilterCounts(tasks: Task[]): Record<TaskFilter, number> {
  const done = tasks.filter(isComplete).length
  return { open: tasks.length - done, done, all: tasks.length }
}

/**
 * Tasks shown under a tab. A task that holds the item being edited (its title
 * or one of its steps) stays visible, so a new task or a new step never
 * vanishes mid-edit because it no longer matches the tab.
 */
export function visibleTasks(
  tasks: Task[],
  filter: TaskFilter,
  editingId: string | null = null,
  /** Tasks completed while the Open tab was showing; they stay until the tab or workspace changes. */
  heldIds: readonly string[] = []
): Task[] {
  if (filter === "all") return tasks
  const wantDone = filter === "done"
  return tasks.filter(
    (task) =>
      isComplete(task) === wantDone ||
      (filter === "open" && heldIds.includes(task.id)) ||
      holdsItem(task, editingId)
  )
}

/** The task is the item being edited, or holds the step being edited. */
export function holdsItem(task: Task, editingId: string | null): boolean {
  return (
    editingId !== null &&
    (task.id === editingId || task.subtasks.some((subtask) => subtask.id === editingId))
  )
}

/** Ids of tasks open in `previous` and complete in `next` (tasks in only one list are ignored). */
export function newlyCompletedIds(previous: Task[], next: Task[]): string[] {
  const wasOpen = new Set(previous.filter((task) => !isComplete(task)).map((task) => task.id))
  return next.filter((task) => wasOpen.has(task.id) && isComplete(task)).map((task) => task.id)
}

/**
 * The held list after `tasks` changed from `previous`: on the Open tab, tasks
 * that just got completed join it so their card does not vanish under the
 * user's finger (and focus does not fall to the page).
 */
export function nextHeldIds(
  held: readonly string[],
  previous: Task[],
  tasks: Task[],
  filter: TaskFilter
): readonly string[] {
  if (filter !== "open") return held
  const added = newlyCompletedIds(previous, tasks).filter((id) => !held.includes(id))
  return added.length === 0 ? held : [...held, ...added]
}

export type IdeaFilter = IdeaLabel | "all"

export function visibleIdeas(ideas: Idea[], filter: IdeaFilter): Idea[] {
  if (filter === "all") return ideas
  return ideas.filter((idea) => idea.label === filter)
}

export type IdeaDayGroup = { day: string; ideas: Idea[] }

/**
 * Ideas grouped by the local day they were captured, in the order each day
 * first appears (the vault is newest first, so the days are too).
 */
export function groupIdeasByDay(ideas: Idea[]): IdeaDayGroup[] {
  const groups = new Map<string, Idea[]>()
  for (const idea of ideas) {
    const day = toDateKey(new Date(idea.createdAt))
    const group = groups.get(day)
    if (group) group.push(idea)
    else groups.set(day, [idea])
  }
  return Array.from(groups, ([day, items]) => ({ day, ideas: items }))
}

/**
 * Heading for a day of ideas: "Today", "Yesterday", "Thu 3 Dec", or with the
 * year once it is not this year. `today` is `""` before the client clock is
 * known, which falls back to the plain date.
 */
export function ideaDayLabel(day: string, today: string): string {
  if (today) {
    if (day === today) return "Today"
    if (day === addDaysToKey(today, -1)) return "Yesterday"
    if (day.slice(0, 4) !== today.slice(0, 4)) {
      return parseDateKey(day).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    }
  }
  return formatShortDate(day)
}
