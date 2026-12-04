import type { Task } from "@/lib/tasks"

/**
 * Rough rendered height of a task card, used only to balance the masonry
 * columns. Exactness does not matter: the cards keep their natural heights,
 * this just decides which column each one goes into.
 */
export function estimateCardHeight(task: Task): number {
  const header = 64
  const titleExtraLines = Math.max(0, Math.ceil(task.title.length / 32) - 1)
  const steps = task.subtasks.length * 33
  const addStepRow = 34
  return header + titleExtraLines * 20 + steps + addStepRow
}

/**
 * Splits items into `count` columns, each item going to the column that is
 * currently shortest (the first one on ties), so the reading order stays
 * close to left to right, top to bottom. Returns item indexes per column.
 */
export function masonryColumns(heights: number[], count: number): number[][] {
  const columns: number[][] = Array.from({ length: Math.max(1, count) }, () => [])
  const totals = columns.map(() => 0)
  heights.forEach((height, index) => {
    let target = 0
    for (let column = 1; column < totals.length; column += 1) {
      if (totals[column] < totals[target]) target = column
    }
    columns[target].push(index)
    totals[target] += height
  })
  return columns
}

/** The column with the least content, where the "New task" tile goes. */
export function shortestColumn(heights: number[], columns: number[][]): number {
  let best = 0
  let bestTotal = Infinity
  columns.forEach((indexes, column) => {
    const total = indexes.reduce((sum, index) => sum + heights[index], 0)
    if (total < bestTotal) {
      best = column
      bestTotal = total
    }
  })
  return best
}
