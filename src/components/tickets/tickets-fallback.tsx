import {
  BoardSkeleton,
  TitleSkeleton,
} from "@/components/tickets/ticket-states"

/** Suspense fallback while the URL state resolves: the desktop loading state. */
export function TicketsFallback() {
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden px-6 pt-5 pb-4">
      <div className="mb-5 flex shrink-0 items-start gap-2">
        <div className="mt-1 size-8 shrink-0" aria-hidden="true" />
        <div className="py-1">
          <TitleSkeleton />
        </div>
      </div>
      <BoardSkeleton />
    </div>
  )
}
