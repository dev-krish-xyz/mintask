/*
 * Whether the home sidebar's Projects list is open, remembered per browser.
 * Default open. When storage throws (private mode, quota), the choice lives in
 * memory for this tab, like the live updates choice in `src/lib/live/mode.ts`.
 */

export const PROJECTS_OPEN_KEY = "mintask:sidebar:projects-open"
const CHANGE_EVENT = "mintask:sidebar-projects-open"

let memoryOpen: boolean | null = null

export function readProjectsOpen(): boolean {
  if (memoryOpen !== null) return memoryOpen
  try {
    return window.localStorage.getItem(PROJECTS_OPEN_KEY) !== "0"
  } catch {
    return true
  }
}

/** The server render and hydration assume the default. */
export function serverProjectsOpen(): boolean {
  return true
}

export function writeProjectsOpen(open: boolean) {
  memoryOpen = open
  try {
    window.localStorage.setItem(PROJECTS_OPEN_KEY, open ? "1" : "0")
    memoryOpen = null
  } catch {
    // Storage is unavailable; keep the in-memory choice for this tab.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function subscribeProjectsOpen(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === PROJECTS_OPEN_KEY) onChange()
  }
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener("storage", onStorage)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener("storage", onStorage)
  }
}
