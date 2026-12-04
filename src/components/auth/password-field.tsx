"use client"

import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from "react"
import { flushSync } from "react-dom"
import { Eye, EyeOff } from "lucide-react"

import { authInputClass, describe, Field } from "@/components/auth/field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type PasswordFieldProps = {
  id: string
  name: string
  label: string
  autoComplete: "current-password" | "new-password"
  value: string
  onChange: (value: string) => void
  hint?: string
  error?: string
  autoFocus?: boolean
  minLength?: number
  maxLength?: number
  inputRef?: RefObject<HTMLInputElement | null>
}

/** Password input with a show/hide toggle and a Caps Lock hint. */
export function PasswordField({
  id,
  name,
  label,
  autoComplete,
  value,
  onChange,
  hint,
  error,
  autoFocus,
  minLength,
  maxLength,
  inputRef,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const ownRef = useRef<HTMLInputElement>(null)
  const ref = inputRef ?? ownRef
  const capsId = `${id}-caps`

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget
    const input = ref.current
    const start = input?.selectionStart ?? null
    const end = input?.selectionEnd ?? null
    // Commit the type change now so the caret can be put back right after.
    flushSync(() => setVisible((current) => !current))
    if (input && start !== null && end !== null) {
      try {
        input.setSelectionRange(start, end)
      } catch {
        // Some input types do not support selection; nothing to restore.
      }
    }
    if (document.activeElement !== button) button.focus()
  }

  function checkCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState("CapsLock"))
  }

  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      note={
        capsLock ? (
          <p id={capsId} className="text-[12.5px] text-muted-foreground">
            Caps Lock is on.
          </p>
        ) : null
      }
    >
      <div className="relative">
        <Input
          ref={ref}
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          required
          minLength={minLength}
          maxLength={maxLength}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={checkCapsLock}
          onKeyUp={checkCapsLock}
          className={cn(authInputClass, "pr-11")}
          {...describe(id, { hint, error, extra: capsLock ? capsId : undefined })}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          aria-controls={id}
          onClick={toggle}
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md text-muted-foreground hover:text-foreground active:not-aria-[haspopup]:-translate-y-1/2 max-sm:size-9"
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      </div>
    </Field>
  )
}
