import Link from "next/link"

import {
  BoardSkeleton,
  TitleSkeleton,
} from "@/components/tickets/ticket-states"
import { PROJECTS_PATH } from "@/lib/tickets/project-routes"

/**
 * Suspense fallback while the URL state resolves: the desktop loading state,
 * with the breadcrumb already in place (projects UI spec section 3).
 */
export function TicketsFallback() {
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden px-6 pt-5 pb-4">
      <nav
        aria-label="Breadcrumb"
        className="mb-5 flex h-9 shrink-0 items-center gap-2"
      >
        <Link
          href={PROJECTS_PATH}
          className="-ml-1.5 rounded-lg px-1.5 text-6 font-semibold text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Projects
        </Link>
        <span aria-hidden="true" className="text-6 text-muted-foreground/50">
          /
        </span>
        <TitleSkeleton />
      </nav>
      <BoardSkeleton />
    </div>
  )
}
