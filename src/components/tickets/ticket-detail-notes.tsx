"use client"

import { useLayoutEffect, useRef, useState, type RefObject } from "react"
import { ArrowUp, Bot } from "lucide-react"

import { ModelBadge } from "@/components/tickets/model-badge"
import { Button } from "@/components/ui/button"
import { useToday } from "@/hooks/use-today"
import type { TicketNoteDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

const DAY_MS = 24 * 60 * 60 * 1000

/** "Just now", "5m ago", "2h ago", "Yesterday", "Nov 3", "Nov 3, 2025". */
export function formatRelativeTime(iso: string, now = new Date()) {
  const date = new Date(iso)
  const diff = now.getTime() - date.getTime()
  if (diff < 60_000) return "Just now"
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)}m ago`
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  if (date >= startOfToday) return `${Math.floor(diff / (60 * 60_000))}h ago`
  if (date.getTime() >= startOfToday.getTime() - DAY_MS) return "Yesterday"
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  })
}

function formatFullDate(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

/**
 * Grows a textarea with its content. `maxRows` caps the height; past it the
 * textarea scrolls. It re-measures when the window resizes, since the text can
 * rewrap and the padding changes at the `md` breakpoint.
 */
export function useAutoGrow(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  enabled = true
) {
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !enabled) return
    const fit = () => {
      element.style.height = "auto"
      element.style.height = `${element.scrollHeight}px`
    }
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [ref, value, enabled])
}

/** Notes timeline, oldest first (spec section 11). */
export function TicketNotes({ notes }: { notes: TicketNoteDTO[] }) {
  // "" until hydrated: times render only once the client clock is known, and
  // re-render when the day rolls over.
  const today = useToday()
  if (notes.length === 0) {
    return (
      <p className="mt-2 text-3 text-muted-foreground">No notes yet.</p>
    )
  }

  return (
    <div className="relative mt-3">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-[5px] w-px bg-border/70"
      />
      <ol>
      {notes.map((note) => (
        <li key={note.id} className="relative pb-4 pl-5 last:pb-0">
          <div className="flex items-center gap-1.5 text-2 text-muted-foreground">
            {note.author === "me" ? (
              <span className="shrink-0 font-medium text-foreground">You</span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-1 text-muted-foreground">
                <Bot aria-hidden="true" className="size-3" />
                <span className="sr-only">Agent</span>
                {note.author}
              </span>
            )}
            {note.model ? (
              <ModelBadge
                model={note.model}
                logoClassName="size-3"
                textClassName="text-1"
              />
            ) : null}
            <span aria-hidden="true" className="shrink-0">·</span>
            <time
              className="shrink-0 whitespace-nowrap"
              dateTime={note.created_at}
              title={today ? formatFullDate(note.created_at) : undefined}
            >
              {today ? formatRelativeTime(note.created_at) : null}
            </time>
          </div>
          <p className="mt-1 text-4 leading-relaxed break-words whitespace-pre-wrap text-foreground">
            {note.text}
          </p>
        </li>
      ))}
      </ol>
    </div>
  )
}

/** The note input under the scroll body. Enter sends, Shift+Enter adds a line. */
export function NoteComposer({
  isPhone,
  onSend,
}: {
  isPhone: boolean
  /** Resolves false when the note failed; the text then comes back. */
  onSend: (text: string) => Promise<boolean>
}) {
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  useAutoGrow(inputRef, text)

  const canSend = text.trim() !== "" && !sending

  async function send() {
    if (!canSend) return
    const value = text
    setText("")
    setSending(true)
    setError(false)
    const ok = await onSend(value.trim())
    setSending(false)
    if (!ok) {
      setError(true)
      setText((current) => (current === "" ? value : current))
    }
    inputRef.current?.focus()
  }

  return (
    <div
      className={cn(
        "shrink-0 border-t py-3",
        isPhone ? "px-4" : "px-6"
      )}
    >
      <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          data-dirty={text.trim() !== "" ? "true" : undefined}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && text.trim() !== "") {
              event.currentTarget.blur()
              return
            }
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              void send()
            }
          }}
          placeholder="Add a note…"
          aria-label="Add a note"
          aria-describedby={error ? "ticket-note-error" : undefined}
          className="max-h-[calc(5lh+1rem+2px)] min-h-11 flex-1 resize-none rounded-[10px] border border-input bg-transparent px-3 py-2 text-5 leading-normal outline-none placeholder:text-placeholder md:min-h-9 md:text-4 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        />
        <Button
          type="button"
          size="icon"
          className="size-11 rounded-full md:size-8"
          aria-label="Add note"
          disabled={!canSend}
          onClick={() => void send()}
        >
          <ArrowUp />
        </Button>
      </div>
      {error ? (
        <p
          id="ticket-note-error"
          role="alert"
          className="mt-1.5 text-2 text-destructive"
        >
          Couldn&apos;t add the note. Try again.
        </p>
      ) : null}
    </div>
  )
}
