"use client"

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { ChevronDown } from "lucide-react"

import { createTicketAction } from "@/actions/tickets"
import {
  BOARD_STATUSES,
  KIND_META,
  KindIcon,
  STATUS_META,
  StatusDot,
} from "@/components/tickets/ticket-meta"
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
import {
  TICKET_KINDS,
  type TicketKind,
  type TicketStatus,
} from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"
import { LIMITS } from "@/lib/tickets/validation"
import { cn } from "@/lib/utils"

const NO_PARENT = "__none__"

const chipClass =
  "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-foreground/[0.06] px-2.5 text-[12px] font-medium text-foreground opacity-80 outline-none transition-opacity duration-150 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:opacity-100"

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
  isPhone,
  onCreated,
}: NewTicketDialogProps) {
  const titleRef = useRef<HTMLTextAreaElement>(null)
  // Set once a ticket is created, so closing does not pull focus back to
  // the trigger and away from the highlighted card or the opened sheet.
  const createdRef = useRef(false)
  const [title, setTitle] = useState("")
  const [status, setStatus] = useState<TicketStatus>(initialStatus)
  const [kind, setKind] = useState<TicketKind>("task")
  const [milestone, setMilestone] = useState(initialMilestone ?? "")
  const [parent, setParent] = useState<string>(NO_PARENT)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canCreate = title.trim() !== "" && !saving

  async function create(openAfter: boolean) {
    if (!canCreate) return
    setSaving(true)
    setError(null)
    try {
      const response = await createTicketAction({
        project: projectKey,
        title: title.trim(),
        kind,
        status,
        milestone: milestone.trim() || null,
        parent: kind !== "milestone" && parent !== NO_PARENT ? parent : null,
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
    }
  }

  function onTitleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    void create(event.metaKey || event.ctrlKey)
  }

  function growTitle() {
    const element = titleRef.current
    if (!element) return
    element.style.height = "auto"
    element.style.height = `${element.scrollHeight}px`
  }

  const parentTicket = milestoneTickets.find((ticket) => ticket.key === parent)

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
      >
        <DialogTitle className="text-[13px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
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
          className="min-h-[56px] w-full resize-none bg-transparent text-[17px] leading-relaxed tracking-[-0.02em] text-foreground outline-none placeholder:text-muted-foreground/50"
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
          <label className={cn(chipClass, "cursor-text")}>
            <span className="sr-only">Milestone</span>
            <input
              value={milestone}
              maxLength={LIMITS.milestone}
              placeholder="Milestone"
              className="w-16 bg-transparent font-medium outline-none placeholder:text-muted-foreground"
              onChange={(event) => setMilestone(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                  return
                }
                event.preventDefault()
                void create(event.metaKey || event.ctrlKey)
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
          <p role="alert" className="text-[12px] text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex items-center gap-2 border-t pt-3">
          {isPhone ? null : (
            <p className="text-[11px] text-muted-foreground">
              Return to create · ⌘Return to create and open
            </p>
          )}
          <Button
            type="button"
            variant="ghost"
            className="ml-auto h-8 rounded-full"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="h-8 rounded-full px-3.5"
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

function ChipMenu<T extends string>({
  label,
  value,
  current,
  options,
  onChange,
}: {
  label: string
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
          aria-label={`${label}: ${selected?.label ?? "None"}`}
          className={chipClass}
        >
          {current}
          <ChevronDown
            aria-hidden="true"
            className="size-3 shrink-0 text-muted-foreground"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto max-w-72 min-w-44">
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
