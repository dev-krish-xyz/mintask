"use client"

import type { Workspace } from "@/lib/tasks"

import { UserMenu } from "@/components/auth/user-menu"
import { MonthCalendar } from "@/components/month-calendar"
import { ThemeToggle } from "@/components/theme-toggle"
import { WorkspaceList } from "@/components/workspace-list"

type WorkspaceSidebarProps = {
  selectedDate: string
  workspaces: Workspace[]
  onSelectDate: (date: string) => void
}

export function WorkspaceSidebar({
  selectedDate,
  workspaces,
  onSelectDate,
}: WorkspaceSidebarProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-1 pb-5">
        <div>
          <p className="text-[15px] font-semibold tracking-[-0.03em] text-foreground">
            mintask
          </p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Workspaces by day
          </p>
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <UserMenu align="end" tooltip />
        </div>
      </div>

      <MonthCalendar
        selectedDate={selectedDate}
        workspaces={workspaces}
        onSelectDate={onSelectDate}
      />

      <WorkspaceList
        selectedDate={selectedDate}
        workspaces={workspaces}
        onSelectDate={onSelectDate}
        className="mt-6"
      />
    </div>
  )
}
