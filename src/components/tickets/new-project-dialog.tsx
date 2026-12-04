"use client"

import { useId, useState, type FormEvent } from "react"

import { createProjectAction } from "@/actions/tickets"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { PROJECT_KEY_PATTERN } from "@/lib/tickets/ids"
import type { ProjectDTO } from "@/lib/tickets/types"
import { LIMITS } from "@/lib/tickets/validation"

const KEY_HELP = "2 to 6 letters. Ticket IDs start with it, like CB-12."
const KEY_INVALID = "Use 2 to 6 letters, A to Z."

function lettersOnly(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 6)
}

/** "Command Bar" gives CB; a single word gives its first three letters. */
export function keyFromName(name: string) {
  const words = name.trim().split(/\s+/).map(lettersOnly).filter(Boolean)
  if (words.length === 0) return ""
  if (words.length === 1) return words[0].slice(0, 3)
  return words.map((word) => word[0]).join("").slice(0, 6)
}

type NewProjectDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (project: ProjectDTO) => void
}

/**
 * New project (spec section 9). The caller remounts it with a fresh `key` on
 * every open, so the fields start empty.
 */
export function NewProjectDialog({
  open,
  onOpenChange,
  onCreated,
}: NewProjectDialogProps) {
  const id = useId()
  const nameId = `${id}-name`
  const keyId = `${id}-key`
  const keyHelpId = `${id}-key-help`

  const [name, setName] = useState("")
  const [keyValue, setKeyValue] = useState("")
  const [keyEdited, setKeyEdited] = useState(false)
  const [showKeyError, setShowKeyError] = useState(false)
  const [conflictKey, setConflictKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const key = keyEdited ? keyValue : keyFromName(name)
  const keyValid = PROJECT_KEY_PATTERN.test(key)
  const valid = keyValid && name.trim() !== ""

  const keyError =
    conflictKey === key
      ? `${key} is already used by another project.`
      : showKeyError && !keyValid
        ? KEY_INVALID
        : null

  async function submit(event: FormEvent) {
    event.preventDefault()
    setShowKeyError(true)
    if (!valid || saving) return
    setSaving(true)
    setError(null)
    try {
      const response = await createProjectAction({ key, name: name.trim() })
      if (response.ok) {
        onCreated(response.data)
        return
      }
      if (response.error.code === "conflict") setConflictKey(key)
      else setError("Couldn't create the project. Try again.")
    } catch {
      setError("Couldn't create the project. Try again.")
    }
    setSaving(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[min(100%-2rem,420px)] gap-4 rounded-2xl p-5 sm:max-w-[420px] sm:p-6"
      >
        <DialogTitle className="text-[13px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
          New project
        </DialogTitle>
        <DialogDescription className="sr-only">
          Name the project and choose the short key its ticket IDs start with.
        </DialogDescription>
        <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <div>
            <label
              htmlFor={nameId}
              className="mb-1.5 block text-[12.5px] font-medium text-foreground"
            >
              Name
            </label>
            <Input
              id={nameId}
              autoFocus
              value={name}
              maxLength={LIMITS.projectName}
              placeholder="Command Bar"
              autoComplete="off"
              className="h-9"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div>
            <label
              htmlFor={keyId}
              className="mb-1.5 block text-[12.5px] font-medium text-foreground"
            >
              Key
            </label>
            <Input
              id={keyId}
              value={key}
              maxLength={6}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={keyError ? true : undefined}
              aria-describedby={keyHelpId}
              className="h-9 w-28 font-mono tracking-[0.04em] uppercase"
              onChange={(event) => {
                setKeyEdited(true)
                setKeyValue(lettersOnly(event.target.value))
              }}
              onBlur={() => setShowKeyError(true)}
            />
            <p
              id={keyHelpId}
              className={
                keyError
                  ? "mt-1.5 text-[12px] text-destructive"
                  : "mt-1.5 text-[12px] text-muted-foreground"
              }
            >
              {keyError ?? KEY_HELP}
            </p>
          </div>

          {error ? (
            <p role="alert" className="text-[12px] text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              className="h-8 rounded-[10px]"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-8 rounded-[10px] px-3.5"
              disabled={!valid || saving || conflictKey === key}
            >
              {saving ? "Creating…" : "Create project"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
