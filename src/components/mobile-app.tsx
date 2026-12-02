"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { UserButton } from "@clerk/nextjs"
import {
  Ellipsis,
  Import,
  Pencil,
  PenLine,
  Plus,
  Search,
  SquareKanban,
  Trash2,
} from "lucide-react"

import { DayProgressCard } from "@/components/day-progress"
import { EditableTitle } from "@/components/editable-title"
import { IdeasList } from "@/components/ideas-list"
import { MobileTabBar, type MobileTab } from "@/components/mobile-tab-bar"
import { MonthCalendar } from "@/components/month-calendar"
import { MonthHeatmap } from "@/components/month-heatmap"
import { TaskBoard } from "@/components/task-board"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { WeekStrip } from "@/components/week-strip"
import { WorkspaceList } from "@/components/workspace-list"
import { formatLongDate, formatWeekday, todayKey } from "@/lib/dates"
import { surfaceClass } from "@/lib/surface"
import type { Idea, Task, Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"
import type { IdeaLabel } from "@/lib/idea-labels"

type MobileAppProps = {
  ready: boolean
  workspaces: Workspace[]
  activeDate: string
  isToday: boolean
  workspace: Workspace | null
  tasks: Task[]
  ideas: Idea[]
  editingId: string | null
  onEditingIdChange: (id: string | null) => void
  onSelectDate: (date: string) => void
  onRenameWorkspace: (title: string) => void
  onDeleteWorkspace: () => void
  onNewTask: () => void
  onNewWorkspace: () => void
  onOpenSync: () => void
  onOpenNotes: () => void
  onRenameTask: (taskId: string, title: string) => void
  onToggleTask: (taskId: string) => void
  onDeleteTask: (taskId: string) => void
  onAddSubtask: (taskId: string) => string | Promise<string>
  onRenameSubtask: (taskId: string, subtaskId: string, title: string) => void
  onToggleSubtask: (taskId: string, subtaskId: string) => void
  onDeleteSubtask: (taskId: string, subtaskId: string) => void
  onReorderSubtasks: (taskId: string, activeId: string, overId: string) => void
  onUpdateIdea: (id: string, text: string) => void
  onUpdateIdeaLabel: (id: string, label: IdeaLabel | null) => void
  onDeleteIdea: (id: string) => void
}

export function MobileApp({
  ready,
  workspaces,
  activeDate,
  isToday,
  workspace,
  tasks,
  ideas,
  editingId,
  onEditingIdChange,
  onSelectDate,
  onRenameWorkspace,
  onDeleteWorkspace,
  onNewTask,
  onNewWorkspace,
  onOpenSync,
  onOpenNotes,
  onRenameTask,
  onToggleTask,
  onDeleteTask,
  onAddSubtask,
  onRenameSubtask,
  onToggleSubtask,
  onDeleteSubtask,
  onReorderSubtasks,
  onUpdateIdea,
  onUpdateIdeaLabel,
  onDeleteIdea,
}: MobileAppProps) {
  const [tab, setTab] = useState<MobileTab>("today")
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [editingTitle, setEditingTitle] = useState(false)

  const visibleTasks = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return tasks
    return tasks.filter(
      (task) =>
        task.title.toLowerCase().includes(needle) ||
        task.subtasks.some((subtask) =>
          subtask.title.toLowerCase().includes(needle)
        )
    )
  }, [query, tasks])

  function handleTabChange(next: MobileTab) {
    setSearchOpen(false)
    if (next === "today" && tab === "today") {
      onSelectDate(todayKey())
    }
    setTab(next)
  }

  function handleSelectDate(date: string) {
    onSelectDate(date)
    setTab("today")
    setSearchOpen(false)
    setQuery("")
    setEditingTitle(false)
  }

  function handleAdd() {
    setTab("today")
    setSearchOpen(false)
    if (workspace) onNewTask()
    else onNewWorkspace()
  }

  const defaultTitle = activeDate ? formatWeekday(activeDate) : ""
  const showCustomTitle =
    Boolean(workspace) &&
    (editingTitle || (workspace?.title && workspace.title !== defaultTitle))

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 items-center gap-2.5 px-4 pt-3 pb-2">
        <UserButton
          appearance={{
            elements: {
              rootBox: "size-8",
              avatarBox: "size-8 rounded-full",
            },
          }}
        />
        <p className="min-w-0 flex-1 text-[17px] font-semibold tracking-[-0.03em] text-foreground">
          mintask
        </p>
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="rounded-full text-muted-foreground hover:text-foreground"
        >
          <Link href="/tickets" aria-label="Tickets">
            <SquareKanban />
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={searchOpen ? "Close search" : "Search tasks"}
          aria-pressed={searchOpen}
          className="rounded-full text-muted-foreground hover:text-foreground"
          onClick={() => {
            setTab("today")
            setSearchOpen((open) => {
              if (open) setQuery("")
              return !open
            })
          }}
        >
          <Search />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Quick note"
          className="rounded-full text-muted-foreground hover:text-foreground"
          onClick={onOpenNotes}
        >
          <PenLine />
        </Button>
      </header>

      <div className="relative min-h-0 flex-1">
        {tab === "today" ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="shrink-0 px-3 pb-1">
              <WeekStrip
                selectedDate={activeDate}
                workspaces={workspaces}
                onSelectDate={handleSelectDate}
              />
            </div>

            <div className="flex shrink-0 items-center gap-2 px-4 pt-2 pb-3">
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-[18px] font-semibold tracking-[-0.03em] text-foreground">
                  {activeDate ? formatLongDate(activeDate) : "mintask"}
                </h1>
                {workspace && showCustomTitle ? (
                  <EditableTitle
                    value={workspace.title}
                    editing={editingTitle}
                    onEditingChange={setEditingTitle}
                    onChange={onRenameWorkspace}
                    onEmptyCommit={() => setEditingTitle(false)}
                    placeholder="Workspace"
                    className="mt-0.5 text-[13px] text-muted-foreground"
                  />
                ) : null}
              </div>
              <ThemeToggle />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Day actions"
                    className="rounded-full text-muted-foreground hover:text-foreground"
                  >
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  <DropdownMenuItem onClick={onOpenSync}>
                    <Import />
                    Sync unfinished
                  </DropdownMenuItem>
                  {workspace ? (
                    <>
                      <DropdownMenuItem
                        onClick={() => {
                          setEditingTitle(true)
                        }}
                      >
                        <Pencil />
                        Rename workspace
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={onDeleteWorkspace}
                      >
                        <Trash2 />
                        Delete workspace
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {searchOpen ? (
              <div className="shrink-0 px-4 pb-3">
                <Input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search this day"
                  aria-label="Search this day"
                  className="h-9 rounded-full px-3.5"
                />
              </div>
            ) : null}

            {ready && workspace ? (
              <div className="shrink-0 px-4 pb-3">
                <DayProgressCard tasks={tasks} label="Overall progress" />
              </div>
            ) : null}

            <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-24">
              {!ready ? (
                <LoadingState />
              ) : workspace ? (
                tasks.length > 0 ? (
                  visibleTasks.length > 0 ? (
                    <TaskBoard
                      tasks={visibleTasks}
                      variant="cards"
                      editingId={editingId}
                      onEditingIdChange={onEditingIdChange}
                      onRename={onRenameTask}
                      onToggle={onToggleTask}
                      onDelete={onDeleteTask}
                      onAddSubtask={onAddSubtask}
                      onRenameSubtask={onRenameSubtask}
                      onToggleSubtask={onToggleSubtask}
                      onDeleteSubtask={onDeleteSubtask}
                      onReorderSubtasks={onReorderSubtasks}
                    />
                  ) : (
                    <p className="px-2 py-6 text-center text-[13px] text-muted-foreground">
                      No tasks match “{query.trim()}”.
                    </p>
                  )
                ) : (
                  <EmptyTasks onCreate={onNewTask} />
                )
              ) : (
                <EmptyWorkspace isToday={isToday} onCreate={onNewWorkspace} />
              )}
            </div>
          </div>
        ) : null}

        {tab === "calendar" ? (
          <div className="no-scrollbar h-full min-h-0 overflow-y-auto overscroll-contain px-4 pb-24">
            <div className={cn(surfaceClass, "px-4 py-4")}>
              <MonthCalendar
                selectedDate={activeDate}
                workspaces={workspaces}
                onSelectDate={handleSelectDate}
              />
            </div>
            <MonthHeatmap
              selectedDate={activeDate}
              workspaces={workspaces}
              onSelectDate={handleSelectDate}
              className="mt-3"
            />
          </div>
        ) : null}

        {tab === "workspaces" ? (
          <div className="flex h-full min-h-0 flex-col px-4 pb-24">
            <WorkspaceList
              selectedDate={activeDate}
              workspaces={workspaces}
              onSelectDate={handleSelectDate}
            />
          </div>
        ) : null}

        {tab === "ideas" ? (
          <div className="flex h-full min-h-0 flex-col px-4 pb-24">
            <IdeasList
              ideas={ideas}
              onUpdate={onUpdateIdea}
              onUpdateLabel={onUpdateIdeaLabel}
              onDelete={onDeleteIdea}
              onCapture={onOpenNotes}
              scrollable
              className="min-h-0 flex-1"
            />
          </div>
        ) : null}

        <MobileTabBar
          tab={tab}
          onTabChange={handleTabChange}
          onAdd={handleAdd}
          addLabel={workspace ? "New task" : "New workspace"}
        />
      </div>
    </div>
  )
}

function EmptyWorkspace({
  isToday,
  onCreate,
}: {
  isToday: boolean
  onCreate: () => void
}) {
  return (
    <div
      className={cn(
        surfaceClass,
        "flex min-h-[220px] flex-col items-center justify-center px-6 py-10 text-center"
      )}
    >
      <p className="text-[17px] font-semibold tracking-[-0.025em] text-foreground">
        {isToday ? "Start today's workspace" : "Create a workspace"}
      </p>
      <p className="mt-1.5 max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">
        A workspace holds the tasks for this day. Ideas live in one shared
        vault.
      </p>
      <Button
        type="button"
        onClick={onCreate}
        className="mt-6 h-8 rounded-full px-3.5"
      >
        <Plus />
        New Workspace
      </Button>
    </div>
  )
}

function EmptyTasks({ onCreate }: { onCreate: () => void }) {
  return (
    <div
      className={cn(
        surfaceClass,
        "flex min-h-[180px] flex-col items-center justify-center px-6 py-10 text-center"
      )}
    >
      <p className="text-[15px] font-semibold tracking-[-0.025em] text-foreground">
        No tasks yet
      </p>
      <p className="mt-1.5 max-w-[250px] text-[13px] leading-relaxed text-muted-foreground">
        Add a task and break it into sub-tasks when the work needs it.
      </p>
      <Button
        type="button"
        onClick={onCreate}
        className="mt-6 h-8 rounded-full px-3.5"
      >
        <Plus />
        New Task
      </Button>
    </div>
  )
}

function LoadingState() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <div className={cn(surfaceClass, "h-[104px] animate-pulse bg-card")} />
      <div className={cn(surfaceClass, "h-[140px] animate-pulse bg-muted/30")} />
      <div className={cn(surfaceClass, "h-[140px] animate-pulse bg-muted/20")} />
    </div>
  )
}
