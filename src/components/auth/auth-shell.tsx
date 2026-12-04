import type { ComponentProps, ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { surfaceClass } from "@/lib/surface"
import { cn } from "@/lib/utils"

export const footerLinkClass =
  "rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"

/** Page frame for every auth screen. The body does not scroll, so this does. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col items-center overflow-y-auto overscroll-contain bg-background px-4 pt-[max(3rem,calc(env(safe-area-inset-top)+1.5rem))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-[400px] sm:my-auto">
        <Link
          href="/sign-in"
          className="mb-5 inline-block rounded-md px-1 text-[15px] font-semibold tracking-[-0.03em] text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          mintask
        </Link>
        <div className={cn(surfaceClass, "p-6 sm:p-8")}>{children}</div>
      </div>
    </div>
  )
}

/** The card's one h1. Focusable so in-place state swaps can move focus to it. */
export function AuthTitle({ className, ...props }: ComponentProps<"h1">) {
  return (
    <h1
      tabIndex={-1}
      className={cn(
        "text-[22px] font-semibold tracking-[-0.035em] text-foreground outline-none",
        className
      )}
      {...props}
    />
  )
}

export function AuthSubtitle({ children }: { children: ReactNode }) {
  return <p className="mt-1 text-[13px] text-muted-foreground">{children}</p>
}

export function AuthBody({ children }: { children: ReactNode }) {
  return (
    <div className="mt-2 flex flex-col gap-1 text-[13px] leading-5 text-muted-foreground">
      {children}
    </div>
  )
}

export function AuthFooter({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("mt-6 text-center text-[13px] text-muted-foreground", className)}>
      {children}
    </p>
  )
}

export function BackToSignIn() {
  return (
    <Button
      asChild
      variant="ghost"
      className="mb-3 -ml-2.5 h-8 rounded-full px-2.5 text-muted-foreground hover:text-foreground"
    >
      <Link href="/sign-in">
        <ArrowLeft aria-hidden="true" />
        Back to sign in
      </Link>
    </Button>
  )
}

/** A screen this server has turned off, such as sign-up or password reset. */
export function AuthUnavailable({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <AuthTitle>{title}</AuthTitle>
      <AuthBody>
        <p>{children}</p>
      </AuthBody>
    </>
  )
}

/** The email in body copy: readable, and long addresses wrap instead of overflowing. */
export function EmailText({ children }: { children: ReactNode }) {
  return <span className="font-medium break-all text-foreground">{children}</span>
}
