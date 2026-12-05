"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Check, Copy, RotateCw, TriangleAlert } from "lucide-react"

import {
  createApiKeyAction,
  listApiKeysAction,
  revokeApiKeyAction,
} from "@/actions/tickets"
import { formatRelativeTime } from "@/components/tickets/ticket-detail-notes"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useToday } from "@/hooks/use-today"
import type { ApiKeyDTO } from "@/lib/tickets/types"
import { apiKeyCreateSchema, LIMITS } from "@/lib/tickets/validation"

const COPIED_MS = 2000

type ApiKeysDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * API keys (spec section 13). All state lives in the panel inside the
 * dialog content, which unmounts on close, so a key shown once is gone
 * as soon as the dialog closes. The full key is never logged or stored.
 */
export function ApiKeysDialog({ open, onOpenChange }: ApiKeysDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(85dvh,640px)] w-[min(100%-2rem,520px)] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[520px]">
        <ApiKeysPanel />
      </DialogContent>
    </Dialog>
  )
}

/** "Created Nov 3", with the year when it is not this year. */
function formatCreated(iso: string, today: string) {
  const date = new Date(iso)
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(String(date.getFullYear()) === today.slice(0, 4)
      ? {}
      : { year: "numeric" }),
  })
}

function formatLastUsed(iso: string | null) {
  if (!iso) return "Never used"
  const relative = formatRelativeTime(iso)
  const lower =
    relative === "Just now" || relative === "Yesterday"
      ? relative.toLowerCase()
      : relative
  return `Last used ${lower}`
}

type ListState = {
  attempt: number
  ok: boolean
  keys: ApiKeyDTO[]
}

function ApiKeysPanel() {
  // Keys load client-side after opening, so `today` is known when they show.
  const today = useToday()
  const [attempt, setAttempt] = useState(0)
  const [list, setList] = useState<ListState | null>(null)

  const [name, setName] = useState("")
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  // The full key, shown once. Only ever held in this component's state.
  const [shown, setShown] = useState<{ name: string; key: string } | null>(
    null
  )
  const [copied, setCopied] = useState(false)
  const copyRef = useRef<HTMLButtonElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  // The target outlives `revokeOpen` so the title stays during the exit.
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyDTO | null>(null)
  const [revokeOpen, setRevokeOpen] = useState(false)
  const [revokeErrors, setRevokeErrors] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let cancelled = false
    listApiKeysAction()
      .then((response) => {
        if (cancelled) return
        setList({
          attempt,
          ok: response.ok,
          keys: response.ok ? response.data : [],
        })
      })
      .catch(() => {
        if (!cancelled) setList({ attempt, ok: false, keys: [] })
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  useEffect(() => {
    if (shown) copyRef.current?.focus()
  }, [shown])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])

  const status =
    !list || list.attempt !== attempt ? "loading" : list.ok ? "ready" : "error"
  const keys = status === "ready" && list ? list.keys : []

  async function create(event: FormEvent) {
    event.preventDefault()
    if (creating || !name.trim()) return
    const parsed = apiKeyCreateSchema.safeParse({ name })
    if (!parsed.success) {
      setCreateError(parsed.error.issues[0]?.message ?? "Invalid name")
      return
    }
    setCreating(true)
    setCreateError(null)
    try {
      const response = await createApiKeyAction(parsed.data)
      if (response.ok) {
        const { key, apiKey } = response.data
        setList((previous) =>
          previous && previous.ok
            ? { ...previous, keys: [apiKey, ...previous.keys] }
            : previous
        )
        setShown({ name: apiKey.name, key })
        setCopied(false)
        setName("")
      } else {
        setCreateError(
          response.error.code === "validation_failed" ||
            response.error.code === "conflict"
            ? response.error.message
            : "Couldn't create the key. Try again."
        )
      }
    } catch {
      setCreateError("Couldn't create the key. Try again.")
    }
    setCreating(false)
  }

  async function copy() {
    if (!shown) return
    try {
      await navigator.clipboard.writeText(shown.key)
      setCopied(true)
    } catch {
      // Clipboard can be blocked; the key text is selectable to copy by hand.
      setCopied(false)
    }
  }

  function done() {
    setShown(null)
    setCopied(false)
    window.requestAnimationFrame(() => nameRef.current?.focus())
  }

  async function revoke(apiKey: ApiKeyDTO) {
    setRevokeErrors((previous) => ({ ...previous, [apiKey.id]: false }))
    let ok = false
    try {
      const response = await revokeApiKeyAction(apiKey.id)
      // Already revoked elsewhere: it is gone either way.
      ok = response.ok || response.error.code === "not_found"
    } catch {
      ok = false
    }
    if (ok) {
      setList((previous) =>
        previous
          ? {
              ...previous,
              keys: previous.keys.filter((item) => item.id !== apiKey.id),
            }
          : previous
      )
    } else {
      setRevokeErrors((previous) => ({ ...previous, [apiKey.id]: true }))
    }
  }

  return (
    <>
      <div className="shrink-0 px-5 pt-5 pb-4">
        <DialogTitle className="text-3 font-medium tracking-caps text-muted-foreground uppercase">
          API keys
        </DialogTitle>
        <DialogDescription className="mt-1 text-3">
          Keys let agents read and update your tickets. Each key acts as you.
        </DialogDescription>

        {shown ? (
          <div
            role="status"
            className="mt-4 rounded-[10px] bg-foreground/[0.04] p-3 ring-1 ring-foreground/10"
          >
            <p className="text-3 font-medium text-foreground">
              New key for {shown.name}
            </p>
            <div className="mt-2 flex items-center gap-2 rounded-[14px] bg-card px-2.5 py-2 ring-1 ring-black/[0.05] dark:ring-white/10">
              <code className="min-w-0 flex-1 font-mono text-3 break-all text-foreground select-all">
                {shown.key}
              </code>
              <Button
                ref={copyRef}
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 rounded-[6px]"
                onClick={() => void copy()}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-2 text-foreground">
              <TriangleAlert
                aria-hidden="true"
                className="mt-px size-3.5 shrink-0 text-muted-foreground"
              />
              Copy this key now. You won&apos;t be able to see it again.
            </p>
            <div className="mt-2 flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-full"
                onClick={done}
              >
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form className="mt-4" onSubmit={create}>
            <div className="flex gap-2">
              <Input
                ref={nameRef}
                value={name}
                maxLength={LIMITS.keyName}
                placeholder="Key name, e.g. claude-dev"
                aria-label="Key name"
                aria-invalid={createError ? true : undefined}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 font-mono"
                onChange={(event) => {
                  setName(event.target.value)
                  setCreateError(null)
                }}
              />
              <Button
                type="submit"
                className="h-11 shrink-0 rounded-full px-3.5 md:h-10"
                disabled={!name.trim() || creating}
              >
                {creating ? "Creating…" : "Create key"}
              </Button>
            </div>
            {createError ? (
              <p role="alert" className="mt-2 text-2 text-destructive">
                {createError}
              </p>
            ) : null}
          </form>
        )}
      </div>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto border-t">
        {status === "loading" ? (
          <ul aria-busy="true" aria-label="Loading keys">
            {[0, 1, 2].map((index) => (
              <li key={index} className="px-5 py-3">
                <div className="h-4 w-32 animate-pulse rounded-md bg-foreground/[0.06] motion-reduce:animate-none" />
                <div className="mt-1.5 h-3 w-56 max-w-full animate-pulse rounded-md bg-foreground/[0.06] motion-reduce:animate-none" />
              </li>
            ))}
          </ul>
        ) : status === "error" ? (
          <div role="alert" className="flex flex-col items-center px-5 py-8 text-center">
            <p className="text-3 text-muted-foreground">
              Couldn&apos;t load your keys.
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-4 h-8 rounded-full px-3.5"
              onClick={() => setAttempt((value) => value + 1)}
            >
              <RotateCw />
              Try again
            </Button>
          </div>
        ) : keys.length === 0 ? (
          <p className="px-5 py-8 text-center text-3 text-muted-foreground">
            No keys yet. Create one to let an agent work on your tickets.
          </p>
        ) : (
          <ul className="divide-y divide-border/70">
            {keys.map((apiKey) => (
              <li key={apiKey.id} className="flex items-start gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-4 font-medium text-foreground">
                    {apiKey.name}
                  </p>
                  {revokeErrors[apiKey.id] ? (
                    <p
                      role="alert"
                      className="mt-0.5 text-2 text-destructive"
                    >
                      Couldn&apos;t revoke {apiKey.name}. Try again.
                    </p>
                  ) : (
                    <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-2 text-muted-foreground">
                      <span className="font-mono">{apiKey.prefix}…</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatLastUsed(apiKey.last_used_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Created {formatCreated(apiKey.created_at, today)}
                      </span>
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-label={`Revoke ${apiKey.name}`}
                  className="ml-auto shrink-0 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => {
                    setRevokeTarget(apiKey)
                    setRevokeOpen(true)
                  }}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <AlertDialog open={revokeOpen} onOpenChange={setRevokeOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke {revokeTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Anything using this key stops working right away. This can&apos;t
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (revokeTarget) void revoke(revokeTarget)
              }}
            >
              Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
