import { Suspense } from "react"
import type { Metadata } from "next"
import { TicketsApp } from "@/components/tickets/tickets-app"
import { TicketsFallback } from "@/components/tickets/tickets-fallback"
import { requirePageUserId } from "@/lib/auth/session"
import { serverLiveMode } from "@/lib/live/mode"
import { normalizeProjectKey, projectPath } from "@/lib/tickets/project-routes"

// The project name loads on the client, which then sets the real title.
export const metadata: Metadata = {
  title: "Projects · mintask",
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ key: string }>
}) {
  const projectKey = normalizeProjectKey((await params).key)
  await requirePageUserId(projectPath(projectKey))

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* TicketsApp reads the URL with useSearchParams, so it needs Suspense. */}
      <Suspense fallback={<TicketsFallback />}>
        <TicketsApp
          projectKey={projectKey}
          serverLiveMode={serverLiveMode()}
        />
      </Suspense>
    </div>
  )
}
