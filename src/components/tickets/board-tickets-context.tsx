"use client"

import { createContext, useContext, useMemo, type ReactNode } from "react"

import type { TicketDTO } from "@/lib/tickets/types"

/*
 * Every ticket of the project on the board (unfiltered), by display key, so
 * any card or row can work out its blocked state from its blockers' live
 * statuses without each view passing the board down.
 */
const BoardTicketIndex = createContext<ReadonlyMap<string, TicketDTO>>(new Map())

export function BoardTicketsProvider({
  tickets,
  children,
}: {
  tickets: readonly TicketDTO[]
  children: ReactNode
}) {
  const index = useMemo(
    () => new Map(tickets.map((ticket) => [ticket.key, ticket])),
    [tickets]
  )
  return <BoardTicketIndex value={index}>{children}</BoardTicketIndex>
}

export function useBoardTicketIndex() {
  return useContext(BoardTicketIndex)
}
