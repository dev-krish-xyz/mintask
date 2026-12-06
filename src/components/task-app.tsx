"use client"

import "@/styles/motion.css"

import { useCallback, useEffect, useRef, useState } from "react"
import { Plus } from "lucide-react"

import { HomeHeader } from "@/components/home/home-header"
import { carryOverSummary } from "@/components/home/home-data"
import { hairline } from "@/components/home/home-styles"
import { HomeSummary } from "@/components/home/home-summary"
import { IdeasPanel } from "@/components/home/ideas-panel"
import { TaskGrid } from "@/components/home/task-grid"
import { MobileApp } from "@/components/mobile-app"
import { NotesPad } from "@/components/notes-pad"
import { SyncUnfinished } from "@/components/sync-unfinished"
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
import { useMobileLayout } from "@/hooks/use-mobile-layout"
import { useSwapIn } from "@/hooks/use-motion"
import { useSidebarOpen } from "@/hooks/use-sidebar-open"
import { useTasks } from "@/hooks/use-tasks"
import { useToday } from "@/hooks/use-today"
import { formatLongDate } from "@/lib/dates"
import { installInputModality, viewTransition } from "@/lib/motion"
import { surfaceClass } from "@/lib/surface"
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
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen()
  // The whole layout reflows, so a pointer toggle runs as a view transition
  // (keyboard and reduced motion are instant). The clicked button unmounts,
  // so hand focus to its counterpart once the new DOM is in place.
  const toggleSidebar = useCallback(
    (open: boolean) => {
      viewTransition(() => setSidebarOpen(open), { type: "sidebar" }).updated.then(() => {
        // The closed sidebar stays mounted (hidden), so pick the visible one.
        const toggles = document.querySelectorAll<HTMLElement>("[data-sidebar-toggle]")
        Array.from(toggles)
          .find((element) => element.getClientRects().length > 0)
          ?.focus()
      })
    },
    [setSidebarOpen]
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [syncOpen, setSyncOpen] = useState(false)
  const isMobileLayout = useMobileLayout()
  // "" on the server and during hydration; re-renders the page at midnight.
  const today = useToday()

  useEffect(() => installInputModality(), [])

  // Skeleton to content fades once; a day change fades and rises the summary
  // and the task area, never the ideas panel. activeDate starts as "", which
  // useSwapIn treats as "not known yet" and skips.
  const contentRef = useRef<HTMLDivElement | null>(null)
  const summarySwapRef = useRef<HTMLDivElement | null>(null)
  const tasksSwapRef = useRef<HTMLDivElement | null>(null)
  useSwapIn(contentRef, ready, { variant: "fade", duration: 200 })
  useSwapIn(summarySwapRef, activeDate, { variant: "rise" })
  useSwapIn(tasksSwapRef, activeDate, { variant: "rise" })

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

  const isToday = today !== "" && activeDate === today

  const ideasPanel = (
    // Ends 18px above the window's bottom edge at rest (74px header band + 18px),
    // matching the page's top inset; sticks 18px from the top once scrolled.
    <div className="sticky top-[18px] flex max-h-[calc(100dvh-92px)] w-[340px] shrink-0 flex-col">
      <IdeasPanel
        ideas={ideas}
        onAdd={addIdea}
        onUpdate={updateIdea}
        onUpdateLabel={updateIdeaLabel}
        onDelete={deleteIdea}
        onCapture={() => setNotesOpen(true)}
        scrollable
        className="min-h-0 flex-1"
      />
    </div>
  )

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden">
      <aside
        className={cn(
          "mt-vt-sidebar hidden min-h-0 w-[272px] shrink-0 border-r border-black/[0.06] bg-sidebar px-4 py-5 dark:border-white/10",
          sidebarOpen && "min-[1100px]:flex"
        )}
      >
        <WorkspaceSidebar
          today={today}
          selectedDate={activeDate}
          workspaces={workspaces}
          onSelectDate={selectDate}
          onClose={() => toggleSidebar(false)}
        />
      </aside>

      <Sheet open={calendarOpen} onOpenChange={setCalendarOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-[min(300px,100%)] bg-sidebar px-4 py-5"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Workspaces</SheetTitle>
          </SheetHeader>
          <WorkspaceSidebar
            today={today}
            selectedDate={activeDate}
            workspaces={workspaces}
            onSelectDate={selectDate}
            onClose={() => setCalendarOpen(false)}
            closeLabel="Close calendar"
          />
        </SheetContent>
      </Sheet>

      <div className="mt-vt-main @container/main flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {isMobileLayout ? (
          <MobileApp
            ready={ready}
            today={today}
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
            onAddIdea={addIdea}
            onUpdateIdea={updateIdea}
            onUpdateIdeaLabel={updateIdeaLabel}
            onDeleteIdea={deleteIdea}
          />
        ) : (
          <main className="min-h-0 flex-1 overflow-y-auto">
            {/* 18px top: the 36px header row then centres on the sidebar's logo row. */}
            <div className="flex min-h-full flex-col gap-5 px-6 pt-[18px] pb-[18px] min-[1100px]:px-9">
              <HomeHeader
                workspace={ready ? workspace : null}
                activeDate={activeDate}
                carryOver={carryOverSummary(workspaces, activeDate)}
                editingTitle={editingTitle}
                onEditingTitleChange={setEditingTitle}
                onRename={renameWorkspace}
                onOpenCalendar={() => setCalendarOpen(true)}
                sidebarOpen={sidebarOpen}
                onOpenSidebar={() => toggleSidebar(true)}
                onOpenNotes={() => setNotesOpen(true)}
                onOpenSync={() => setSyncOpen(true)}
                onDelete={() => setConfirmDelete(true)}
                onCreate={workspace ? createTask : createWorkspace}
              />

              <div ref={contentRef} className="flex flex-col gap-5">
                {!ready ? (
                  <LoadingState />
                ) : workspace ? (
                  <>
                    <div ref={summarySwapRef}>
                      <HomeSummary tasks={tasks} workspaces={workspaces} today={today} />
                    </div>
                    <div className="flex items-start gap-6">
                      <div ref={tasksSwapRef} className="flex min-w-0 flex-1 flex-col">
                        <TaskGrid
                          tasks={tasks}
                          scopeKey={workspace.id}
                          editingId={editingId}
                          onEditingIdChange={setEditingId}
                          onCreate={createTask}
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
                      {ideasPanel}
                    </div>
                  </>
                ) : (
                  <div className="flex items-start gap-6">
                    <div ref={tasksSwapRef} className="flex min-w-0 flex-1 flex-col">
                      <EmptyWorkspace isToday={isToday} onCreate={createWorkspace} />
                    </div>
                    {ideasPanel}
                  </div>
                )}
              </div>
            </div>
          </main>
        )}
      </div>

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
        "flex min-h-[320px] min-w-0 flex-1 flex-col items-center justify-center px-6 py-16 text-center"
      )}
    >
      <p className="text-5 font-semibold text-foreground">
        {isToday ? "Start today's workspace" : "Create a workspace"}
      </p>
      <p className="mt-1.5 max-w-[280px] text-3 leading-relaxed text-muted-foreground">
        A workspace holds the tasks for this day. Ideas live in one shared
        vault. Press ⌘I anytime to capture a thought.
      </p>
      <Button
        type="button"
        onClick={onCreate}
        className="mt-6 h-8 rounded-full px-3.5"
      >
        <Plus />
        New workspace
      </Button>
    </div>
  )
}

const pulse = "animate-pulse motion-reduce:animate-none"
const skeletonCard = cn("rounded-2xl border bg-card", hairline)

/** Placeholder shaped like the loaded page: summary panel, two card columns, ideas column. */
function LoadingState() {
  return (
    <div className="flex flex-col gap-5" aria-hidden="true">
      <div className={cn("grid h-[120px] grid-cols-3 overflow-hidden rounded-[18px] border bg-card", hairline)}>
        <div className="flex items-center gap-4 px-[22px]">
          <div className={cn(pulse, "size-[60px] shrink-0 rounded-full bg-foreground/[0.07]")} />
          <div className="flex flex-col gap-2">
            <div className={cn(pulse, "h-6 w-16 rounded-md bg-foreground/[0.08]")} />
            <div className={cn(pulse, "h-3 w-24 rounded bg-foreground/[0.05]")} />
          </div>
        </div>
        <div className={cn("flex flex-col justify-center gap-3 border-l px-[22px]", hairline)}>
          <div className={cn(pulse, "h-6 w-20 rounded-md bg-foreground/[0.08]")} />
          <div className={cn(pulse, "h-1.5 rounded-full bg-foreground/[0.07]")} />
        </div>
        <div className={cn("flex flex-col justify-center gap-2.5 border-l px-[22px]", hairline)}>
          <div className={cn(pulse, "h-3 w-24 rounded bg-foreground/[0.07]")} />
          <div className={cn(pulse, "h-9 rounded-md bg-foreground/[0.05]")} />
        </div>
      </div>

      <div className="flex items-start gap-6">
        <div className="@container/tasks flex min-w-0 flex-1 flex-col gap-3.5">
          <div className={cn(pulse, "h-9 w-56 rounded-xl bg-foreground/[0.05]")} />
          <div className="grid grid-cols-1 gap-3.5 @min-[640px]/tasks:grid-cols-2">
            <div className={cn(skeletonCard, pulse, "h-[180px]")} />
            <div className={cn(skeletonCard, pulse, "h-[180px]")} />
            <div className={cn(skeletonCard, pulse, "h-[140px]")} />
            <div className={cn(skeletonCard, pulse, "h-[140px]")} />
          </div>
        </div>
        <div
          className={cn(
            pulse,
            "h-[420px] w-[340px] shrink-0 rounded-[18px] border bg-foreground/[0.02] dark:bg-foreground/[0.035]",
            hairline
          )}
        />
      </div>
    </div>
  )
}
