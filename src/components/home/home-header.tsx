"use client"

import { useRef, type ReactNode } from "react"
import Link from "next/link"
import {
  CalendarDays,
  CirclePlus,
  Ellipsis,
  Import,
  PenLine,
  RefreshCw,
  SquareKanban,
  StickyNote,
  Trash2,
  type LucideIcon,
} from "lucide-react"

import { EditableTitle } from "@/components/editable-title"
import { ThemeToggle } from "@/components/theme-toggle"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useSwapIn } from "@/hooks/use-motion"
import { formatWeekday } from "@/lib/dates"
import type { Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { formatDayMonth, isoWeekNumber, type CarryOver } from "./home-data"
import { focusRing } from "./home-styles"
import { SidebarIcon } from "./sidebar-icon"

type HomeHeaderProps = {
  workspace: Workspace | null
  activeDate: string
  carryOver: CarryOver
  editingTitle: boolean
  onEditingTitleChange: (editing: boolean) => void
  onRename: (title: string) => void
  onOpenCalendar: () => void
  /** Desktop sidebar state; when closed, the header shows a reopen button. */
  sidebarOpen?: boolean
  onOpenSidebar?: () => void
  onOpenNotes: () => void
  onOpenSync: () => void
  onDelete: () => void
  /** Creates a task, or the day's workspace when there is none. */
  onCreate: () => void
}

/** Outlined pill used by the header's secondary buttons. */
export const outlinePill = cn(
  "inline-flex h-9 shrink-0 items-center gap-[7px] rounded-[10px] border border-black/[0.09] bg-card text-3 font-[550] text-foreground transition-colors hover:border-black/[0.16] hover:bg-foreground/[0.03] aria-expanded:bg-foreground/[0.04] dark:border-white/[0.16] dark:bg-white/[0.06] dark:hover:border-white/25 [&_svg]:shrink-0",
  focusRing
)

// 30px rather than the 34px text-8: at the smaller size the weight eases from
// 800 to 750 and the tracking opens a touch, so it keeps the same density.
const desktopTitle =
  "text-[1.875rem] leading-[calc(34/30)] font-[750] tracking-[-0.04em]"

/** Desktop home header: week eyebrow, big date, carry over, new task, and a "more" menu. */
export function HomeHeader({
  workspace,
  activeDate,
  carryOver,
  editingTitle,
  onEditingTitleChange,
  onRename,
  onOpenCalendar,
  sidebarOpen = true,
  onOpenSidebar,
  onOpenNotes,
  onOpenSync,
  onDelete,
  onCreate,
}: HomeHeaderProps) {
  const carryLabel = carryOver.fromYesterday
    ? `Carry over ${carryOver.count} from yesterday`
    : `Carry over ${carryOver.count} unfinished`

  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        {!sidebarOpen && onOpenSidebar ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Open sidebar"
                data-sidebar-toggle=""
                onClick={onOpenSidebar}
                className={cn(
                  focusRing,
                  "-ml-1.5 hidden size-9 place-items-center rounded-[9px] text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground min-[1100px]:grid"
                )}
              >
                <SidebarIcon className="size-[18px]" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Open sidebar</TooltipContent>
          </Tooltip>
        ) : null}
        <HomeTitle
          workspace={workspace}
          activeDate={activeDate}
          editingTitle={editingTitle}
          onEditingTitleChange={onEditingTitleChange}
          onRename={onRename}
          titleClassName={desktopTitle}
          inline
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className={cn("flex items-center gap-1", sidebarOpen && "min-[1100px]:hidden")}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Open calendar"
                onClick={onOpenCalendar}
                className={cn(outlinePill, "w-9 justify-center min-[1100px]:hidden")}
              >
                <CalendarDays aria-hidden="true" className="size-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Calendar</TooltipContent>
          </Tooltip>
          <ThemeToggle />
        </div>

        {workspace && carryOver.count > 0 ? (
          <button
            type="button"
            onClick={onOpenSync}
            className={cn(outlinePill, "pr-3.5 pl-3")}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            {carryLabel}
          </button>
        ) : null}

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onCreate}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-[7px] rounded-[10px] border border-transparent bg-foreground pr-3.5 pl-3 text-3 font-[550] text-background transition-colors hover:bg-foreground/90",
                focusRing
              )}
            >
              <CirclePlus aria-hidden="true" className="size-4" />
              {workspace ? "New task" : "New workspace"}
            </button>
          </TooltipTrigger>
          <TooltipContent>Press N</TooltipContent>
        </Tooltip>

        <HomeMoreMenu
          workspace={workspace}
          onStartRename={() => onEditingTitleChange(true)}
          onOpenNotes={onOpenNotes}
          onOpenSync={onOpenSync}
          onDelete={onDelete}
          triggerClassName={cn(outlinePill, "w-9 justify-center")}
        />
      </div>
    </header>
  )
}

type HomeTitleProps = {
  workspace: Workspace | null
  activeDate: string
  editingTitle: boolean
  onEditingTitleChange: (editing: boolean) => void
  onRename: (title: string) => void
  /** Size and weight of the date heading. */
  titleClassName: string
  /** Extra classes for the eyebrow row (workspace name and week). */
  eyebrowClassName?: string
  /** Puts the eyebrow after the date on one baseline, instead of above it. */
  inline?: boolean
  className?: string
}

/**
 * Eyebrow (workspace name, editable, and week number) above the big date
 * heading, or after it on the same baseline when `inline`.
 */
export function HomeTitle({
  workspace,
  activeDate,
  editingTitle,
  onEditingTitleChange,
  onRename,
  titleClassName,
  eyebrowClassName,
  inline = false,
  className,
}: HomeTitleProps) {
  const heading = cn("text-foreground", titleClassName)
  // A day change fades and rises the date with the day's content. The server
  // and hydration render a blank date, which the swap skips.
  const titleRef = useRef<HTMLDivElement | null>(null)
  useSwapIn(titleRef, activeDate, { variant: "rise" })

  if (!activeDate) {
    return (
      <div ref={titleRef} className={cn("flex min-w-0 flex-col", className)}>
        <h1 className={heading}>mintask</h1>
      </div>
    )
  }

  const title = <h1 className={cn("shrink-0", heading)}>{formatDayMonth(activeDate)}</h1>
  const eyebrow = (
    <div
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-3 font-[550] text-muted-foreground",
        eyebrowClassName
      )}
    >
      {workspace ? (
        <EditableTitle
          value={workspace.title}
          editing={editingTitle}
          onEditingChange={onEditingTitleChange}
          onChange={onRename}
          onEmptyCommit={() => onEditingTitleChange(false)}
          placeholder="Workspace name"
          className={cn(
            "w-auto max-w-[28ch] min-w-0 truncate rounded-[4px] text-3 font-[550] text-muted-foreground hover:text-foreground",
            focusRing
          )}
          // 16px while typing below md, so iOS does not zoom on focus.
          inputClassName="text-5 md:text-3"
        />
      ) : (
        <span className="truncate">{formatWeekday(activeDate)}</span>
      )}
      <span aria-hidden="true">·</span>
      <span className="shrink-0">Week {isoWeekNumber(activeDate)}</span>
    </div>
  )

  return (
    <div
      ref={titleRef}
      className={cn(
        "flex min-w-0",
        inline ? "items-baseline gap-3" : "flex-col gap-1.5",
        className
      )}
    >
      {inline ? (
        <>
          {title}
          {eyebrow}
        </>
      ) : (
        <>
          {eyebrow}
          {title}
        </>
      )}
    </div>
  )
}

export type HomeMenuAction = {
  label: string
  icon: LucideIcon
  onSelect: () => void
}

type HomeMoreMenuProps = {
  workspace: Workspace | null
  onStartRename: () => void
  onOpenNotes: () => void
  onOpenSync: () => void
  onDelete: () => void
  /** Extra actions listed first; they run after the menu has closed, like the built-in ones. */
  extraActions?: HomeMenuAction[]
  /** Extra items that act in place (for example the theme switch), listed after the built-in ones. */
  children?: ReactNode
  triggerClassName: string
}

/** The home "more" menu: rename, quick note, sync unfinished, tickets, delete. */
export function HomeMoreMenu({
  workspace,
  onStartRename,
  onOpenNotes,
  onOpenSync,
  onDelete,
  extraActions = [],
  children,
  triggerClassName,
}: HomeMoreMenuProps) {
  // Menu actions run after the menu has closed and handed focus back, so a
  // dialog or an input opening next is not fighting the menu for focus.
  const pendingAction = useRef<(() => void) | null>(null)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="More actions" className={triggerClassName}>
          <Ellipsis aria-hidden="true" className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-56"
        onCloseAutoFocus={() => {
          const action = pendingAction.current
          pendingAction.current = null
          action?.()
        }}
      >
        {extraActions.map(({ label, icon: Icon, onSelect }) => (
          <DropdownMenuItem
            key={label}
            onSelect={() => {
              pendingAction.current = onSelect
            }}
          >
            <Icon aria-hidden="true" />
            {label}
          </DropdownMenuItem>
        ))}
        {workspace ? (
          <DropdownMenuItem
            onSelect={() => {
              pendingAction.current = onStartRename
            }}
          >
            <PenLine aria-hidden="true" />
            Rename workspace
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onSelect={() => {
            pendingAction.current = onOpenNotes
          }}
        >
          <StickyNote aria-hidden="true" />
          Quick note
          <DropdownMenuShortcut>⌘I</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            pendingAction.current = onOpenSync
          }}
        >
          <Import aria-hidden="true" />
          Sync unfinished
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/projects">
            <SquareKanban aria-hidden="true" />
            Projects
          </Link>
        </DropdownMenuItem>
        {children}
        {workspace ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => {
                pendingAction.current = onDelete
              }}
            >
              <Trash2 aria-hidden="true" />
              Delete workspace
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
