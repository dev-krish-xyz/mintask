"use client"

import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { Plus, Search, X } from "lucide-react"

import { UserMenu } from "@/components/auth/user-menu"
import { HomeMoreMenu, HomeTitle, outlinePill } from "@/components/home/home-header"
import { focusRing, hairline } from "@/components/home/home-styles"
import { HomeSummary } from "@/components/home/home-summary"
import { IdeasPanel } from "@/components/home/ideas-panel"
import { RecentDays } from "@/components/home/recent-days"
import { SidebarCalendar } from "@/components/home/sidebar-calendar"
import { TaskGrid } from "@/components/home/task-grid"
import { MobileTabBar, type MobileTab } from "@/components/mobile-tab-bar"
import { ThemeMenuItem } from "@/components/theme-toggle"
import { Input } from "@/components/ui/input"
import { WeekStrip } from "@/components/week-strip"
import { holdsItem } from "@/components/home/home-filters"
import { useSwapIn } from "@/hooks/use-motion"
import { todayKey } from "@/lib/dates"
import type { IdeaLabel } from "@/lib/idea-labels"
import type { Idea, Task, Workspace } from "@/lib/tasks"
import { cn } from "@/lib/utils"

type MobileAppProps = {
  ready: boolean
  /** Today's date key, or "" while the client clock is not known yet. */
  today: string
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
  onAddIdea: (text: string, label: IdeaLabel | null) => void
  onUpdateIdea: (id: string, text: string) => void
  onUpdateIdeaLabel: (id: string, label: IdeaLabel | null) => void
  onDeleteIdea: (id: string) => void
}

const card = cn(
  "rounded-2xl border bg-card shadow-[0_1px_2px_oklch(0_0_0/0.04),0_6px_20px_oklch(0_0_0/0.035)] dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)]",
  "border-black/[0.07] dark:border-white/10"
)

const iconButton = cn(outlinePill, "h-11 w-11 justify-center")

/** Phone home: header, week strip, tab content and a docked tab bar. */
export function MobileApp({
  ready,
  today,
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
  onAddIdea,
  onUpdateIdea,
  onUpdateIdeaLabel,
  onDeleteIdea,
}: MobileAppProps) {
  const [tab, setTab] = useState<MobileTab>("today")
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [editingTitle, setEditingTitle] = useState(false)

  // A tab switch starts the new tab at the top, then fades it in. Tapping the
  // active tab keeps the key, so nothing fades.
  const mainRef = useRef<HTMLElement | null>(null)
  const lastTab = useRef(tab)
  useLayoutEffect(() => {
    if (lastTab.current === tab) return
    lastTab.current = tab
    if (mainRef.current) mainRef.current.scrollTop = 0
  }, [tab])
  useSwapIn(mainRef, tab, { variant: "fade" })

  // A day picked on the Today tab fades and rises the day's content. The key is
  // blank on other tabs, so arriving on Today (for example from the calendar)
  // plays only the tab fade, never both.
  const todayRef = useRef<HTMLDivElement | null>(null)
  useSwapIn(todayRef, tab === "today" ? activeDate : "", { variant: "rise" })

  const visibleTasks = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return tasks
    return tasks.filter(
      (task) =>
        // The task (or step) being edited stays, so a new one never hides mid-edit.
        holdsItem(task, editingId) ||
        task.title.toLowerCase().includes(needle) ||
        task.subtasks.some((subtask) =>
          subtask.title.toLowerCase().includes(needle)
        )
    )
  }, [editingId, query, tasks])

  function closeSearch() {
    setSearchOpen(false)
    setQuery("")
  }

  function handleTabChange(next: MobileTab) {
    closeSearch()
    if (next === "today" && tab === "today") {
      onSelectDate(todayKey())
    }
    setTab(next)
  }

  function handleSelectDate(date: string) {
    onSelectDate(date)
    setTab("today")
    closeSearch()
    setEditingTitle(false)
  }

  function handleAdd() {
    setTab("today")
    closeSearch()
    if (workspace) onNewTask()
    else onNewWorkspace()
  }

  const taskActions = {
    onRename: onRenameTask,
    onToggle: onToggleTask,
    onDelete: onDeleteTask,
    onAddSubtask,
    onRenameSubtask,
    onToggleSubtask,
    onDeleteSubtask,
    onReorderSubtasks,
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Two rows: the eyebrow shares its row with the avatar only, and the
          date with "+" and "...". The title block is a subgrid spanning both
          rows, so its two lines sit in the header's grid next to the controls;
          the controls are `relative` so they paint above it while it animates. */}
      <header className="mx-auto grid w-full max-w-[640px] shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-1.5 gap-y-1 px-4 pt-3 pb-2">
        <HomeTitle
          workspace={ready ? workspace : null}
          activeDate={activeDate}
          editingTitle={editingTitle}
          onEditingTitleChange={(editing) => {
            if (editing) setTab("today")
            setEditingTitle(editing)
          }}
          onRename={onRenameWorkspace}
          className="col-span-3 col-start-1 row-span-2 row-start-1 grid grid-cols-subgrid grid-rows-subgrid items-center gap-x-1.5 gap-y-1"
          eyebrowClassName="col-span-2 col-start-1 row-start-1"
          titleClassName="col-start-1 row-start-2 truncate text-7 font-extrabold"
        />
        <UserMenu
          align="end"
          className="relative col-start-3 row-start-1 justify-self-end after:absolute after:-inset-1.5 after:content-['']"
        />
        <div className="relative col-span-2 col-start-2 row-start-2 flex items-center justify-end gap-1.5">
          <button
            type="button"
            aria-label={workspace ? "New task" : "New workspace"}
            onClick={handleAdd}
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-[10px] bg-foreground text-background shadow-[0_4px_14px_oklch(0_0_0/0.16)] transition-[background-color,scale] hover:bg-foreground/90 active:scale-95 motion-reduce:transition-none",
              focusRing
            )}
          >
            <Plus aria-hidden="true" className="size-5" strokeWidth={2.2} />
          </button>
          <HomeMoreMenu
            workspace={ready ? workspace : null}
            onStartRename={() => {
              setTab("today")
              setEditingTitle(true)
            }}
            onOpenNotes={onOpenNotes}
            onOpenSync={onOpenSync}
            onDelete={onDeleteWorkspace}
            extraActions={[
              {
                label: searchOpen ? "Close search" : "Search tasks",
                icon: Search,
                onSelect: () => {
                  if (searchOpen) {
                    closeSearch()
                    return
                  }
                  setTab("today")
                  setSearchOpen(true)
                },
              },
            ]}
            triggerClassName={iconButton}
          >
            <ThemeMenuItem />
          </HomeMoreMenu>
        </div>
      </header>

      {tab === "today" ? (
        <div className="shrink-0 px-3 pb-1">
          <WeekStrip
            today={today}
            selectedDate={activeDate}
            workspaces={workspaces}
            onSelectDate={handleSelectDate}
          />
        </div>
      ) : null}

      <main ref={mainRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex w-full max-w-[640px] min-w-0 flex-col gap-4 px-4 pt-3 pb-6">
          {tab === "today" ? (
            <div ref={todayRef} className="flex min-w-0 flex-col gap-4">
              {searchOpen ? (
                <div className="flex items-center gap-2">
                  <Input
                    autoFocus
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search this day"
                    aria-label="Search this day"
                    className="h-11 min-w-0 flex-1 rounded-full px-4"
                  />
                  <button
                    type="button"
                    aria-label="Close search"
                    onClick={closeSearch}
                    className={iconButton}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </div>
              ) : null}

              {!ready ? (
                <LoadingState />
              ) : workspace ? (
                <>
                  <HomeSummary
                    tasks={tasks}
                    workspaces={workspaces}
                    today={today}
                    variant="compact"
                  />
                  {tasks.length > 0 && visibleTasks.length === 0 ? (
                    <p className="px-2 py-6 text-center text-3 text-muted-foreground">
                      No tasks match “{query.trim()}”.
                    </p>
                  ) : null}
                  {/* Stays mounted while nothing matches, so its tab and held
                      cards survive a search typo. */}
                  <div hidden={tasks.length > 0 && visibleTasks.length === 0}>
                    <TaskGrid
                      tasks={visibleTasks}
                      scopeKey={workspace.id}
                      columns="single"
                      showHint={false}
                      editingId={editingId}
                      onEditingIdChange={onEditingIdChange}
                      onCreate={handleAdd}
                      {...taskActions}
                    />
                  </div>
                </>
              ) : (
                <EmptyWorkspace isToday={isToday} onCreate={onNewWorkspace} />
              )}
            </div>
          ) : null}

          {tab === "calendar" ? (
            <SidebarCalendar
              touch
              today={today}
              selectedDate={activeDate}
              workspaces={workspaces}
              onSelectDate={handleSelectDate}
            />
          ) : null}

          {tab === "workspaces" ? (
            <div className={cn("rounded-2xl border bg-card px-1.5 pt-3.5 pb-1.5", hairline)}>
              <RecentDays
                touch
                today={today}
                selectedDate={activeDate}
                workspaces={workspaces}
                onSelectDate={handleSelectDate}
              />
            </div>
          ) : null}

          {tab === "ideas" ? (
            <IdeasPanel
              ideas={ideas}
              onAdd={onAddIdea}
              onUpdate={onUpdateIdea}
              onUpdateLabel={onUpdateIdeaLabel}
              onDelete={onDeleteIdea}
              onCapture={onOpenNotes}
            />
          ) : null}
        </div>
      </main>

      <MobileTabBar tab={tab} onTabChange={handleTabChange} />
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
        card,
        "flex min-h-[240px] flex-col items-center justify-center px-6 py-10 text-center"
      )}
    >
      <p className="text-5 font-bold text-foreground">
        {isToday ? "Start today's workspace" : "Create a workspace"}
      </p>
      <p className="mt-1.5 max-w-[280px] text-4 leading-relaxed text-muted-foreground">
        A workspace holds the tasks for this day. Ideas live in one shared
        vault.
      </p>
      <button
        type="button"
        onClick={onCreate}
        className={cn(
          "mt-6 inline-flex h-11 items-center gap-[7px] rounded-[10px] bg-foreground pr-5 pl-4 text-4 font-semibold text-background transition-colors hover:bg-foreground/90",
          focusRing
        )}
      >
        <Plus aria-hidden="true" className="size-4" />
        New workspace
      </button>
    </div>
  )
}

const pulse = "animate-pulse motion-reduce:animate-none"

function LoadingState() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className={cn(card, "grid grid-cols-2 overflow-hidden")}>
        <div className="flex items-center gap-3 p-4">
          <div className={cn(pulse, "size-11 rounded-full bg-foreground/[0.07]")} />
          <div className="flex flex-col gap-2">
            <div className={cn(pulse, "h-5 w-12 rounded-md bg-foreground/[0.08]")} />
            <div className={cn(pulse, "h-3 w-16 rounded bg-foreground/[0.05]")} />
          </div>
        </div>
        <div className={cn("flex flex-col justify-center gap-3 border-l p-4", hairline)}>
          <div className={cn(pulse, "h-5 w-14 rounded-md bg-foreground/[0.08]")} />
          <div className={cn(pulse, "h-1.5 rounded-full bg-foreground/[0.07]")} />
        </div>
      </div>
      <div className={cn(pulse, "h-9 w-48 rounded-xl bg-foreground/[0.05]")} />
      <div className={cn(card, pulse, "h-[150px]")} />
      <div className={cn(card, pulse, "h-[120px]")} />
    </div>
  )
}
