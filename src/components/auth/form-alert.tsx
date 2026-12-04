import type { ReactNode } from "react"
import { CircleAlert, CircleCheck } from "lucide-react"

import { cn } from "@/lib/utils"

export type Banner = { tone: "error" | "notice"; message: ReactNode }

export const bannerLinkClass =
  "rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"

/** The card's one banner: errors use role="alert", notices role="status". */
export function FormAlert({ banner }: { banner: Banner | null }) {
  if (!banner) return null
  const isError = banner.tone === "error"
  const Icon = isError ? CircleAlert : CircleCheck

  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "mt-5 flex items-start gap-2 rounded-[10px] px-3 py-2.5 text-[13px] leading-5 text-foreground",
        isError ? "bg-destructive/10" : "bg-muted"
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "mt-0.5 size-4 shrink-0",
          isError ? "text-destructive" : "text-muted-foreground"
        )}
      />
      <p className="min-w-0">{banner.message}</p>
    </div>
  )
}
