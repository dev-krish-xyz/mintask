"use client"

import {
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react"
import { CalendarDays, ChevronDown, X } from "lucide-react"

import { createTicketAction } from "@/actions/tickets"
import { TicketDueDatePicker } from "@/components/tickets/ticket-due-date-picker"
import {
  BOARD_STATUSES,
  KIND_META,
  KindIcon,
  PRIORITY_META,
  PriorityDot,
  STATUS_META,
  StatusDot,
} from "@/components/tickets/ticket-meta"
import {
  PRIORITY_OPTIONS,
  priorityFromValue,
} from "@/components/tickets/ticket-priority-options"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useToday } from "@/hooks/use-today"
import { dueState, formatDue } from "@/lib/tickets/due"
import { NO_PRIORITY, type PriorityFilter } from "@/lib/tickets/filters"
import {
  TICKET_KINDS,
  type TicketKind,
  type TicketStatus,
} from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"
import { LIMITS } from "@/lib/tickets/validation"
import { cn } from "@/lib/utils"

const NO_PARENT = "__none__"

/** Stretches a 28px chip control's tap area to 44px tall. */
const chipHitClass =
  "relative before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2"

const chipClass = `${chipHitClass} inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-foreground/[0.06] px-2.5 text-2 font-medium text-foreground opacity-80 outline-none transition-opacity duration-150 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:opacity-100`

/** The due chip holds two buttons (open picker, remove), so the shell is a div. */
const chipShellClass =
  "inline-flex h-7 max-w-full items-center rounded-full bg-foreground/[0.06] text-2 font-medium text-foreground opacity-80 transition-opacity duration-150 hover:opacity-100 focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100"

type NewTicketDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectKey: string
  /** Lane whose "+" opened the dialog, else To do. */
  initialStatus: TicketStatus
  /** Active milestone filter, if any. */
  initialMilestone: string | null
  /** Milestone tickets in the project, offered as parents. */
  milestoneTickets: TicketDTO[]
  /** Kind to start with; "New milestone" presets `milestone`. */
  initialKind?: TicketKind
  /** Key of the parent milestone to start with (a milestone's "+"). */
  initialParent?: string | null
  isPhone: boolean
  /** `open` is true for ⌘Return: create and open the detail sheet. */
  onCreated: (ticket: TicketDTO, open: boolean) => void
}

/**
 * New ticket (spec section 10). Mirrors the ⌘I notes pad. The caller remounts
 * it with a fresh `key` on every open, so state starts from the props.
 */
export function NewTicketDialog({
  open,
  onOpenChange,
  projectKey,
  initialStatus,
  initialMilestone,
  milestoneTickets,
  initialKind = "task",
  initialParent = null,
  isPhone,
  onCreated,
}: NewTicketDialogProps) {
  const titleRef = useRef<HTMLTextAreaElement>(null)
  // Set once a ticket is created, so closing does not pull focus back to
  // the trigger and away from the highlighted card or the opened sheet.
  const createdRef = useRef(false)
  const [title, setTitle] = useState("")
  const [status, setStatus] = useState<TicketStatus>(initialStatus)
  const [kind, setKind] = useState<TicketKind>(initialKind)
  const [priority, setPriority] = useState<PriorityFilter>(NO_PRIORITY)
  const [dueDate, setDueDate] = useState<string | null>(null)
  const dueTriggerRef = useRef<HTMLButtonElement>(null)
  const [milestone, setMilestone] = useState(initialMilestone ?? "")
  const [parent, setParent] = useState<string>(initialParent ?? NO_PARENT)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Synchronous in-flight guard: `saving` only updates on the next render, so
  // a fast second ⌘Return (or Enter then click) would still see it false.
  const inFlightRef = useRef(false)

  const canCreate = title.trim() !== "" && !saving

  const parentTicket = milestoneTickets.find((ticket) => ticket.key === parent)
  // A milestone parent names the milestone, so the field shows its label and
  // the server derives it; the dialog never sends a conflicting pair.
  const parentLabel =
    kind !== "milestone" && parentTicket
      ? (parentTicket.ref ?? parentTicket.milestone ?? "")
      : null

  async function create(openAfter: boolean) {
    if (!canCreate || inFlightRef.current) return
    inFlightRef.current = true
    setSaving(true)
    setError(null)
    try {
      const response = await createTicketAction({
        project: projectKey,
        title: title.trim(),
        kind,
        status,
        priority: priorityFromValue(priority),
        due_date: dueDate,
        milestone: parentLabel === null ? milestone.trim() || null : null,
        // Leave `parent` out on "No parent", so a typed milestone label links
        // that milestone; an explicit null would contradict the label (422).
        parent: kind !== "milestone" && parent !== NO_PARENT ? parent : undefined,
      })
      if (!response.ok) {
        setError(
          response.error.code === "validation_failed"
            ? response.error.message
            : "Couldn't create the ticket. Try again."
        )
        setSaving(false)
        return
      }
      createdRef.current = true
      onCreated(response.data, openAfter)
    } catch {
      setError("Couldn't create the ticket. Try again.")
      setSaving(false)
    } finally {
      // `saving` stays true after a success, so this cannot reopen the gate.
      inFlightRef.current = false
    }
  }

  function onTitleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    void create(false)
  }

  /*
   * ⌘/Ctrl+Return creates and opens from anywhere in the dialog, including a
   * focused chip, an open chip menu or the due date picker (portaled, but
   * still inside this React tree). Capture phase, so it wins over the chips'
   * own Return handling; plain Return and Space on a chip stay standard and
   * open it, as a menu button should.
   */
  function onDialogKeyDownCapture(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    void create(true)
  }

  function growTitle() {
    const element = titleRef.current
    if (!element) return
    element.style.height = "auto"
    element.style.height = `${element.scrollHeight}px`
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[min(100%-2rem,540px)] gap-3 rounded-2xl p-5 sm:max-w-[540px] sm:p-6"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          titleRef.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          if (createdRef.current) event.preventDefault()
        }}
        onKeyDownCapture={onDialogKeyDownCapture}
      >
        <DialogTitle className="text-3 font-medium tracking-caps text-muted-foreground uppercase">
          New ticket · {projectKey}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Write a title and press Return to create the ticket.
        </DialogDescription>
        <textarea
          ref={titleRef}
          rows={1}
          value={title}
          maxLength={LIMITS.title}
          aria-label="Title"
          placeholder="Ticket title"
          className="min-h-[56px] w-full resize-none bg-transparent text-5 leading-relaxed text-foreground outline-none placeholder:text-placeholder"
          onChange={(event) => {
            setTitle(event.target.value)
            growTitle()
          }}
          onKeyDown={onTitleKeyDown}
        />

        <div className="flex flex-wrap gap-1.5">
          <ChipMenu
            label="Status"
            value={status}
            onChange={setStatus}
            current={
              <>
                <StatusDot status={status} />
                {STATUS_META[status].label}
              </>
            }
            options={BOARD_STATUSES.map((item) => ({
              value: item,
              label: STATUS_META[item].label,
              icon: <StatusDot status={item} />,
            }))}
          />
          <ChipMenu
            label="Kind"
            value={kind}
            onChange={setKind}
            current={
              <>
                <KindIcon kind={kind} />
                {KIND_META[kind].label}
              </>
            }
            options={TICKET_KINDS.map((item) => ({
              value: item,
              label: KIND_META[item].label,
              icon: <KindIcon kind={item} />,
            }))}
          />
          <ChipMenu
            label="Priority"
            ariaValue={
              priority === NO_PRIORITY ? "None" : PRIORITY_META[priority].label
            }
            value={priority}
            onChange={setPriority}
            current={
              <>
                <PriorityDot priority={priority} />
                {priority === NO_PRIORITY ? (
                  <span className="text-muted-foreground">Priority</span>
                ) : (
                  PRIORITY_META[priority].label
                )}
              </>
            }
            options={PRIORITY_OPTIONS}
          />
          <DueDateChip
            value={dueDate}
            status={status}
            triggerRef={dueTriggerRef}
            onChange={setDueDate}
          />
        </div>
        {/* Two deliberate rows instead of a ragged wrap: the ticket's own
            properties, then where it sits (milestone, parent). The negative
            margin trims the dialog's 12px gap to the chips' own 6px. */}
        <div className="-mt-1.5 flex flex-wrap gap-1.5">
          <label
            className={cn(
              chipClass,
              parentLabel === null ? "cursor-text" : "cursor-default"
            )}
          >
            <span className="sr-only">
              {parentLabel === null ? "Milestone" : "Milestone, set by the parent"}
            </span>
            <input
              value={parentLabel ?? milestone}
              readOnly={parentLabel !== null}
              maxLength={LIMITS.milestone}
              placeholder="Milestone"
              className="relative h-full w-20 bg-transparent text-5 font-medium outline-none placeholder:text-placeholder read-only:cursor-default md:w-16 md:text-2"
              onChange={(event) => setMilestone(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                  return
                }
                event.preventDefault()
                void create(false)
              }}
            />
          </label>
          {kind !== "milestone" ? (
            <ChipMenu
              label="Parent"
              value={parent}
              onChange={setParent}
              current={
                <span className="truncate">
                  {parentTicket ? parentTicket.key : "Parent"}
                </span>
              }
              options={[
                { value: NO_PARENT, label: "No parent" },
                ...milestoneTickets.map((ticket) => ({
                  value: ticket.key,
                  label: `${ticket.key} ${ticket.title}`,
                })),
              ]}
            />
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="text-2 text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex items-center gap-2 border-t pt-3">
          {isPhone ? null : (
            <p className="text-2 text-muted-foreground">
              Return to create · ⌘Return to create and open
            </p>
          )}
          <Button
            type="button"
            variant="ghost"
            className="ml-auto h-11 rounded-[10px] md:h-10"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="h-11 rounded-[10px] px-3.5 md:h-10"
            disabled={!canCreate}
            onClick={() => void create(false)}
          >
            {saving ? "Creating…" : "Create ticket"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Due date chip: opens the picker; when set, ends with a remove button. */
function DueDateChip({
  value,
  status,
  triggerRef,
  onChange,
}: {
  value: string | null
  status: TicketStatus
  triggerRef: RefObject<HTMLButtonElement | null>
  onChange: (value: string | null) => void
}) {
  // "" until hydrated: the chip then shows the plain date without emphasis.
  const today = useToday()
  const state = dueState(value, status, today)
  const text = value ? formatDue(value, today) : null

  return (
    <div className={chipShellClass}>
      <TicketDueDatePicker value={value} onChange={onChange}>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Due date: ${text ?? "None"}`}
          className={cn(
            chipHitClass,
            "inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full pl-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            value ? "pr-1" : "pr-2.5",
            state === "overdue"
              ? "text-red-600 dark:text-red-400"
              : state === "today"
                ? "text-amber-700 dark:text-amber-400"
                : null
          )}
        >
          <CalendarDays
            aria-hidden="true"
            className={cn(
              "size-3.5 shrink-0",
              state === "overdue" || state === "today"
                ? null
                : "text-muted-foreground"
            )}
          />
          {text ? (
            <span className="truncate tabular-nums">{text}</span>
          ) : (
            <span className="text-muted-foreground">Due date</span>
          )}
        </button>
      </TicketDueDatePicker>
      {value ? (
        <button
          type="button"
          aria-label="Remove due date"
          onClick={() => {
            onChange(null)
            triggerRef.current?.focus()
          }}
          // 44px tap area, biased right so it eats less of the date text.
          className="relative mr-1 inline-flex size-5 shrink-0 before:absolute before:top-1/2 before:-right-4 before:-left-2 before:h-11 before:-translate-y-1/2 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-out hover:bg-foreground/[0.08] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <X aria-hidden="true" className="size-3" />
        </button>
      ) : null}
    </div>
  )
}

function ChipMenu<T extends string>({
  label,
  ariaValue,
  value,
  current,
  options,
  onChange,
}: {
  label: string
  /** Value read out in the chip's name; defaults to the option label. */
  ariaValue?: string
  value: T
  current: ReactNode
  options: { value: T; label: string; icon?: ReactNode }[]
  onChange: (value: T) => void
}) {
  const selected = options.find((option) => option.value === value)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${ariaValue ?? selected?.label ?? "None"}`}
          className={chipClass}
        >
          {current}
          <ChevronDown
            aria-hidden="true"
            className="size-3 shrink-0 text-muted-foreground"
          />
        </button>
      </DropdownMenuTrigger>
      {/* Floats over the dialog footer, so it needs clear elevation. */}
      <DropdownMenuContent
        align="start"
        sideOffset={6}
        collisionPadding={16}
        className="w-auto max-w-72 min-w-44 shadow-lg"
      >
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => onChange(next as T)}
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
