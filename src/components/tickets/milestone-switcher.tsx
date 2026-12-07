"use client"

import { ChevronDown, Milestone } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { KeyBadge } from "@/components/projects/key-badge"
import { MilestoneRadioGroup } from "@/components/tickets/ticket-filters"
import type { TicketsViewProps } from "@/components/tickets/tickets-view"
import { NO_MILESTONE } from "@/components/tickets/use-ticket-params"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

/**
 * The Board's milestone switcher (milestone focus design spec section 1): a
 * single-choice menu over `?milestone=`. Renders nothing when the project
 * has no milestones, since "No milestone" alone would equal the whole board.
 */
export function MilestoneSwitcher({
  milestoneOptions,
  milestone,
  onMilestoneChange,
  isPhone = false,
  className,
}: Pick<
  TicketsViewProps,
  "milestoneOptions" | "milestone" | "onMilestoneChange"
> & { isPhone?: boolean; className?: string }) {
  const [open, setOpen] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)

  // Open on the current choice, not the first item (spec: Keyboard). Radix
  // focuses the content or its first item as it mounts; one frame later the
  // checked item takes focus instead. Escape still returns to the trigger.
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      const checked = contentRef.current?.querySelector<HTMLElement>(
        '[role="menuitemradio"][aria-checked="true"]'
      )
      if (!checked) return
      checked.focus()
      checked.scrollIntoView({ block: "nearest" })
    })
    return () => cancelAnimationFrame(frame)
  }, [open])

  if (milestoneOptions.length === 0) return null

  // `milestone` is already null for a value naming no milestone here.
  const option =
    milestone === null || milestone === NO_MILESTONE
      ? null
      : milestoneOptions.find((item) => item.name === milestone)
  const labelText = option
    ? `${option.name} ${option.title}`
    : milestone === NO_MILESTONE
      ? "No milestone"
      : "All milestones"

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          data-milestone-switcher=""
          aria-label={`Milestone: ${labelText}`}
          className={cn(
            "min-w-0 justify-start bg-card text-3 font-medium",
            isPhone
              ? "h-11 w-full gap-2 rounded-[12px] px-3"
              : "h-8 max-w-[22rem] gap-1.5 rounded-[10px] px-2.5",
            className
          )}
        >
          <Milestone aria-hidden className="size-4 text-muted-foreground" />
          {option ? (
            <>
              <KeyBadge>{option.name}</KeyBadge>
              <span className="min-w-0 truncate text-foreground">
                {option.title}
              </span>
            </>
          ) : (
            <span className="min-w-0 truncate">{labelText}</span>
          )}
          <ChevronDown
            aria-hidden
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground",
              isPhone && "ml-auto"
            )}
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={6}
        className={
          isPhone
            ? "max-h-[min(60dvh,28rem)] w-[calc(100vw-2rem)]"
            : "max-h-[min(70dvh,32rem)] w-[22rem]"
        }
        ref={contentRef}
      >
        <MilestoneRadioGroup
          milestoneOptions={milestoneOptions}
          milestone={milestone}
          onMilestoneChange={onMilestoneChange}
          itemClassName={isPhone ? "min-h-11" : undefined}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
