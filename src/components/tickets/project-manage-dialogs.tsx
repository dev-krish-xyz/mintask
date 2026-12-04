"use client"

import { useId, useRef, useState, type FormEvent } from "react"

import { deleteProjectAction, renameProjectAction } from "@/actions/tickets"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { ProjectDTO } from "@/lib/tickets/types"
import { LIMITS } from "@/lib/tickets/validation"

// Both dialogs share the New project dialog's frame, footer and buttons, so
// the two read as one family whichever one opens.
const CONTENT =
  "w-[min(100%-2rem,420px)] gap-4 rounded-2xl p-5 sm:max-w-[420px] sm:p-6"
/** Form dialogs (like New project) use the small uppercase label. */
const FORM_TITLE =
  "text-[13px] font-medium tracking-[0.04em] text-muted-foreground uppercase"
/** Confirmations ask a question in sentence case. */
const QUESTION_TITLE =
  "font-heading text-[15px] leading-snug font-medium break-words text-foreground"
const LABEL = "mb-1.5 block text-[12.5px] font-medium text-foreground"
const HELP = "mt-1.5 text-[12px] text-muted-foreground"
const ERROR = "text-[12px] text-destructive"
const FOOTER = "flex justify-end gap-2"
const BUTTON = "h-8 rounded-[10px]"

type ManageDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  project: ProjectDTO
  /**
   * Where focus goes once the dialog has closed. These dialogs open from a
   * menu item, not a trigger, so Radix has nothing to return focus to.
   */
  onCloseAutoFocus?: (event: Event) => void
}

type RenameProjectDialogProps = ManageDialogProps & {
  onRenamed: (project: ProjectDTO) => void
}

/**
 * Rename project, styled like New project. Only the name can change; the key
 * is shown read-only. The caller remounts it on every open.
 */
export function RenameProjectDialog({
  open,
  onOpenChange,
  project,
  onCloseAutoFocus,
  onRenamed,
}: RenameProjectDialogProps) {
  const id = useId()
  const nameId = `${id}-name`
  const keyId = `${id}-key`
  const keyHelpId = `${id}-key-help`
  const errorId = `${id}-error`
  const nameRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState(project.name)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmed = name.trim()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (trimmed === "") {
      setError("Name is required.")
      nameRef.current?.focus()
      return
    }
    if (trimmed === project.name) {
      onOpenChange(false)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const response = await renameProjectAction(project.key, { name: trimmed })
      if (response.ok) {
        onRenamed(response.data)
        return
      }
      setError(
        response.error.code === "not_found"
          ? "This project no longer exists. Reload the page."
          : "Couldn't rename the project. Try again."
      )
    } catch {
      setError("Couldn't rename the project. Try again.")
    }
    setSaving(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={CONTENT}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          nameRef.current?.select()
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogTitle className={FORM_TITLE}>Rename project</DialogTitle>
        <DialogDescription className="sr-only">
          Change the project name. The key stays the same.
        </DialogDescription>
        <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <div>
            <label htmlFor={nameId} className={LABEL}>
              Name
            </label>
            <Input
              ref={nameRef}
              id={nameId}
              value={name}
              maxLength={LIMITS.projectName}
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className="h-9"
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
            />
            {error ? (
              <p id={errorId} role="alert" className={`mt-1.5 ${ERROR}`}>
                {error}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor={keyId} className={LABEL}>
              Key
            </label>
            <Input
              id={keyId}
              value={project.key}
              readOnly
              aria-describedby={keyHelpId}
              className="h-9 w-28 bg-muted/50 font-mono tracking-[0.04em] text-muted-foreground uppercase dark:bg-input/20"
            />
            <p id={keyHelpId} className={HELP}>
              Keys can&apos;t change, so ticket IDs like {project.key}-12 keep
              working.
            </p>
          </div>

          <div className={FOOTER}>
            <Button
              type="button"
              variant="ghost"
              className={BUTTON}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" className={`${BUTTON} px-3.5`} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** "its 12 tickets", "its 1 ticket", or "all of its tickets" when unknown. */
function ticketPhrase(count: number | null) {
  if (count === null) return "all of its tickets"
  return `its ${count} ${count === 1 ? "ticket" : "tickets"}`
}

type DeleteProjectDialogProps = ManageDialogProps & {
  /** Tickets in the project, or null while they are not loaded. */
  ticketCount: number | null
  onDeleted: (key: string) => void
}

/**
 * Destructive confirm for deleting a project. Typing the key enables Delete.
 * The caller remounts it on every open, so the field starts empty.
 */
export function DeleteProjectDialog({
  open,
  onOpenChange,
  project,
  onCloseAutoFocus,
  ticketCount,
  onDeleted,
}: DeleteProjectDialogProps) {
  const id = useId()
  const confirmId = `${id}-confirm`
  const errorId = `${id}-error`
  const confirmRef = useRef<HTMLInputElement>(null)

  const [typed, setTyped] = useState("")
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const matches = typed.trim().toUpperCase() === project.key
  const label = `${project.name} (${project.key})`
  const question =
    ticketCount === 0
      ? `Delete ${label}?`
      : `Delete ${label} and ${ticketPhrase(ticketCount)}?`

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!matches || deleting) return
    setDeleting(true)
    setError(null)
    try {
      const response = await deleteProjectAction(project.key)
      if (response.ok || response.error.code === "not_found") {
        // Already gone counts as done: drop it from the list either way.
        onDeleted(project.key)
        return
      }
      setError("Couldn't delete the project. Try again.")
    } catch {
      setError("Couldn't delete the project. Try again.")
    }
    setDeleting(false)
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!deleting) onOpenChange(next)
      }}
    >
      <AlertDialogContent
        className={`${CONTENT} data-[size=default]:max-w-[420px] data-[size=default]:sm:max-w-[420px]`}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          confirmRef.current?.focus()
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <div className="flex flex-col gap-1.5">
            <AlertDialogTitle className={QUESTION_TITLE}>{question}</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px] text-muted-foreground">
              {ticketCount === 0
                ? "This can't be undone."
                : "Their notes are deleted too. This can't be undone."}
            </AlertDialogDescription>
          </div>
          <div>
            <label htmlFor={confirmId} className={LABEL}>
              Type <span className="font-mono tracking-[0.04em]">{project.key}</span>{" "}
              to confirm
            </label>
            <Input
              ref={confirmRef}
              id={confirmId}
              value={typed}
              maxLength={6}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className="h-9 w-28 font-mono tracking-[0.04em] uppercase"
              onChange={(event) => {
                setTyped(event.target.value)
                setError(null)
              }}
            />
            {error ? (
              <p id={errorId} role="alert" className={`mt-1.5 ${ERROR}`}>
                {error}
              </p>
            ) : null}
          </div>
          <div className={FOOTER}>
            <Button
              type="button"
              variant="ghost"
              className={BUTTON}
              disabled={deleting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              className={`${BUTTON} px-3.5`}
              disabled={!matches || deleting}
            >
              {deleting ? "Deleting…" : "Delete project"}
            </Button>
          </div>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}
