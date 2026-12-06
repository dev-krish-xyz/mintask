/**
 * Milestone progress as a whole-number percent, rounded down, so 100 shows
 * only when every child is done and 1 when any child is done but rounding
 * would give 0. Zero when there is nothing to measure.
 */
export function progressPercent(done: number, total: number) {
  if (total <= 0 || done <= 0) return 0
  if (done >= total) return 100
  // Multiply first: 57 / 100 * 100 is 56.99… in floating point.
  return Math.max(1, Math.floor((done * 100) / total))
}
