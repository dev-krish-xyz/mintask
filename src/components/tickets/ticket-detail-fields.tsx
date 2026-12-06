"use client"

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
} from "lucide-react"

import { ModelBadge } from "@/components/tickets/model-badge"
import { useAutoGrow } from "@/components/tickets/ticket-detail-notes"
import { TicketDueDatePicker } from "@/components/tickets/ticket-due-date-picker"
import { TicketMarkdown } from "@/components/tickets/ticket-markdown"
import { STATUS_META, StatusDot } from "@/components/tickets/ticket-meta"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { useToday } from "@/hooks/use-today"
import { dueState } from "@/lib/tickets/due"
import { dueHint, formatDueFull } from "@/lib/tickets/due-picker"
import type { TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

/*
 * Editable fields of the ticket detail sheet (spec section 11). Text fields
 * keep a local draft that follows the saved value, so a failed save keeps
 * what was typed. A dirty field marks itself with `data-dirty`, which the
 * sheet reads to turn the first Esc into "revert" instead of "close".
 */

export const sectionLabelClass =
  "text-1 font-semibold tracking-caps text-muted-foreground uppercase"

/** A draft that resets whenever the saved value changes. */
function useDraft(value: string) {
  const [draft, setDraft] = useState(value)
  const [base, setBase] = useState(value)
  if (value !== base) {
    setBase(value)
    setDraft(value)
  }
  return [draft, setDraft] as const
}

/** True for http(s) URLs, the only PR links the sheet opens. */
export function isHttpUrl(value: string | null): value is string {
  if (!value) return false
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

/** Title: Enter commits, an empty title reverts, Esc reverts. */
export function TitleField({
  value,
  onCommit,
}: {
  value: string
  onCommit: (title: string) => void
}) {
  const [draft, setDraft] = useDraft(value)
  const ref = useRef<HTMLTextAreaElement>(null)
  const skipBlur = useRef(false)
  useAutoGrow(ref, draft)

  function commit() {
    if (skipBlur.current) {
      skipBlur.current = false
      return
    }
    const next = draft.trim()
    if (!next || next === value) {
      setDraft(value)
      return
    }
    onCommit(next)
  }

  return (
    <textarea
      ref={ref}
      rows={1}
      value={draft}
      aria-label="Title"
      data-dirty={draft !== value ? "true" : undefined}
      onChange={(event) => setDraft(event.target.value.replace(/\s*\n\s*/g, " "))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault()
          event.currentTarget.blur()
        } else if (event.key === "Escape" && draft !== value) {
          skipBlur.current = true
          setDraft(value)
          event.currentTarget.blur()
        }
      }}
      className="mt-2 -mx-1.5 w-[calc(100%+0.75rem)] resize-none overflow-hidden rounded-md bg-transparent px-1.5 py-[9px] md:py-0 text-6 font-semibold text-foreground outline-none hover:bg-muted/60 focus-visible:bg-transparent focus-visible:ring-3 focus-visible:ring-ring/50"
    />
  )
}

/** Milestone, Brief and PR: commit on blur or Enter, Esc reverts. */
export function TextProperty({
  id,
  value,
  placeholder,
  className,
  trailing,
  onCommit,
}: {
  id: string
  value: string | null
  placeholder: string
  className?: string
  trailing?: ReactNode
  onCommit: (value: string | null) => void
}) {
  const saved = value ?? ""
  const [draft, setDraft] = useDraft(saved)
  const skipBlur = useRef(false)

  function commit() {
    if (skipBlur.current) {
      skipBlur.current = false
      return
    }
    const next = draft.trim()
    if (next === saved) {
      if (draft !== saved) setDraft(saved)
      return
    }
    onCommit(next || null)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.currentTarget.blur()
    } else if (event.key === "Escape" && draft !== saved) {
      skipBlur.current = true
      setDraft(saved)
      event.currentTarget.blur()
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <Input
        id={id}
        value={draft}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        data-dirty={draft !== saved ? "true" : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
        className={cn(
          "-ml-2 h-11 rounded-md border-transparent bg-transparent px-2 text-5 text-foreground shadow-none placeholder:font-sans hover:bg-muted/60 focus-visible:border-ring md:h-7 md:text-3 dark:bg-transparent",
          className
        )}
      />
      {trailing}
    </div>
  )
}

export function CopyBriefButton({ path }: { path: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className="text-muted-foreground hover:text-foreground"
      aria-label="Copy brief path"
      onClick={() => {
        void navigator.clipboard
          ?.writeText(path)
          .then(() => setCopied(true))
          .catch(() => {})
      }}
    >
      {copied ? <Check /> : <Copy />}
    </Button>
  )
}

export function OpenPrButton({ url }: { url: string }) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className="text-muted-foreground hover:text-foreground"
      asChild
    >
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label="Open pull request in a new tab"
      >
        <ArrowUpRight />
      </a>
    </Button>
  )
}

export type MenuOption<T extends string> = {
  value: T
  label: string
  icon?: ReactNode
}

/** Status, Kind and Parent: a ghost button opening a radio menu. */
export function PropertyMenu<T extends string>({
  labelId,
  value,
  options,
  onChange,
}: {
  labelId: string
  value: T
  options: MenuOption<T>[]
  onChange: (value: T) => void
}) {
  const current = options.find((option) => option.value === value)
  const buttonId = `${labelId}-button`

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          id={buttonId}
          type="button"
          variant="ghost"
          size="sm"
          aria-labelledby={`${labelId} ${buttonId}`}
          className="-ml-2 h-11 max-w-full justify-start gap-1.5 justify-self-start rounded-md px-2 text-5 font-normal text-foreground md:h-7 md:text-3"
        >
          {current?.icon}
          <span className="truncate">{current?.label ?? "None"}</span>
          <ChevronDown
            aria-hidden="true"
            className="size-3 text-muted-foreground"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-44 max-w-72">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            if (next !== value) onChange(next as T)
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.icon}
              <span className="truncate">{option.label}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Due date row: a ghost button like `PropertyMenu`'s showing the full date
 * and a relative hint, opening the picker. Picking saves at once.
 */
export function DueDateProperty({
  labelId,
  value,
  status,
  onChange,
}: {
  labelId: string
  value: string | null
  status: TicketStatus
  onChange: (value: string | null) => void
}) {
  const buttonId = `${labelId}-button`
  // "" until hydrated: no relative hint or emphasis until the clock is known.
  const today = useToday()
  const state = dueState(value, status, today)

  return (
    <TicketDueDatePicker value={value} onChange={onChange}>
      <Button
        id={buttonId}
        type="button"
        variant="ghost"
        size="sm"
        aria-labelledby={`${labelId} ${buttonId}`}
        className="-ml-2 h-11 max-w-full justify-start gap-1.5 justify-self-start rounded-md px-2 text-5 font-normal text-foreground md:h-7 md:text-3"
      >
        <CalendarDays aria-hidden="true" className="text-muted-foreground" />
        {value ? (
          <span className="truncate tabular-nums">
            {formatDueFull(value)}
            <span
              className={cn(
                "ml-1.5",
                state === "overdue"
                  ? "font-medium text-red-600 dark:text-red-400"
                  : state === "today"
                    ? "font-medium text-amber-700 dark:text-amber-400"
                    : "text-muted-foreground"
              )}
            >
              {today ? dueHint(value, today) : null}
            </span>
          </span>
        ) : (
          <span className="text-muted-foreground">None</span>
        )}
      </Button>
    </TicketDueDatePicker>
  )
}

/**
 * Model row: the AI model of the ticket's latest change that named one.
 * Read-only plain text, sized and aligned like the editable rows' values.
 * Renders nothing when no model is known.
 */
export function ModelProperty({
  labelId,
  labelClassName,
  model,
}: {
  labelId: string
  labelClassName: string
  model: string | null
}) {
  if (!model) return null
  return (
    <>
      <span id={labelId} className={labelClassName}>
        Model
      </span>
      <span className="flex h-11 min-w-0 items-center md:h-7">
        <ModelBadge
          model={model}
          srLabel={false}
          className="gap-1.5"
          logoClassName="size-4 md:size-3.5"
          textClassName="text-5 text-foreground md:text-3"
        />
      </span>
    </>
  )
}

/**
 * The body: Markdown at rest; click (not on a link) or Enter swaps in the
 * raw text. Blur or Cmd/Ctrl+Enter saves and swaps back.
 */
export function DescriptionField({
  value,
  onCommit,
}: {
  value: string | null
  onCommit: (body: string | null) => void
}) {
  const saved = value ?? ""
  const [draft, setDraft] = useDraft(saved)
  const [editing, setEditing] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const skipBlur = useRef(false)
  useAutoGrow(ref, draft, editing)

  useEffect(() => {
    if (!editing) return
    const element = ref.current
    if (!element) return
    element.focus()
    element.setSelectionRange(element.value.length, element.value.length)
  }, [editing])

  function finish() {
    setEditing(false)
    if (skipBlur.current) {
      skipBlur.current = false
      return
    }
    const next = draft.replace(/\s+$/, "")
    if (next === saved) return
    onCommit(next.trim() ? next : null)
  }

  if (editing) {
    return (
      <textarea
        ref={ref}
        value={draft}
        aria-label="Description"
        placeholder="Add a description…"
        data-dirty={draft !== saved ? "true" : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={finish}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            event.currentTarget.blur()
          } else if (event.key === "Escape" && draft !== saved) {
            skipBlur.current = true
            setDraft(saved)
            event.currentTarget.blur()
          }
        }}
        className="mt-2 -mx-1.5 min-h-[72px] w-[calc(100%+0.75rem)] resize-none overflow-hidden rounded-md bg-transparent px-1.5 text-5 leading-relaxed text-foreground outline-none placeholder:text-placeholder hover:bg-muted/60 md:text-4 focus-visible:bg-transparent focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    )
  }

  if (!draft.trim()) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="mt-2 -mx-1.5 flex min-h-[72px] w-[calc(100%+0.75rem)] items-start rounded-md px-1.5 text-left text-5 leading-relaxed text-placeholder outline-none hover:bg-muted/60 md:text-4 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        Add a description…
      </button>
    )
  }

  return (
    <div
      tabIndex={0}
      aria-label="Description, press Enter to edit"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a")) return
        if (window.getSelection()?.toString()) return
        setEditing(true)
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.target !== event.currentTarget) return
        event.preventDefault()
        setEditing(true)
      }}
      className="mt-2 -mx-1.5 min-h-[72px] cursor-text rounded-md px-1.5 py-0.5 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <TicketMarkdown>{draft}</TicketMarkdown>
    </div>
  )
}

/** Milestone children with progress; a row opens that child in the sheet. */
export function ChildrenSection({
  items,
  onOpen,
}: {
  items: TicketDTO[]
  onOpen: (ticket: TicketDTO) => void
}) {
  const done = items.filter((item) => item.status === "done").length
  const total = items.length

  return (
    <section aria-labelledby="ticket-children-label">
      <div className="flex items-center gap-2">
        <h3 id="ticket-children-label" className={sectionLabelClass}>
          Children
        </h3>
        {total > 0 ? (
          <>
            <span className="text-2 text-muted-foreground tabular-nums">
              {done}/{total}
            </span>
            <span
              role="progressbar"
              aria-label={`${done} of ${total} children done`}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={done}
              className="relative h-1 w-20 overflow-hidden rounded-full bg-foreground/[0.08] dark:bg-foreground/12"
            >
              <span
                className="block h-full rounded-full bg-foreground/70"
                style={{ width: `${Math.min(100, (done / total) * 100)}%` }}
              />
            </span>
          </>
        ) : null}
      </div>
      {total === 0 ? (
        <p className="mt-2 text-3 text-muted-foreground">No children yet.</p>
      ) : (
        <LinkedTicketList items={items} onOpen={onOpen} />
      )}
    </section>
  )
}

/** Status, key and title per row; a row opens that ticket in the sheet. */
function LinkedTicketList({
  items,
  onOpen,
}: {
  items: TicketDTO[]
  onOpen: (ticket: TicketDTO) => void
}) {
  return (
    <ul className="mt-2 -mx-1.5">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="flex min-h-11 w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left outline-none md:min-h-0 hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <StatusDot status={item.status} />
            <span className="sr-only">{STATUS_META[item.status].label}</span>
            <span className="shrink-0 font-mono text-2 text-muted-foreground tabular-nums">
              {item.key}
            </span>
            <span className="truncate text-3 text-foreground">{item.title}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Read-only "Blocked by" or "Blocks" list with its count; renders nothing
 * when empty, so the caller can drop its separator too.
 */
export function BlockerSection({
  id,
  label,
  items,
  onOpen,
}: {
  id: string
  label: string
  items: TicketDTO[]
  onOpen: (ticket: TicketDTO) => void
}) {
  if (items.length === 0) return null
  return (
    <section aria-labelledby={id}>
      <div className="flex items-center gap-2">
        <h3 id={id} className={sectionLabelClass}>
          {label}
        </h3>
        <span className="text-2 text-muted-foreground tabular-nums">
          {items.length}
        </span>
      </div>
      <LinkedTicketList items={items} onOpen={onOpen} />
    </section>
  )
}
