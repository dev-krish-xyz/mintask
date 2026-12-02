import { Suspense } from "react"
import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"

import { TicketsApp } from "@/components/tickets/tickets-app"
import { TicketsFallback } from "@/components/tickets/tickets-fallback"

export const metadata: Metadata = {
  title: "Tickets · mintask",
}

export default async function TicketsPage() {
  const { userId } = await auth()
  if (!userId) redirect("/sign-in")

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* TicketsApp reads the URL with useSearchParams, so it needs Suspense. */}
      <Suspense fallback={<TicketsFallback />}>
        <TicketsApp />
      </Suspense>
    </div>
  )
}
