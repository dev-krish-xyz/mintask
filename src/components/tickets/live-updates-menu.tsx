"use client"

import { RadioTower } from "lucide-react"

import { menuLabelClass } from "@/components/tickets/ticket-filters"
import type { LiveUpdatesSetting } from "@/components/tickets/tickets-view"
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { isLiveChoice, type LiveMode } from "@/lib/live/mode"

const MODE_LABELS: Record<LiveMode, string> = {
  stream: "Live stream",
  poll: "Timed refresh",
}

/**
 * "Live updates" in the More menu; goes inside `DropdownMenuContent`.
 * Desktop: a submenu with the choice next to its arrow. Phone (`inline`):
 * a labelled radio list in the menu itself.
 */
export function LiveUpdatesMenu({
  setting,
  inline = false,
  itemClassName,
}: {
  setting: LiveUpdatesSetting
  inline?: boolean
  itemClassName?: string
}) {
  const { choice, serverMode, onChoiceChange } = setting

  const radios = (
    <DropdownMenuRadioGroup
      value={choice}
      onValueChange={(value) => {
        if (isLiveChoice(value)) onChoiceChange(value)
      }}
    >
      <DropdownMenuRadioItem value="auto" className={itemClassName}>
        Auto ({MODE_LABELS[serverMode]})
      </DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="stream" className={itemClassName}>
        {MODE_LABELS.stream}
      </DropdownMenuRadioItem>
      <DropdownMenuRadioItem value="poll" className={itemClassName}>
        {MODE_LABELS.poll}
      </DropdownMenuRadioItem>
    </DropdownMenuRadioGroup>
  )

  if (inline) {
    return (
      <>
        <DropdownMenuLabel className={menuLabelClass}>Live updates</DropdownMenuLabel>
        {radios}
      </>
    )
  }

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className={itemClassName}>
        <RadioTower />
        Live updates
        <span className="min-w-0 flex-1 truncate pl-3 text-right text-muted-foreground">
          {choice === "auto" ? "Auto" : MODE_LABELS[choice]}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="min-w-44">{radios}</DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
