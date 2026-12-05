import { Suspense } from "react"
import type { Metadata } from "next"
import { TicketsApp } from "@/components/tickets/tickets-app"
import { TicketsFallback } from "@/components/tickets/tickets-fallback"
import { requirePageUserId } from "@/lib/auth/session"
import { serverLiveMode } from "@/lib/live/mode"

export const metadata: Metadata = {
  title: "Tickets · mintask",
}

export default async function TicketsPage() {
  await requirePageUserId("/tickets")

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* TicketsApp reads the URL with useSearchParams, so it needs Suspense. */}
      <Suspense fallback={<TicketsFallback />}>
        <TicketsApp serverLiveMode={serverLiveMode()} />
      </Suspense>
    </div>
  )
}
