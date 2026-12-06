"use client"

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"
import { Plus } from "lucide-react"

import { StatusDot, STATUS_META } from "@/components/tickets/ticket-meta"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { blockerCandidates, loopMessage } from "@/lib/tickets/blocker-candidates"
import type { TicketDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

/*
 * The "Add blocker" button and its searchable list (design spec 5.2). The
 * input keeps focus and points at the active option, so the list is driven
 * from the keyboard; choosing a ticket that would loop is refused here.
 */

export function BlockerPicker({
  ticket,
  boardTickets,
  blockers,
  onAdd,
  onRefuse,
}: {
  ticket: TicketDTO
  boardTickets: readonly TicketDTO[]
  /** Display keys of the blockers shown now, including unsaved ones. */
  blockers: readonly string[]
  onAdd: (blocker: TicketDTO) => void
  onRefuse: (message: string) => void
}) {
  const ids = useId()
  const listId = `${ids}-list`
  const optionId = (index: number) => `${ids}-option-${index}`
  const inputRef = useRef<HTMLInputElement>(null)

  const [open, setOpen] = useState(false)
  // Closing the list hands focus back to "Add blocker", and a focused trigger
  // opens its tooltip. That tooltip would then be the top layer and take the
  // next Escape, so the sheet would not close. Keep it shut until the button
  // loses focus or the pointer comes back to it.
  const [tipOpen, setTipOpen] = useState(false)
  const [tipHeld, setTipHeld] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)

  const candidates = open
    ? blockerCandidates(ticket, boardTickets, blockers, query)
    : []
  // Tells "nothing matches the query" apart from "nothing to add at all".
  const anyCandidates =
    candidates.length > 0 ||
    (open && blockerCandidates(ticket, boardTickets, blockers, "").length > 0)
  const activeIndex = Math.min(active, candidates.length - 1)

  useEffect(() => {
    if (activeIndex < 0) return
    document
      .getElementById(`${ids}-option-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" })
  }, [ids, activeIndex])

  function choose(index: number) {
    const candidate = candidates[index]
    if (!candidate) return
    if (candidate.loop) onRefuse(loopMessage(candidate.loop))
    else onAdd(candidate.ticket)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const count = candidates.length
    if (count === 0) return
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActive((activeIndex + 1) % count)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActive((activeIndex - 1 + count) % count)
    } else if (event.key === "Home") {
      event.preventDefault()
      setActive(0)
    } else if (event.key === "End") {
      event.preventDefault()
      setActive(count - 1)
    } else if (event.key === "Enter") {
      event.preventDefault()
      choose(activeIndex)
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setTipHeld(!next)
        setTipOpen(false)
        if (next) {
          setQuery("")
          setActive(0)
        }
      }}
    >
      {/* Gate the tooltip when it asks to open, not only when it renders: a
          request accepted while held would otherwise stay true and pop the
          tooltip open later, where it takes the sheet's Escape. */}
      <Tooltip
        open={tipOpen}
        onOpenChange={(next) => setTipOpen(next && !open && !tipHeld)}
      >
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Add blocker"
              onBlur={() => setTipHeld(false)}
              onPointerEnter={() => setTipHeld(false)}
              className="ml-auto text-muted-foreground hover:text-foreground"
            >
              <Plus className="size-4" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Add blocker</TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        sideOffset={6}
        className="w-[min(22rem,calc(100vw-2rem))] p-0"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          inputRef.current?.focus()
        }}
      >
        <Input
          ref={inputRef}
          role="combobox"
          aria-label="Search tickets to add as blocker"
          aria-controls={listId}
          aria-expanded="true"
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          placeholder="Search by key or title"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          className="h-10 rounded-none border-0 border-b border-border px-3 text-5 shadow-none focus-visible:border-border focus-visible:ring-0 md:h-10 md:text-3 dark:bg-transparent"
        />
        <ul
          id={listId}
          role="listbox"
          aria-label="Tickets"
          className={cn(
            "max-h-72 overflow-y-auto overscroll-contain",
            candidates.length > 0 && "p-1"
          )}
        >
          {candidates.map((candidate, index) => {
            const item = candidate.ticket
            const loops = candidate.loop !== null
            return (
              <li
                key={item.id}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                aria-disabled={loops ? "true" : undefined}
                // Keep focus in the input while the pointer picks.
                onPointerDown={(event) => event.preventDefault()}
                onPointerMove={() => {
                  if (index !== activeIndex) setActive(index)
                }}
                onClick={() => choose(index)}
                className={cn(
                  "flex min-h-11 cursor-default items-center gap-2 rounded-md px-2 text-3 select-none md:h-9 md:min-h-0",
                  index === activeIndex && "bg-accent",
                  loops && "opacity-50"
                )}
              >
                <StatusDot status={item.status} />
                <span className="sr-only">{STATUS_META[item.status].label}</span>
                <span className="w-[64px] shrink-0 font-mono text-2 text-muted-foreground tabular-nums">
                  {item.key}
                </span>
                <span className="min-w-0 flex-1 truncate text-foreground">
                  {item.title}
                </span>
                {loops ? (
                  <span className="shrink-0 text-2 text-muted-foreground">
                    Would loop
                  </span>
                ) : null}
              </li>
            )
          })}
        </ul>
        {candidates.length === 0 ? (
          <p className="px-3 py-6 text-center text-3 text-muted-foreground">
            {anyCandidates
              ? `No tickets match "${query.trim()}"`
              : "No other tickets in this project."}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
