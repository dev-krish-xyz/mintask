"use client"

import { useId, useRef, useState } from "react"
import { ListFilter } from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

import { useEnterIds, useFlipList, useSwapIn } from "@/hooks/use-motion"
import { IDEA_LABELS, type IdeaLabel } from "@/lib/idea-labels"
import { ghostExit } from "@/lib/motion"
import type { Idea } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { IdeaCard, IDEA_LABEL_DOT } from "./idea-card"
import { visibleIdeas, type IdeaFilter } from "./home-filters"
import { focusRing } from "./home-styles"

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

/** Ideas panel: quick capture with a type filter, and idea cards. */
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
  const shown = visibleIdeas(ideas, filter)

  // The list (or its empty state, whichever is mounted) fades on a filter change.
  const listRef = useRef<HTMLUListElement | null>(null)
  const swapRef = useRef<HTMLElement | null>(null)
  useSwapIn(swapRef, filter, { variant: "fade" })
  // A pointer-captured idea drops in from the field above while the others
  // glide down; Enter (keyboard) is instant. The filter scopes both.
  const entering = useEnterIds(
    shown.map((idea) => idea.id),
    filter
  )
  useFlipList(listRef, { resetKey: filter })

  // The deleted card fades out as a ghost while the real one leaves at once,
  // so the cards below glide into the gap at the same time.
  function deleteIdea(id: string) {
    ghostExit(listRef.current, id)
    onDelete(id)
  }

  function save() {
    if (!draft.trim()) return
    // A selected type labels the new idea so it stays in view.
    onAdd(draft, filter === "all" ? null : filter)
    setDraft("")
  }

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex min-h-0 flex-col gap-3 rounded-[18px] border border-black/[0.05] bg-foreground/[0.02] p-4 dark:border-white/10 dark:bg-foreground/[0.035]",
        className
      )}
    >
      <div className="flex items-center justify-between px-0.5">
        <h2 id={headingId} className="text-[14px] font-bold tracking-[-0.01em] text-foreground">
          Ideas
        </h2>
        <button
          type="button"
          onClick={onCapture}
          aria-label="Open quick note"
          title="Quick note (⌘I)"
          className={cn(
            focusRing,
            "relative rounded-md border border-black/10 bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground dark:border-white/15",
            // 44px hit area on touch; the key cap stays small.
            "pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3"
          )}
        >
          <kbd className="font-mono">⌘I</kbd>
        </button>
      </div>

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
            className="field-sizing-content block max-h-40 min-h-10 w-full resize-none rounded-[11px] border border-black/[0.08] bg-card py-[9px] pr-11 pl-3 text-[13.5px] leading-[1.45] text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:border-white/10"
          />
        </label>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={filter === "all" ? "Filter ideas by type" : `Filter ideas by type, showing ${filter}`}
              title="Filter by type"
              className={cn(
                focusRing,
                "absolute top-1 right-1 grid size-8 place-items-center rounded-[7px] transition-colors duration-150 data-[state=open]:bg-muted",
                filter === "all"
                  ? "text-muted-foreground hover:bg-muted hover:text-foreground"
                  : "bg-muted text-foreground",
                // 44px hit area on touch; the button stays small.
                "pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
              )}
            >
              <ListFilter className="size-4" aria-hidden="true" />
              {filter === "all" ? null : (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-1 right-1 size-[7px] rounded-full ring-2 ring-card",
                    IDEA_LABEL_DOT[filter]
                  )}
                />
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-40">
            <DropdownMenuLabel className="text-[12px] text-muted-foreground">Idea type</DropdownMenuLabel>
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
      </div>

      {shown.length === 0 ? (
        <p
          ref={(node) => {
            swapRef.current = node
          }}
          className="px-0.5 py-1 text-[13px] leading-relaxed text-muted-foreground"
        >
          {ideas.length === 0
            ? "Your idea vault is empty. Type above or press ⌘I to save a thought."
            : `No ${filter} ideas yet.`}
        </p>
      ) : (
        <ul
          ref={(node) => {
            listRef.current = node
            swapRef.current = node
          }}
          aria-label="Ideas"
          className={cn(
            "-m-1 flex flex-col gap-2 p-1",
            scrollable && "no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain"
          )}
        >
          {shown.map((idea) => (
            <IdeaCard
              key={idea.id}
              idea={idea}
              className={entering.has(idea.id) ? "mt-enter-down" : undefined}
              onUpdate={onUpdate}
              onUpdateLabel={onUpdateLabel}
              onDelete={deleteIdea}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
