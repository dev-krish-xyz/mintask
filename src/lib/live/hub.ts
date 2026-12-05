import { inArray } from "drizzle-orm"

import { getDb } from "@/db"
import { projects } from "@/db/schema"

/*
 * One shared change checker per server instance (AGI-18). While at least one
 * live stream is open, it reads the version of every watched project in one
 * query every 300 ms and tells each watcher when its project's version moved
 * or the project is gone. With no watchers it does nothing at all.
 */

/** A version as a decimal string, or null when the project is gone. */
export type VersionListener = (version: string | null) => void

/** Reads the current versions of these project ids; missing ids are gone. */
export type FetchVersions = (ids: string[]) => Promise<Map<string, string>>

type Watcher = { listener: VersionListener; last: string | undefined }

export type Hub = {
  /**
   * Watches a project. `known` is the version the caller already has, so it
   * is only told about later changes. Returns an idempotent unsubscribe.
   */
  watch(projectId: string, listener: VersionListener, known?: string): () => void
  /** Number of open watchers (for tests and diagnostics). */
  size(): number
}

export function createHub({
  fetchVersions,
  intervalMs = 300,
  log = console.error,
}: {
  fetchVersions: FetchVersions
  intervalMs?: number
  log?: (message: string) => void
}): Hub {
  const watched = new Map<string, Set<Watcher>>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let running = false
  let failing = false

  const count = () => {
    let total = 0
    for (const set of watched.values()) total += set.size
    return total
  }

  // A timeout chain, not an interval: a slow query never overlaps the next.
  const schedule = () => {
    if (timer || running || watched.size === 0) return
    timer = setTimeout(tick, intervalMs)
  }

  async function tick() {
    timer = null
    if (watched.size === 0) return
    running = true
    try {
      const ids = [...watched.keys()]
      const versions = await fetchVersions(ids)
      failing = false
      for (const id of ids) {
        const set = watched.get(id)
        if (!set) continue
        const version = versions.get(id) ?? null
        if (version === null) watched.delete(id)
        for (const watcher of [...set]) {
          if (version !== null && watcher.last === version) continue
          watcher.last = version ?? undefined
          try {
            watcher.listener(version)
          } catch (error) {
            log(`[live] listener failed: ${(error as Error)?.message ?? error}`)
          }
        }
      }
    } catch (error) {
      // Logged once per failure streak; polling carries on.
      if (!failing) {
        failing = true
        log(`[live] version check failed: ${(error as Error)?.name ?? "Error"}`)
      }
    } finally {
      running = false
      schedule()
    }
  }

  return {
    watch(projectId, listener, known) {
      const watcher: Watcher = { listener, last: known }
      let set = watched.get(projectId)
      if (!set) {
        set = new Set()
        watched.set(projectId, set)
      }
      set.add(watcher)
      schedule()
      return () => {
        const current = watched.get(projectId)
        if (!current?.delete(watcher)) return
        if (current.size === 0) watched.delete(projectId)
        if (watched.size === 0 && timer) {
          clearTimeout(timer)
          timer = null
        }
      }
    },
    size: count,
  }
}

const fetchProjectVersions: FetchVersions = async (ids) => {
  const rows = await getDb()
    .select({ id: projects.id, version: projects.version })
    .from(projects)
    .where(inArray(projects.id, ids))
  return new Map(rows.map((row) => [row.id, String(row.version)]))
}

// Kept on globalThis so dev hot reload reuses one hub instead of stacking them.
const globalHub = globalThis as typeof globalThis & { __mintaskLiveHub?: Hub }

function hub(): Hub {
  globalHub.__mintaskLiveHub ??= createHub({ fetchVersions: fetchProjectVersions })
  return globalHub.__mintaskLiveHub
}

/** Watches a project's version on this instance's shared checker. */
export function watchProject(
  projectId: string,
  onVersion: VersionListener,
  known?: string
): () => void {
  return hub().watch(projectId, onVersion, known)
}
