"use client"

import { useId, useLayoutEffect, useRef, useState } from "react"
import { ArrowUp, ListFilter, StickyNote } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useEnterIds, useFlipList, useSwapIn } from "@/hooks/use-motion"
import { useToday } from "@/hooks/use-today"
import { IDEA_LABELS, type IdeaLabel } from "@/lib/idea-labels"
import { ghostExit } from "@/lib/motion"
import type { Idea } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { IdeaCard, IDEA_LABEL_DOT } from "./idea-card"
import { ideaDay, ideaDayLabel, visibleIdeas, type IdeaFilter } from "./home-filters"

type IdeasPanelProps = {
  ideas: Idea[]
  onAdd: (text: string, label: IdeaLabel | null) => void
  onUpdate: (id: string, text: string) => void
  onUpdateLabel: (id: string, label: IdeaLabel | null) => void
  onDelete: (id: string) => void
  /** Opens the ⌘I quick note dialog. */
  onCapture: () => void
  /** The list scrolls inside the panel (the panel needs a bounded height). */
  scrollable?: boolean
  className?: string
}

/** Header icon and filter buttons: quiet until hovered, 44px hit area on touch. */
const headerButton = cn(
  "relative text-muted-foreground hover:text-foreground",
  "pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
)

/**
 * Ideas panel: one card holding the header (count, type filter, quick note),
 * the capture field, and the vault as rows under a pinned label naming the
 * day of the idea at the top of the view.
 */
export function IdeasPanel({
  ideas,
  onAdd,
  onUpdate,
  onUpdateLabel,
  onDelete,
  onCapture,
  scrollable = false,
  className,
}: IdeasPanelProps) {
  const [filter, setFilter] = useState<IdeaFilter>("all")
  const [draft, setDraft] = useState("")
  const headingId = useId()
  const today = useToday()
  const shown = visibleIdeas(ideas, filter)
  const firstDay = shown.length > 0 ? ideaDay(shown[0]) : ""
  const hasDraft = draft.trim() !== ""

  // The list (or its empty state, whichever is mounted) fades on a filter change.
  const listRef = useRef<HTMLDivElement | null>(null)
  const swapRef = useRef<HTMLElement | null>(null)
  useSwapIn(swapRef, filter, { variant: "fade" })
  // A pointer-captured idea drops in from the field above while the others
  // glide down; Enter (keyboard) is instant. The filter scopes both.
  const entering = useEnterIds(
    shown.map((idea) => idea.id),
    filter
  )
  useFlipList(listRef, { resetKey: filter })

  // One date label pinned to the top of the list, naming the day of the idea
  // at the top of the view. It follows whichever area scrolls (the panel's
  // own list on desktop, the page on phones).
  const dayLabelRef = useRef<HTMLDivElement | null>(null)
  const [topDay, setTopDay] = useState(firstDay)

  useLayoutEffect(() => {
    const list = listRef.current
    const label = dayLabelRef.current
    if (!list || !label) return
    let frame = 0
    const update = () => {
      frame = 0
      const edge = label.getBoundingClientRect().bottom
      let day = ""
      for (const row of list.querySelectorAll<HTMLElement>("li[data-day]")) {
        const rowDay = row.dataset.day
        if (!rowDay) continue
        day ||= rowDay
        if (row.getBoundingClientRect().bottom > edge + 1) {
          day = rowDay
          break
        }
      }
      setTopDay(day)
    }
    update()
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    document.addEventListener("scroll", onScroll, { capture: true, passive: true })
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true })
      cancelAnimationFrame(frame)
    }
  }, [shown.length, firstDay, filter])
  useSwapIn(dayLabelRef, topDay, { variant: "fade" })

  // The deleted row fades out as a ghost while the real one leaves at once,
  // so the rows below glide into the gap at the same time.
  function deleteIdea(id: string) {
    ghostExit(listRef.current, id)
    onDelete(id)
  }

  function save() {
    if (!hasDraft) return
    // A selected type labels the new idea so it stays in view.
    onAdd(draft, filter === "all" ? null : filter)
    setDraft("")
  }

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex min-h-0 flex-col overflow-clip rounded-[18px] border border-black/[0.07] bg-card shadow-[0_1px_2px_oklch(0_0_0/0.04),0_6px_20px_oklch(0_0_0/0.035)] dark:border-white/10 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)]",
        className
      )}
    >
      <div className="flex h-12 shrink-0 items-center gap-2 pr-2.5 pl-4">
        <h2 id={headingId} className="text-4 font-semibold text-foreground">
          Ideas
        </h2>
        {ideas.length > 0 ? (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground/[0.05] px-1.5 text-2 font-medium text-muted-foreground tabular-nums dark:bg-foreground/[0.08]">
            {filter === "all" ? ideas.length : `${shown.length}/${ideas.length}`}
          </span>
        ) : null}

        <div className="ml-auto flex items-center gap-0.5">
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size={filter === "all" ? "icon-sm" : "sm"}
                    aria-label={
                      filter === "all"
                        ? "Filter ideas by type"
                        : `Filter ideas by type, showing ${filter}`
                    }
                    className={cn(
                      headerButton,
                      filter !== "all" && "gap-1.5 bg-muted px-2 text-2 text-foreground capitalize"
                    )}
                  >
                    {filter === "all" ? (
                      <ListFilter aria-hidden="true" className="size-[15px]" />
                    ) : (
                      <>
                        <span
                          aria-hidden="true"
                          className={cn("size-[7px] rounded-full", IDEA_LABEL_DOT[filter])}
                        />
                        {filter}
                      </>
                    )}
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Filter by type</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="min-w-40">
              <DropdownMenuLabel className="text-2 text-muted-foreground">Idea type</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={filter}
                onValueChange={(value) => setFilter(value as IdeaFilter)}
              >
                <DropdownMenuRadioItem value="all">All ideas</DropdownMenuRadioItem>
                <DropdownMenuSeparator />
                {IDEA_LABELS.map((label) => (
                  <DropdownMenuRadioItem key={label} value={label} className="capitalize">
                    <span aria-hidden="true" className={cn("size-[7px] rounded-full", IDEA_LABEL_DOT[label])} />
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onCapture}
                aria-label="Open quick note"
                aria-keyshortcuts="Meta+I"
                className={cn(headerButton, "gap-1.5 px-1.5 pointer-coarse:size-7 pointer-coarse:px-0")}
              >
                <StickyNote aria-hidden="true" className="size-[15px]" />
                {/* The shortcut, like the N under New task; touch has no keyboard. */}
                <kbd className="rounded-[5px] border border-black/10 px-1 py-px font-mono text-1 leading-none text-muted-foreground pointer-coarse:hidden dark:border-white/15">
                  ⌘I
                </kbd>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Quick note</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="shrink-0 px-3 pb-3">
        <div className="relative">
          <label className="block">
            <span className="sr-only">Capture an idea</span>
            <textarea
              rows={1}
              value={draft}
              placeholder="What's on your mind?"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  save()
                }
              }}
              className="field-sizing-content block max-h-40 min-h-11 w-full resize-none rounded-[11px] border border-black/[0.08] bg-foreground/[0.02] py-[10px] pr-11 pl-3 text-5 text-foreground outline-none transition-[border-color,box-shadow,background-color] placeholder:text-placeholder hover:border-black/[0.12] focus-visible:border-ring focus-visible:bg-card focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-10 md:py-[9px] md:text-4 dark:border-white/10 dark:bg-foreground/[0.03] dark:hover:border-white/15"
            />
          </label>
          <Button
            type="button"
            size="icon-xs"
            aria-label="Save idea"
            tabIndex={hasDraft ? 0 : -1}
            aria-hidden={hasDraft ? undefined : true}
            onClick={save}
            className={cn(
              "absolute right-2 bottom-2 rounded-[7px] bg-foreground text-background transition-[opacity,scale] duration-150 hover:bg-foreground/85 md:bottom-[7px]",
              "pointer-coarse:after:absolute pointer-coarse:after:-inset-2",
              hasDraft ? "opacity-100" : "pointer-events-none scale-90 opacity-0"
            )}
          >
            <ArrowUp aria-hidden="true" className="size-3.5" strokeWidth={2.4} />
          </Button>
        </div>
      </div>

      {shown.length === 0 ? (
        <p
          ref={(node) => {
            swapRef.current = node
          }}
          className="border-t border-black/[0.06] px-4 py-4 text-3 leading-relaxed text-muted-foreground dark:border-white/10"
        >
          {ideas.length === 0
            ? "Your idea vault is empty. Type above or press ⌘I to save a thought."
            : `No ${filter} ideas yet.`}
        </p>
      ) : (
        <div
          ref={(node) => {
            listRef.current = node
            swapRef.current = node
          }}
          className={cn(
            "border-t border-black/[0.06] px-1.5 pb-1.5 dark:border-white/10",
            scrollable && "no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain"
          )}
        >
          <div
            ref={dayLabelRef}
            aria-hidden="true"
            className="sticky top-0 z-[1] bg-card px-2.5 pt-3 pb-1 text-2 font-medium text-muted-foreground"
          >
            {ideaDayLabel(topDay || firstDay, today)}
          </div>
          <ul aria-label="Ideas" className="flex flex-col">
            {shown.map((idea) => (
              <IdeaCard
                key={idea.id}
                idea={idea}
                savedLabel={ideaDayLabel(ideaDay(idea), today)}
                className={entering.has(idea.id) ? "mt-enter-down" : undefined}
                onUpdate={onUpdate}
                onUpdateLabel={onUpdateLabel}
                onDelete={deleteIdea}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
