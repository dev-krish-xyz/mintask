// Server-safe helpers for auth pages. No hooks here, so server pages can import it.

export type SearchParams = Promise<Record<string, string | string[] | undefined>>

/** The first value of a search param, or undefined. */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/** "?redirect=..." for a safe path, or "" when it is just "/". */
export function redirectQuery(path: string): string {
  return path === "/" ? "" : `?redirect=${encodeURIComponent(path)}`
}
