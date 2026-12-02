import {
  BoardSkeleton,
  TitleSkeleton,
} from "@/components/tickets/ticket-states"

/** Suspense fallback while the URL state resolves: the desktop loading state. */
export function TicketsFallback() {
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden px-4 pt-4 pb-4 sm:px-6">
      <div className="mb-4 flex shrink-0 items-start gap-2">
        <div className="size-8 shrink-0" aria-hidden="true" />
        <div className="py-1">
          <TitleSkeleton />
        </div>
      </div>
      <BoardSkeleton />
    </div>
  )
}
