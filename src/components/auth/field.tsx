"use client"

import type { ReactNode, RefObject } from "react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/** 44px tall on phones, 40px from 640px up, 10px radius. */
export const authInputClass = "h-11 rounded-[10px] px-3 sm:h-10"

/** aria-invalid and aria-describedby for an input with an optional hint or error. */
export function describe(
  id: string,
  { hint, error, extra }: { hint?: string; error?: string; extra?: string }
) {
  const main = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const describedBy = [main, extra].filter(Boolean).join(" ") || undefined
  return {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  } as const
}

type FieldProps = {
  id: string
  label: string
  hint?: string
  error?: string
  note?: ReactNode
  children: ReactNode
}

/** Label, control, then the error (or the hint when there is no error). */
export function Field({ id, label, hint, error, note, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-foreground">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-[12.5px] text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[12.5px] text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {note}
    </div>
  )
}

type EmailFieldProps = {
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  error?: string
  autoFocus?: boolean
  inputRef?: RefObject<HTMLInputElement | null>
  id?: string
}

export function EmailField({
  value,
  onChange,
  onBlur,
  error,
  autoFocus,
  inputRef,
  id = "email",
}: EmailFieldProps) {
  return (
    <Field id={id} label="Email" error={error}>
      <Input
        ref={inputRef}
        id={id}
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={autoFocus}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className={cn(authInputClass)}
        {...describe(id, { error })}
      />
    </Field>
  )
}
