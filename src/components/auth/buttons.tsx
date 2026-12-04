"use client"

import type { ReactNode } from "react"
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const pillClass = "h-11 w-full rounded-full text-sm font-medium sm:h-10"

type SubmitButtonProps = {
  pending: boolean
  pendingLabel: string
  children: ReactNode
  variant?: "default" | "outline"
  /** Seconds left on a resend cooldown; the button is disabled while above 0. */
  cooldown?: number
  className?: string
}

/**
 * Form submit pill. While pending it uses aria-disabled, not disabled, so focus
 * stays on it; the form handler ignores repeat submits.
 */
export function SubmitButton({
  pending,
  pendingLabel,
  children,
  variant = "default",
  cooldown = 0,
  className,
}: SubmitButtonProps) {
  return (
    <Button
      type="submit"
      variant={variant}
      disabled={cooldown > 0}
      aria-disabled={pending || undefined}
      data-pending={pending ? "" : undefined}
      className={cn(
        pillClass,
        "data-pending:cursor-default data-pending:opacity-70",
        className
      )}
    >
      {pending ? (
        <>
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {pendingLabel}
        </>
      ) : cooldown > 0 ? (
        `Resend in ${cooldown}s`
      ) : (
        children
      )}
    </Button>
  )
}

export function OrDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-[12px] text-muted-foreground">
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
      or
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </div>
  )
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-[18px]">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  )
}

export function GoogleButton({ pending, onClick }: { pending: boolean; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      aria-disabled={pending || undefined}
      data-pending={pending ? "" : undefined}
      className={cn(pillClass, "gap-2.5 data-pending:cursor-default data-pending:opacity-70")}
    >
      {pending ? (
        <Loader2 aria-hidden="true" className="size-[18px] animate-spin" />
      ) : (
        <GoogleMark />
      )}
      Continue with Google
    </Button>
  )
}
