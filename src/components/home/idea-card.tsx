"use client"

import { useState } from "react"
import { Trash2 } from "lucide-react"

import { IdeaLabelPicker } from "@/components/idea-label-picker"
import { Button } from "@/components/ui/button"
import type { IdeaLabel } from "@/lib/idea-labels"
import type { Idea } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { focusRing, hairline } from "./home-styles"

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

/** One idea: click to edit its text and label, delete on hover. */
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
    <li data-flip-key={idea.id} className={cn("group/idea relative rounded-xl border bg-card", hairline, className)}>
      {editing ? (
        <div className="p-3">
          <textarea
            autoFocus
            defaultValue={idea.text}
            aria-label="Edit idea"
            className="field-sizing-content max-h-60 min-h-16 w-full resize-none bg-transparent text-[13.5px] leading-[1.4] font-medium text-foreground outline-none"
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
          className={cn(focusRing, "flex w-full flex-col gap-2 rounded-xl p-3 pr-9 text-left")}
        >
          <span className="text-[13.5px] leading-[1.4] font-medium break-words whitespace-pre-wrap text-foreground">
            {idea.text}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
            {idea.label ? (
              <>
                <span aria-hidden="true" className={cn("size-[7px] rounded-full", IDEA_LABEL_DOT[idea.label])} />
                <span className="capitalize">{idea.label}</span>
                <span aria-hidden="true" className="text-muted-foreground/70">
                  ·
                </span>
              </>
            ) : null}
            {formatTime(idea.createdAt)}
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
          className="absolute top-2 right-2 rounded-sm text-muted-foreground opacity-0 group-hover/idea:opacity-100 group-focus-within/idea:opacity-100 hover:text-foreground pointer-coarse:opacity-100"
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
