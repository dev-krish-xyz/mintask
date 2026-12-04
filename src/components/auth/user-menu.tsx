"use client"

import { useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { Loader2, LogOut } from "lucide-react"

import { runAuth } from "@/components/auth/form-utils"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { authClient } from "@/lib/auth/client"
import { cn } from "@/lib/utils"

/** Up to two letters: first and last word of the name, else the email's first letter. */
export function initials(name: string | null | undefined, email: string): string {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? []
  if (words.length === 0) return email.charAt(0).toUpperCase()
  const first = words[0].charAt(0)
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : ""
  return `${first}${last}`.toUpperCase()
}

function UserAvatar({ name, email, image }: { name?: string | null; email: string; image?: string | null }) {
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const showImage = Boolean(image) && failedImage !== image

  return (
    <span className="inline-flex size-8 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.08] text-[12px] font-semibold tracking-[0.01em] text-foreground dark:bg-foreground/[0.12]">
      {showImage && image ? (
        <Image
          src={image}
          alt=""
          width={32}
          height={32}
          unoptimized
          referrerPolicy="no-referrer"
          onError={() => setFailedImage(image)}
          className="size-8 object-cover"
        />
      ) : (
        initials(name, email)
      )}
    </span>
  )
}

type UserMenuProps = {
  align: "start" | "end"
  /** Desktop shows an "Account" tooltip; phones do not. */
  tooltip?: boolean
  className?: string
}

/** Avatar button with the account menu: identity and Sign out. */
export function UserMenu({ align, tooltip = false, className }: UserMenuProps) {
  const router = useRouter()
  const { data: session } = authClient.useSession()
  const [signOutState, setSignOutState] = useState<"idle" | "pending" | "failed">("idle")

  if (!session) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "size-8 shrink-0 animate-pulse rounded-full bg-foreground/[0.06] motion-reduce:animate-none",
          className
        )}
      />
    )
  }

  const { name, email, image } = session.user
  const trimmedName = name?.trim()
  const primary = trimmedName || email

  async function signOut() {
    if (signOutState === "pending") return
    setSignOutState("pending")
    const failure = await runAuth(() => authClient.signOut())
    if (failure) {
      setSignOutState("failed")
      return
    }
    router.replace("/sign-in")
    router.refresh()
  }

  const trigger = (
    <DropdownMenuTrigger asChild>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Account menu"
        className={cn(
          "rounded-full p-0 hover:ring-2 hover:ring-foreground/10 aria-expanded:ring-2 aria-expanded:ring-foreground/15",
          className
        )}
      >
        <UserAvatar name={trimmedName} email={email} image={image} />
      </Button>
    </DropdownMenuTrigger>
  )

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open && signOutState === "failed") setSignOutState("idle")
      }}
    >
      {tooltip ? (
        <Tooltip>
          <TooltipTrigger asChild>{trigger}</TooltipTrigger>
          <TooltipContent>Account</TooltipContent>
        </Tooltip>
      ) : (
        trigger
      )}
      <DropdownMenuContent align={align} sideOffset={6} className="w-64">
        <DropdownMenuLabel className="px-2 py-1.5">
          <span className="block truncate text-[13px] font-medium text-foreground" title={primary}>
            {primary}
          </span>
          {trimmedName ? (
            <span
              className="block truncate text-[12px] font-normal text-muted-foreground"
              title={email}
            >
              {email}
            </span>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signOutState === "pending"}
          onSelect={(event) => {
            event.preventDefault()
            void signOut()
          }}
        >
          {signOutState === "pending" ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <LogOut aria-hidden="true" />
          )}
          {signOutState === "pending" ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
        {signOutState === "failed" ? (
          <p role="alert" className="px-2 pb-1.5 text-[12px] text-destructive">
            Couldn&apos;t sign out. Check your connection and try again.
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
