"use client"

import Link from "next/link"
import { CalendarDays, Check, SquareKanban } from "lucide-react"

import type { Workspace } from "@/lib/tasks"

import { UserMenu } from "@/components/auth/user-menu"
import { openTaskCount } from "@/components/home/home-data"
import { focusRing, hairline } from "@/components/home/home-styles"
import { RecentDays } from "@/components/home/recent-days"
import { SidebarCalendar } from "@/components/home/sidebar-calendar"
import { SidebarIcon } from "@/components/home/sidebar-icon"
import { ThemeToggle } from "@/components/theme-toggle"
import { authClient } from "@/lib/auth/client"
import { todayKey } from "@/lib/dates"
import { cn } from "@/lib/utils"

type WorkspaceSidebarProps = {
  /** Today's date key, or "" while the client clock is not known yet. */
  today: string
  selectedDate: string
  workspaces: Workspace[]
  onSelectDate: (date: string) => void
  /** Shows a close button beside the brand when set. */
  onClose?: () => void
  closeLabel?: string
}

const navItem = cn(
  "flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[13.5px] transition-colors [&_svg]:size-4 [&_svg]:shrink-0",
  focusRing
)

export function WorkspaceSidebar({
  today,
  selectedDate,
  workspaces,
  onSelectDate,
  onClose,
  closeLabel = "Close sidebar",
}: WorkspaceSidebarProps) {
  const todayTasks = today
    ? (workspaces.find((item) => item.date === today)?.tasks ?? [])
    : []
  const openCount = openTaskCount(todayTasks)
  const onToday = today !== "" && selectedDate === today
  const { data: session } = authClient.useSession()
  const userLabel = session ? session.user.name?.trim() || session.user.email : null

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-5">
      <div className="flex items-center gap-2.5 px-1.5">
        <span
          aria-hidden="true"
          className="grid size-7 place-items-center rounded-[8px] bg-foreground text-background"
        >
          <Check className="size-[15px]" strokeWidth={2.6} />
        </span>
        <span className="text-[16px] font-bold tracking-[-0.03em] text-foreground">
          mintask
        </span>
        {onClose ? (
          <button
            type="button"
            aria-label={closeLabel}
            title={closeLabel}
            data-sidebar-toggle=""
            onClick={onClose}
            className={cn(
              focusRing,
              "relative ml-auto grid size-8 place-items-center rounded-[8px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground",
              "pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
            )}
          >
            <SidebarIcon />
          </button>
        ) : null}
      </div>

      <nav aria-label="Main" className="flex flex-col gap-0.5">
        <button
          type="button"
          aria-current={onToday ? "page" : undefined}
          onClick={() => onSelectDate(today || todayKey())}
          className={cn(
            navItem,
            onToday
              ? "bg-foreground/[0.06] font-semibold text-foreground dark:bg-foreground/[0.08]"
              : "font-medium text-foreground/80 hover:bg-foreground/[0.05] hover:text-foreground"
          )}
        >
          <CalendarDays aria-hidden="true" />
          Today
          {openCount > 0 ? (
            <span className="ml-auto text-[12px] font-normal tabular-nums text-muted-foreground">
              {openCount}
              <span className="sr-only"> open</span>
            </span>
          ) : null}
        </button>
        <Link
          href="/tickets"
          className={cn(
            navItem,
            "font-medium text-foreground/80 hover:bg-foreground/[0.05] hover:text-foreground"
          )}
        >
          <SquareKanban aria-hidden="true" />
          Tickets
        </Link>
      </nav>

      <SidebarCalendar
        today={today}
        selectedDate={selectedDate}
        workspaces={workspaces}
        onSelectDate={onSelectDate}
      />

      <RecentDays
        today={today}
        selectedDate={selectedDate}
        workspaces={workspaces}
        onSelectDate={onSelectDate}
        className="flex-1"
      />

      <div className={cn("flex items-center gap-2.5 border-t px-1.5 pt-2", hairline)}>
        <UserMenu align="start" tooltip />
        {userLabel ? (
          <span className="min-w-0 truncate text-[13px] font-[550] text-foreground">
            {userLabel}
          </span>
        ) : null}
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </div>
    </div>
  )
}
