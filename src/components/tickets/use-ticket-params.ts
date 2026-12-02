"use client"

import { useCallback, useMemo } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import {
  isTicketStatus,
  TICKET_KINDS,
  type TicketKind,
  type TicketStatus,
} from "@/lib/tickets/status"

/** `milestone=none` filters to tickets without a milestone. */
export const NO_MILESTONE = "none"

export type TicketParams = {
  project: string | null
  milestone: string | null
  kinds: TicketKind[]
  q: string
  ticket: string | null
  /** Phone only: the selected status tab. */
  status: TicketStatus
}

export type TicketParamsPatch = Partial<
  Record<"project" | "milestone" | "kind" | "q" | "ticket" | "status", string | null>
>

/**
 * Board state in the URL (spec section 2). Must render inside Suspense
 * because it reads `useSearchParams`. Writes use `router.replace` unless
 * `push` is asked for, which only opening a ticket does.
 */
export function useTicketParams() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const params = useMemo<TicketParams>(() => {
    const kinds = (searchParams.get("kind") ?? "")
      .split(",")
      .map((part) => part.trim())
      .filter((part): part is TicketKind =>
        (TICKET_KINDS as readonly string[]).includes(part)
      )
    const status = searchParams.get("status")
    return {
      project: searchParams.get("project")?.trim().toUpperCase() || null,
      milestone: searchParams.get("milestone")?.trim() || null,
      kinds: TICKET_KINDS.filter((kind) => kinds.includes(kind)),
      q: searchParams.get("q") ?? "",
      ticket: searchParams.get("ticket")?.trim() || null,
      status: isTicketStatus(status) ? status : "in_progress",
    }
  }, [searchParams])

  const setParams = useCallback(
    (patch: TicketParamsPatch, options: { push?: boolean } = {}) => {
      // Read the live URL so debounced writes never undo a newer change.
      const next = new URLSearchParams(window.location.search)
      for (const [name, value] of Object.entries(patch)) {
        if (value === null || value === undefined || value === "") {
          next.delete(name)
        } else {
          next.set(name, value)
        }
      }
      const query = next.toString()
      const href = query ? `${pathname}?${query}` : pathname
      if (options.push) router.push(href, { scroll: false })
      else router.replace(href, { scroll: false })
    },
    [pathname, router]
  )

  return { params, setParams }
}
