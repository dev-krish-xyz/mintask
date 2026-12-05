import { describe, expect, it } from "vitest"

import type { Idea, Task } from "@/lib/tasks"

import {
  groupIdeasByDay,
  ideaDayLabel,
  newlyCompletedIds,
  nextHeldIds,
  taskFilterCounts,
  visibleIdeas,
  visibleTasks,
} from "./home-filters"

function task(id: string, completed: boolean, subtasks: boolean[] = []): Task {
  return {
    id,
    title: id,
    completed,
    createdAt: 0,
    subtasks: subtasks.map((done, index) => ({
      id: `${id}-s${index}`,
      title: `step ${index}`,
      completed: done,
    })),
  }
}

const tasks = [
  task("plain-open", false),
  task("plain-done", true),
  task("steps-open", false, [true, false]),
  task("steps-done", false, [true, true]),
]

const ids = (list: Task[]) => list.map((item) => item.id)

describe("taskFilterCounts", () => {
  it("counts open, done and all using task completion", () => {
    expect(taskFilterCounts(tasks)).toEqual({ open: 2, done: 2, all: 4 })
  })

  it("handles an empty list", () => {
    expect(taskFilterCounts([])).toEqual({ open: 0, done: 0, all: 0 })
  })
})

describe("visibleTasks", () => {
  it("keeps incomplete tasks under Open", () => {
    expect(ids(visibleTasks(tasks, "open"))).toEqual(["plain-open", "steps-open"])
  })

  it("keeps complete tasks under Done, including all-steps-done tasks", () => {
    expect(ids(visibleTasks(tasks, "done"))).toEqual(["plain-done", "steps-done"])
  })

  it("returns every task under All in order", () => {
    expect(ids(visibleTasks(tasks, "all"))).toEqual(ids(tasks))
  })

  it("keeps the task being edited visible", () => {
    expect(ids(visibleTasks(tasks, "done", "plain-open"))).toEqual([
      "plain-open",
      "plain-done",
      "steps-done",
    ])
  })

  it("keeps the task whose step is being edited visible", () => {
    expect(ids(visibleTasks(tasks, "open", "steps-done-s1"))).toEqual([
      "plain-open",
      "steps-open",
      "steps-done",
    ])
  })

  it("keeps held (just completed) tasks under Open only", () => {
    expect(ids(visibleTasks(tasks, "open", null, ["plain-done"]))).toEqual([
      "plain-open",
      "plain-done",
      "steps-open",
    ])
    expect(ids(visibleTasks(tasks, "done", null, ["plain-open"]))).toEqual([
      "plain-done",
      "steps-done",
    ])
  })
})

describe("newlyCompletedIds", () => {
  it("finds tasks that went from open to complete, by tick or by last step", () => {
    const next = [
      task("plain-open", true),
      task("plain-done", true),
      task("steps-open", false, [true, true]),
      task("steps-done", false, [true, true]),
      task("brand-new", true),
    ]
    expect(newlyCompletedIds(tasks, next)).toEqual(["plain-open", "steps-open"])
  })

  it("ignores reopened tasks", () => {
    expect(newlyCompletedIds(tasks, [task("plain-done", false)])).toEqual([])
  })
})

describe("nextHeldIds", () => {
  const ticked = tasks.map((item) => (item.id === "plain-open" ? task("plain-open", true) : item))

  it("holds a task completed on the Open tab", () => {
    expect(nextHeldIds([], tasks, ticked, "open")).toEqual(["plain-open"])
  })

  it("holds nothing on the Done or All tabs", () => {
    expect(nextHeldIds([], tasks, ticked, "done")).toEqual([])
    expect(nextHeldIds([], tasks, ticked, "all")).toEqual([])
  })

  it("returns the same list when nothing new completed", () => {
    const held = ["steps-done"]
    expect(nextHeldIds(held, tasks, tasks, "open")).toBe(held)
    expect(nextHeldIds(["plain-open"], tasks, ticked, "open")).toEqual(["plain-open"])
  })
})

describe("visibleIdeas", () => {
  const ideas: Idea[] = [
    { id: "a", text: "a", createdAt: 0, label: "saas" },
    { id: "b", text: "b", createdAt: 0 },
    { id: "c", text: "c", createdAt: 0, label: "article" },
  ]

  it("returns every idea for all", () => {
    expect(visibleIdeas(ideas, "all")).toHaveLength(3)
  })

  it("returns only ideas with the label", () => {
    expect(visibleIdeas(ideas, "saas").map((idea) => idea.id)).toEqual(["a"])
  })
})

describe("groupIdeasByDay", () => {
  const at = (day: string, hour: number) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime()
  const idea = (id: string, createdAt: number): Idea => ({ id, text: id, createdAt })

  it("groups by local day in first-appearance order, keeping order inside a day", () => {
    const groups = groupIdeasByDay([
      idea("a", at("2026-12-05", 18)),
      idea("b", at("2026-12-05", 9)),
      idea("c", at("2026-12-03", 22)),
      idea("d", at("2026-12-05", 1)),
    ])
    expect(groups.map((group) => [group.day, group.ideas.map((item) => item.id)])).toEqual([
      ["2026-12-05", ["a", "b", "d"]],
      ["2026-12-03", ["c"]],
    ])
  })

  it("returns no groups for no ideas", () => {
    expect(groupIdeasByDay([])).toEqual([])
  })
})

describe("ideaDayLabel", () => {
  it("names today and yesterday", () => {
    expect(ideaDayLabel("2026-12-05", "2026-12-05")).toBe("Today")
    expect(ideaDayLabel("2026-12-04", "2026-12-05")).toBe("Yesterday")
    expect(ideaDayLabel("2026-01-01", "2026-01-02")).toBe("Yesterday")
  })

  it("uses the short date otherwise, with the year only for other years", () => {
    const sameYear = ideaDayLabel("2026-12-03", "2026-12-05")
    expect(sameYear).not.toMatch(/2026/)
    expect(sameYear).toMatch(/3/)
    expect(ideaDayLabel("2025-12-31", "2026-12-05")).toMatch(/2025/)
  })

  it("falls back to the plain date before the clock is known", () => {
    expect(ideaDayLabel("2026-12-05", "")).not.toBe("Today")
  })
})
