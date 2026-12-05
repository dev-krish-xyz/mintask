/**
 * How the board learns about changes made elsewhere (AGI-18).
 * `stream`: a Server-Sent Events stream of the project's version number.
 * `poll`: a timed refresh every few seconds.
 */
export type LiveMode = "stream" | "poll"

/** The per-browser choice; `auto` follows the server default. */
export type LiveChoice = "auto" | LiveMode

export const LIVE_CHOICE_KEY = "mintask:live-updates"
const CHANGE_EVENT = "mintask:live-updates-change"

export function isLiveMode(value: unknown): value is LiveMode {
  return value === "stream" || value === "poll"
}

export function isLiveChoice(value: unknown): value is LiveChoice {
  return value === "auto" || isLiveMode(value)
}

/**
 * The server default, for server code only. `MINTASK_LIVE_UPDATES` wins;
 * otherwise Vercel gets timed refresh (long-lived functions are billed while
 * open) and everything else gets the stream.
 */
export function serverLiveMode(
  env: Record<string, string | undefined> = process.env
): LiveMode {
  const configured = env.MINTASK_LIVE_UPDATES?.trim().toLowerCase()
  if (isLiveMode(configured)) return configured
  return env.VERCEL === "1" ? "poll" : "stream"
}

export function effectiveLiveMode(
  choice: LiveChoice,
  serverMode: LiveMode
): LiveMode {
  return choice === "auto" ? serverMode : choice
}

/**
 * This tab's choice when storage cannot hold it (private mode, quota), so
 * the menu still reflects what was picked until the page reloads.
 */
let memoryChoice: LiveChoice | null = null

/** The browser's saved choice; `auto` when unset, invalid or unreadable. */
export function readLiveChoice(): LiveChoice {
  if (memoryChoice !== null) return memoryChoice
  try {
    const stored = window.localStorage.getItem(LIVE_CHOICE_KEY)
    return isLiveChoice(stored) ? stored : "auto"
  } catch {
    return "auto"
  }
}

export function writeLiveChoice(choice: LiveChoice) {
  memoryChoice = choice
  try {
    if (choice === "auto") window.localStorage.removeItem(LIVE_CHOICE_KEY)
    else window.localStorage.setItem(LIVE_CHOICE_KEY, choice)
    // Saved, so other tabs and later reads agree with storage again.
    memoryChoice = null
  } catch {
    // Storage is unavailable; keep the in-memory choice for this tab.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** For `useSyncExternalStore`: this tab's writes and other tabs' changes. */
export function subscribeLiveChoice(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== LIVE_CHOICE_KEY) return
    memoryChoice = null
    onChange()
  }
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener("storage", onStorage)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener("storage", onStorage)
  }
}

/** Server render and hydration: the server default until the browser is read. */
export function serverLiveChoice(): LiveChoice {
  return "auto"
}
