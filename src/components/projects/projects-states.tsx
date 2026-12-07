import { Loader2, RotateCw } from "lucide-react"

import { hairline } from "@/components/home/home-styles"
import { projectCardClass } from "@/components/projects/project-card"
import { StateBlock } from "@/components/tickets/ticket-states"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const projectsGridClass =
  "grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] items-start gap-4"

const bar =
  "rounded-md bg-foreground/[0.06] animate-pulse motion-reduce:animate-none"

/** Six placeholder cards in the real grid (design spec 1.4). */
export function ProjectsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading projects"
      className={projectsGridClass}
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className={cn(projectCardClass, "h-[228px]")}
        >
          <div className="flex h-7 items-center gap-2">
            <div className={cn(bar, "h-6 w-12")} />
            <div className={cn(bar, "h-4 w-32")} />
          </div>
          <div className={cn(bar, "mt-6 h-1.5 w-full")} />
          <div className={cn(bar, "mt-4 h-3 w-40")} />
          <div className={cn("mt-4 border-t", hairline)} />
          <div className={cn(bar, "mt-4 h-3 w-48")} />
        </div>
      ))}
    </div>
  )
}

/** Load error with retry; the block stays while the retry runs. */
export function ProjectsLoadError({
  retrying,
  onRetry,
}: {
  retrying: boolean
  onRetry: () => void
}) {
  return (
    <StateBlock
      alert
      title="Couldn't load projects"
      body="Check your connection and try again."
    >
      <Button
        type="button"
        variant="outline"
        className="mt-6 h-8 rounded-[10px] px-3.5"
        disabled={retrying}
        onClick={onRetry}
      >
        {retrying ? <Loader2 className="animate-spin" /> : <RotateCw />}
        Try again
      </Button>
    </StateBlock>
  )
}
