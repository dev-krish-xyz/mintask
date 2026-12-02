"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import {
  CalendarDays,
  Import,
  Lightbulb,
  PenLine,
  Plus,
  SquareKanban,
  Trash2,
} from "lucide-react"

import { DayProgressCard } from "@/components/day-progress"
import { EditableTitle } from "@/components/editable-title"
import { IdeasList } from "@/components/ideas-list"
import { MobileApp } from "@/components/mobile-app"
import { MonthHeatmap } from "@/components/month-heatmap"
import { NotesPad } from "@/components/notes-pad"
import { SyncUnfinished } from "@/components/sync-unfinished"
import { TaskBoard } from "@/components/task-board"
import { ThemeToggle } from "@/components/theme-toggle"
import { WorkspaceSidebar } from "@/components/workspace-sidebar"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useMobileLayout } from "@/hooks/use-mobile-layout"
import { useTasks } from "@/hooks/use-tasks"
import { formatLongDate, todayKey } from "@/lib/dates"
import { surfaceClass, surfaceScrollClass } from "@/lib/surface"
import type { Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"

export function TaskApp() {
  const {
    ready,
    workspaces,
    activeDate,
    setSelectedDate,
    workspace,
    tasks,
    ideas,
    createCurrentWorkspace,
    renameWorkspace,
    deleteWorkspace,
    addTask,
    updateTaskTitle,
    toggleTask,
    deleteTask,
    addSubtask,
    updateSubtaskTitle,
    toggleSubtask,
    deleteSubtask,
    reorderSubtasks,
    addIdea,
    updateIdea,
    updateIdeaLabel,
    deleteIdea,
    syncUnfinished,
  } = useTasks()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [ideasOpen, setIdeasOpen] = useState(false)
  const [syncOpen, setSyncOpen] = useState(false)
  const isMobileLayout = useMobileLayout()

  const createTask = useCallback(async () => {
    if (!workspace) return
    const id = await addTask()
    if (id) setEditingId(id)
  }, [addTask, workspace])

  const createWorkspace = useCallback(() => {
    createCurrentWorkspace()
  }, [createCurrentWorkspace])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "i") {
        event.preventDefault()
        setNotesOpen((open) => !open)
        return
      }

      if (event.key !== "n" && event.key !== "N") return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      const target = event.target
      if (!(target instanceof HTMLElement)) return
      if (target.closest("input, textarea, select, [contenteditable='true']")) {
        return
      }

      event.preventDefault()
      if (workspace) createTask()
      else createWorkspace()
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [createTask, createWorkspace, workspace])

  function selectDate(date: string) {
    setSelectedDate(date)
    setCalendarOpen(false)
    setEditingId(null)
    setEditingTitle(false)
  }

  const isToday = activeDate === todayKey()

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden">
      <aside className="hidden min-h-0 w-72 shrink-0 border-r border-border/70 min-[1100px]:flex">
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden px-5 py-6">
          <WorkspaceSidebar
            selectedDate={activeDate}
            workspaces={workspaces}
            onSelectDate={selectDate}
          />
        </div>
      </aside>

      <Sheet open={calendarOpen} onOpenChange={setCalendarOpen}>
        <SheetContent side="left" className="w-[min(320px,100%)] p-5">
          <SheetHeader className="sr-only">
            <SheetTitle>Workspaces</SheetTitle>
          </SheetHeader>
          <WorkspaceSidebar
            selectedDate={activeDate}
            workspaces={workspaces}
            onSelectDate={selectDate}
          />
        </SheetContent>
      </Sheet>

      <div className="@container/main flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {isMobileLayout ? (
          <MobileApp
            ready={ready}
            workspaces={workspaces}
            activeDate={activeDate}
            isToday={isToday}
            workspace={workspace}
            tasks={tasks}
            ideas={ideas}
            editingId={editingId}
            onEditingIdChange={setEditingId}
            onSelectDate={selectDate}
            onRenameWorkspace={renameWorkspace}
            onDeleteWorkspace={() => setConfirmDelete(true)}
            onNewTask={createTask}
            onNewWorkspace={createWorkspace}
            onOpenSync={() => setSyncOpen(true)}
            onOpenNotes={() => setNotesOpen(true)}
            onRenameTask={updateTaskTitle}
            onToggleTask={toggleTask}
            onDeleteTask={deleteTask}
            onAddSubtask={addSubtask}
            onRenameSubtask={updateSubtaskTitle}
            onToggleSubtask={toggleSubtask}
            onDeleteSubtask={deleteSubtask}
            onReorderSubtasks={reorderSubtasks}
            onUpdateIdea={updateIdea}
            onUpdateIdeaLabel={updateIdeaLabel}
            onDeleteIdea={deleteIdea}
          />
        ) : (
        <div className="flex min-h-0 w-full flex-1 flex-col px-4 pt-4 pb-2 sm:px-6 @min-[860px]/main:pb-4">
          {ready && workspace ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="mb-4 shrink-0">
                <WorkspaceHeader
                  workspace={workspace}
                  isToday={isToday}
                  activeDate={activeDate}
                  editingTitle={editingTitle}
                  onEditingTitleChange={setEditingTitle}
                  onRename={renameWorkspace}
                  onOpenCalendar={() => setCalendarOpen(true)}
                  onOpenNotes={() => setNotesOpen(true)}
                  onOpenIdeas={() => setIdeasOpen(true)}
                  onOpenSync={() => setSyncOpen(true)}
                  onDelete={() => setConfirmDelete(true)}
                  onNewTask={createTask}
                />
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-2 @min-[860px]/main:flex-row @min-[860px]/main:gap-6">
                <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">
                  <div className="shrink-0">
                    <DayProgressCard
                      tasks={tasks}
                      label="Overall progress"
                    />
                  </div>

                  {tasks.length > 0 ? (
                    <div className={surfaceScrollClass}>
                      <TaskBoard
                        tasks={tasks}
                        variant="list"
                        editingId={editingId}
                        onEditingIdChange={setEditingId}
                        onRename={updateTaskTitle}
                        onToggle={toggleTask}
                        onDelete={deleteTask}
                        onAddSubtask={addSubtask}
                        onRenameSubtask={updateSubtaskTitle}
                        onToggleSubtask={toggleSubtask}
                        onDeleteSubtask={deleteSubtask}
                        onReorderSubtasks={reorderSubtasks}
                      />
                    </div>
                  ) : (
                    <EmptyTasks onCreate={createTask} />
                  )}
                </div>

                <div className="flex h-[4.25rem] w-full shrink-0 flex-col overflow-hidden @min-[860px]/main:h-full @min-[860px]/main:w-[min(420px,40%)] @min-[860px]/main:gap-4">
                  <IdeasList
                    ideas={ideas}
                    onUpdate={updateIdea}
                    onUpdateLabel={updateIdeaLabel}
                    onDelete={deleteIdea}
                    onCapture={() => setNotesOpen(true)}
                    className="min-h-0 flex-1"
                  />
                  <MonthHeatmap
                    selectedDate={activeDate}
                    workspaces={workspaces}
                    onSelectDate={selectDate}
                    className="hidden shrink-0 @min-[860px]/main:block [@media(max-height:640px)]:hidden"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="mb-4 shrink-0">
                <WorkspaceHeader
                  workspace={null}
                  isToday={isToday}
                  activeDate={activeDate}
                  ready={ready}
                  editingTitle={false}
                  onEditingTitleChange={() => {}}
                  onRename={() => {}}
                  onOpenCalendar={() => setCalendarOpen(true)}
                  onOpenNotes={() => setNotesOpen(true)}
                  onOpenIdeas={() => setIdeasOpen(true)}
                  onOpenSync={() => setSyncOpen(true)}
                  onDelete={() => {}}
                  onNewTask={createWorkspace}
                />
              </div>
              {ready ? (
                <div className="flex min-h-0 flex-1 flex-col gap-2">
                  <EmptyWorkspace
                    isToday={isToday}
                    onCreate={createWorkspace}
                  />
                  <div className="flex h-[4.25rem] w-full shrink-0 flex-col overflow-hidden @min-[860px]/main:h-auto @min-[860px]/main:max-h-[min(42vh,320px)]">
                    <IdeasList
                      ideas={ideas}
                      onUpdate={updateIdea}
                      onUpdateLabel={updateIdeaLabel}
                      onDelete={deleteIdea}
                      onCapture={() => setNotesOpen(true)}
                      className="min-h-0 flex-1"
                    />
                  </div>
                </div>
              ) : (
                <LoadingState />
              )}
            </div>
          )}
        </div>
        )}
      </div>

      <Sheet open={ideasOpen} onOpenChange={setIdeasOpen}>
        <SheetContent
          side="bottom"
          className="h-[min(78dvh,640px)] gap-0 rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)]"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Ideas</SheetTitle>
          </SheetHeader>
          <IdeasList
            ideas={ideas}
            onUpdate={updateIdea}
            onUpdateLabel={updateIdeaLabel}
            onDelete={deleteIdea}
            onCapture={() => {
              setIdeasOpen(false)
              setNotesOpen(true)
            }}
            scrollable
            className="h-full min-h-0 rounded-none bg-transparent shadow-none ring-0"
          />
        </SheetContent>
      </Sheet>

      <SyncUnfinished
        open={syncOpen}
        onOpenChange={setSyncOpen}
        currentDate={activeDate}
        workspaces={workspaces}
        onSync={syncUnfinished}
      />

      <NotesPad
        open={notesOpen}
        onOpenChange={setNotesOpen}
        onSave={addIdea}
      />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this workspace?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the workspace and every task inside it for{" "}
              {formatLongDate(activeDate)}. Ideas stay in your vault.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                deleteWorkspace()
                setConfirmDelete(false)
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function WorkspaceHeader({
  workspace,
  isToday,
  activeDate,
  ready = true,
  editingTitle,
  onEditingTitleChange,
  onRename,
  onOpenCalendar,
  onOpenNotes,
  onOpenIdeas,
  onOpenSync,
  onDelete,
  onNewTask,
}: {
  workspace: Workspace | null
  isToday: boolean
  activeDate: string
  ready?: boolean
  editingTitle: boolean
  onEditingTitleChange: (editing: boolean) => void
  onRename: (title: string) => void
  onOpenCalendar: () => void
  onOpenNotes: () => void
  onOpenIdeas: () => void
  onOpenSync: () => void
  onDelete: () => void
  onNewTask: () => void
}) {
  return (
    <header className="flex w-full min-w-0 shrink-0 items-start justify-between gap-2 sm:gap-3">
      <div className="flex min-w-0 items-start gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Open calendar"
          className="mt-0.5 rounded-full min-[1100px]:hidden"
          onClick={onOpenCalendar}
        >
          <CalendarDays />
        </Button>

        <div className="min-w-0">
          {workspace ? (
            <>
              <EditableTitle
                value={workspace.title}
                editing={editingTitle}
                onEditingChange={onEditingTitleChange}
                onChange={onRename}
                onEmptyCommit={() => onEditingTitleChange(false)}
                placeholder="Workspace"
                className="text-[22px] font-semibold tracking-[-0.035em] text-foreground"
              />
              <p className="mt-1 text-[13px] text-muted-foreground">
                {isToday ? "Today · " : ""}
                {formatLongDate(activeDate)}
              </p>
            </>
          ) : (
            <>
              <h1 className="text-[22px] font-semibold tracking-[-0.035em] text-foreground">
                {ready ? formatLongDate(activeDate) : "mintask"}
              </h1>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {isToday
                  ? "No workspace for today yet."
                  : "No workspace on this day."}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <div className="min-[1100px]:hidden">
          <ThemeToggle />
        </div>
        {workspace ? (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Sync unfinished tasks"
                  className="h-8 rounded-full px-2.5 text-muted-foreground hover:text-foreground"
                  onClick={onOpenSync}
                >
                  <Import />
                  <span className="hidden min-[520px]:inline">Sync</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Sync unfinished</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Ideas"
                  className="h-8 rounded-full px-2.5 text-muted-foreground hover:text-foreground"
                  onClick={onOpenIdeas}
                >
                  <Lightbulb />
                  <span className="hidden min-[420px]:inline">Ideas</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Ideas</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  asChild
                  variant="ghost"
                  className="h-8 rounded-full px-2.5 text-muted-foreground hover:text-foreground"
                >
                  <Link href="/tickets" aria-label="Tickets">
                    <SquareKanban />
                    <span className="hidden min-[420px]:inline">Tickets</span>
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Tickets</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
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
              </TooltipTrigger>
              <TooltipContent>⌘I</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Delete workspace"
                  className="rounded-full text-muted-foreground hover:text-foreground"
                  onClick={onDelete}
                >
                  <Trash2 />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Delete workspace</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  onClick={onNewTask}
                  className="h-8 rounded-full px-2.5 min-[420px]:px-3.5"
                >
                  <Plus />
                  <span className="hidden min-[420px]:inline">New Task</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Press N</TooltipContent>
            </Tooltip>
          </>
        ) : (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Sync unfinished tasks"
                  className="rounded-full text-muted-foreground hover:text-foreground"
                  size="icon"
                  onClick={onOpenSync}
                >
                  <Import />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Sync unfinished</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Ideas"
                  className="rounded-full text-muted-foreground hover:text-foreground"
                  size="icon"
                  onClick={onOpenIdeas}
                >
                  <Lightbulb />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Ideas</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  asChild
                  variant="ghost"
                  className="rounded-full text-muted-foreground hover:text-foreground"
                  size="icon"
                >
                  <Link href="/tickets" aria-label="Tickets">
                    <SquareKanban />
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Tickets</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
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
              </TooltipTrigger>
              <TooltipContent>⌘I</TooltipContent>
            </Tooltip>
            <Button
              type="button"
              onClick={onNewTask}
              className="h-8 rounded-full px-3.5"
            >
              <Plus />
              New Workspace
            </Button>
          </>
        )}
      </div>
    </header>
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
        "flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-10 text-center sm:py-16"
      )}
    >
      <p className="text-[17px] font-semibold tracking-[-0.025em] text-foreground">
        {isToday ? "Start today's workspace" : "Create a workspace"}
      </p>
      <p className="mt-1.5 max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">
        A workspace holds the tasks for this day. Ideas live in one shared
        vault — press ⌘I anytime to capture a thought.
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
        "flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-10 text-center sm:py-16"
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
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className={cn(surfaceClass, "h-[112px] animate-pulse bg-card")} />
      <div className={cn(surfaceClass, "divide-y divide-border/80")}>
        <div className="h-[88px] animate-pulse bg-muted/40" />
        <div className="h-[88px] animate-pulse bg-muted/25" />
        <div className="h-[64px] animate-pulse bg-muted/15" />
      </div>
    </div>
  )
}
