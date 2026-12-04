"use client"

import { useCallback, useSyncExternalStore } from "react"

const KEY = "mintask:sidebar-open"
const EVENT = "mintask:sidebar-open-change"

/** Used when storage is blocked, so closing still works for this page view. */
let memory = true

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "false"
  } catch {
    return memory
  }
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) onChange()
  }
  window.addEventListener("storage", onStorage)
  window.addEventListener(EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(EVENT, onChange)
  }
}

/**
 * Whether the desktop sidebar is open, remembered per browser. The server
 * and the first client render always say open, so markup matches.
 */
export function useSidebarOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(subscribe, read, () => true)
  const setOpen = useCallback((next: boolean) => {
    memory = next
    try {
      localStorage.setItem(KEY, String(next))
    } catch {
      // Storage blocked: `memory` carries the change for this page view.
    }
    window.dispatchEvent(new Event(EVENT))
  }, [])
  return [open, setOpen]
}
