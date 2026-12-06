import type { Metadata } from "next"

import { ProjectsApp } from "@/components/projects/projects-app"
import { requirePageUserId } from "@/lib/auth/session"
import { serverLiveMode } from "@/lib/live/mode"

export const metadata: Metadata = {
  title: "Projects · mintask",
}

export default async function ProjectsPage() {
  await requirePageUserId("/projects")

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <ProjectsApp serverLiveMode={serverLiveMode()} />
    </div>
  )
}
