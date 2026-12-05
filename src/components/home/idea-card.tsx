"use client"

import { useState } from "react"
import { Trash2 } from "lucide-react"

import { IdeaLabelPicker } from "@/components/idea-label-picker"
import { Button } from "@/components/ui/button"
import type { IdeaLabel } from "@/lib/idea-labels"
import type { Idea } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { focusRing } from "./home-styles"

export const IDEA_LABEL_DOT: Record<IdeaLabel, string> = {
  article: "bg-amber-500",
  project: "bg-sky-500",
  saas: "bg-violet-500",
  content: "bg-emerald-500",
  tools: "bg-zinc-400",
}

type IdeaCardProps = {
  idea: Idea
  /** Extra classes for the root `<li>`, such as an enter animation. */
  className?: string
  onUpdate: (id: string, text: string) => void
  onUpdateLabel: (id: string, label: IdeaLabel | null) => void
  onDelete: (id: string) => void
}

/**
 * One idea as a row in the panel's card: the text (up to four lines), then
 * its type and time. Click to edit the text and type; delete shows on hover.
 */
export function IdeaCard({ idea, className, onUpdate, onUpdateLabel, onDelete }: IdeaCardProps) {
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState<IdeaLabel | null>(idea.label ?? null)

  function startEditing() {
    setLabel(idea.label ?? null)
    setEditing(true)
  }

  function commit(value: string) {
    onUpdate(idea.id, value)
    if (value.trim() && label !== (idea.label ?? null)) onUpdateLabel(idea.id, label)
    setEditing(false)
  }

  return (
    <li data-flip-key={idea.id} className={cn("group/idea relative rounded-[10px]", className)}>
      {editing ? (
        <div className="my-0.5 rounded-[10px] bg-foreground/[0.035] px-2.5 py-2 ring-1 ring-foreground/10 dark:bg-foreground/[0.05]">
          <textarea
            autoFocus
            defaultValue={idea.text}
            aria-label="Edit idea"
            className="field-sizing-content block max-h-60 min-h-12 w-full resize-none bg-transparent text-5 leading-[1.4] text-foreground outline-none md:text-4"
            onFocus={(event) => event.currentTarget.select()}
            onBlur={(event) => commit(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                event.currentTarget.blur()
              }
              if (event.key === "Escape") {
                event.preventDefault()
                setEditing(false)
              }
            }}
          />
          <IdeaLabelPicker value={label} onChange={setLabel} className="mt-2" />
        </div>
      ) : (
        <button
          type="button"
          onClick={startEditing}
          className={cn(
            focusRing,
            "flex w-full flex-col gap-1 rounded-[10px] py-2 pr-9 pl-2.5 text-left transition-colors duration-150 hover:bg-foreground/[0.035] dark:hover:bg-foreground/[0.05]"
          )}
        >
          <span className="line-clamp-4 text-4 leading-[1.4] font-[450] break-words whitespace-pre-wrap text-foreground">
            {idea.text}
          </span>
          <span className="inline-flex items-center gap-1.5 text-2 text-muted-foreground">
            {idea.label ? (
              <>
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", IDEA_LABEL_DOT[idea.label])} />
                <span className="capitalize">{idea.label}</span>
                <span aria-hidden="true" className="text-muted-foreground/60">
                  ·
                </span>
              </>
            ) : null}
            <span className="tabular-nums">{formatTime(idea.createdAt)}</span>
          </span>
        </button>
      )}

      {editing ? null : (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Delete idea"
          onClick={() => onDelete(idea.id)}
          className="absolute top-1.5 right-1.5 text-muted-foreground opacity-0 group-hover/idea:opacity-100 group-focus-within/idea:opacity-100 hover:bg-foreground/[0.06] hover:text-foreground pointer-coarse:opacity-100"
        >
          <Trash2 />
        </Button>
      )}
    </li>
  )
}

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
}
