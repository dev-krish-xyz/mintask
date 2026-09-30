"use client"

import { useState } from "react"
import { Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { IdeaLabelPicker } from "@/components/idea-label-picker"
import { IDEA_LABEL_CLASS, type IdeaLabel } from "@/lib/idea-labels"
import type { Idea } from "@/lib/tasks"
import { surfaceClass } from "@/lib/surface"
import { cn } from "@/lib/utils"

type IdeasListProps = {
  ideas: Idea[]
  onUpdate: (id: string, text: string) => void
  onUpdateLabel: (id: string, label: IdeaLabel | null) => void
  onDelete: (id: string) => void
  onCapture: () => void
  className?: string
  scrollable?: boolean
}

export function IdeasList({
  ideas,
  onUpdate,
  onUpdateLabel,
  onDelete,
  onCapture,
  className,
  scrollable = false,
}: IdeasListProps) {
  return (
    <section
      className={cn(surfaceClass, "flex min-h-0 flex-col", className)}
    >
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2.5">
        <h2 className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
          Ideas
        </h2>
        <button
          type="button"
          onClick={onCapture}
          className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
        >
          ⌘I
        </button>
      </div>

      {ideas.length === 0 ? (
        <button
          type="button"
          onClick={onCapture}
          className="flex flex-1 items-center px-5 pb-5 text-left"
        >
          <p className="max-w-[16rem] text-[13.5px] leading-relaxed text-muted-foreground">
            Your idea vault is empty. Press ⌘I and hit Return to save a
            thought.
          </p>
        </button>
      ) : (
        <ul
          className={cn(
            "no-scrollbar min-h-0 flex-1 divide-y divide-border/70",
            scrollable
              ? "overflow-y-auto overscroll-contain"
              : "overflow-hidden overscroll-none @min-[860px]/main:overflow-y-auto @min-[860px]/main:overscroll-contain"
          )}
        >
          {ideas.map((idea) => (
            <IdeaItem
              key={idea.id}
              idea={idea}
              onUpdate={onUpdate}
              onUpdateLabel={onUpdateLabel}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function IdeaItem({
  idea,
  onUpdate,
  onUpdateLabel,
  onDelete,
}: {
  idea: Idea
  onUpdate: (id: string, text: string) => void
  onUpdateLabel: (id: string, label: IdeaLabel | null) => void
  onDelete: (id: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState<IdeaLabel | null>(idea.label ?? null)

  function startEditing() {
    setLabel(idea.label ?? null)
    setEditing(true)
  }

  function commit(value: string) {
    onUpdate(idea.id, value)
    if (value.trim() && label !== (idea.label ?? null)) {
      onUpdateLabel(idea.id, label)
    }
    setEditing(false)
  }

  return (
    <li className="group/idea flex items-start gap-2 px-5 py-3">
      {editing ? (
        <div className="min-w-0 flex-1">
          <textarea
            autoFocus
            defaultValue={idea.text}
            rows={3}
            className="min-h-[64px] w-full resize-none bg-transparent text-[14px] leading-relaxed tracking-[-0.015em] text-foreground outline-none"
            onFocus={(event) => event.currentTarget.select()}
            onBlur={(event) => commit(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault()
                event.currentTarget.blur()
              }
              if (event.key === "Escape") {
                event.preventDefault()
                setEditing(false)
              }
            }}
          />
          <IdeaLabelPicker
            value={label}
            onChange={setLabel}
            className="mt-2"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={startEditing}
          className="min-w-0 flex-1 text-left"
        >
          <p className="whitespace-pre-wrap text-[14px] leading-relaxed tracking-[-0.015em] text-foreground">
            {idea.text}
          </p>
          <div className="mt-1 flex items-center gap-2">
            {idea.label ? (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10.5px] font-medium capitalize",
                  IDEA_LABEL_CLASS[idea.label]
                )}
              >
                {idea.label}
              </span>
            ) : null}
            <p className="text-[11px] text-muted-foreground">
              {formatTime(idea.createdAt)}
            </p>
          </div>
        </button>
      )}

      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Delete idea"
        onClick={() => onDelete(idea.id)}
        className="mt-0.5 rounded-full text-muted-foreground opacity-100 hover:text-foreground md:opacity-0 md:group-hover/idea:opacity-100 md:group-focus-within/idea:opacity-100"
      >
        <Trash2 />
      </Button>
    </li>
  )
}

function formatTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  })
}
