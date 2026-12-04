"use client"

import { useRef, useState } from "react"
import { CheckCheck, Ellipsis, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react"

import { EditableTitle } from "@/components/editable-title"
import { TaskCheck } from "@/components/task-check"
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { isKeyboardIntent } from "@/lib/motion"
import { getTaskProgress, type Task } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { ProgressDial } from "./progress-dial"
import { TaskSteps } from "./task-steps"

export type TaskCardActions = {
  onRename: (taskId: string, title: string) => void
  onToggle: (taskId: string) => void
  onDelete: (taskId: string) => void
  onAddSubtask: (taskId: string) => string | Promise<string>
  onRenameSubtask: (taskId: string, subtaskId: string, title: string) => void
  onToggleSubtask: (taskId: string, subtaskId: string) => void
  onDeleteSubtask: (taskId: string, subtaskId: string) => void
  onReorderSubtasks: (taskId: string, activeId: string, overId: string) => void
}

type TaskCardProps = TaskCardActions & {
  task: Task
  editingId: string | null
  onEditingIdChange: (id: string | null) => void
  /** Extra classes on the card root, for example `mt-enter` for a newly added card. */
  className?: string
}

export const homeCardClass =
  "rounded-2xl border border-black/[0.07] bg-card shadow-[0_1px_2px_oklch(0_0_0/0.04),0_4px_14px_oklch(0_0_0/0.035)] transition-shadow duration-200 ease-out hover:shadow-[0_1px_2px_oklch(0_0_0/0.05),0_10px_28px_oklch(0_0_0/0.07)] dark:border-white/10 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)] dark:hover:shadow-[inset_0_1px_0_oklch(1_0_0/0.07),0_10px_28px_oklch(0_0_0/0.35)]"

/** Desktop home task card: title, step ring, steps, and a quiet actions menu. */
export function TaskCard({
  task,
  editingId,
  onEditingIdChange,
  onRename,
  onToggle,
  onDelete,
  onAddSubtask,
  onRenameSubtask,
  onToggleSubtask,
  onDeleteSubtask,
  onReorderSubtasks,
  className,
}: TaskCardProps) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const keepFocusAway = useRef(false)
  const progress = getTaskProgress(task)
  const { hasSubtasks, isComplete } = progress
  const name = task.title || "Untitled"

  // One small settle on the step ring when the task completes during this
  // mount from a pointer action; keyboard completions stay instant.
  const [wasComplete, setWasComplete] = useState(isComplete)
  const [settling, setSettling] = useState(false)
  if (isComplete !== wasComplete) {
    setWasComplete(isComplete)
    setSettling(isComplete && hasSubtasks && !isKeyboardIntent())
  }

  async function addStep() {
    const id = await onAddSubtask(task.id)
    if (id) onEditingIdChange(id)
  }

  return (
    <article
      data-flip-key={task.id}
      className={cn(homeCardClass, "group/card flex min-w-0 flex-col gap-3 px-4 pt-4 pb-2.5", className)}
    >
      <div className="flex items-start gap-2.5">
        {hasSubtasks ? null : (
          <TaskCheck
            size="sm"
            checked={isComplete}
            label={`Mark “${name}” ${isComplete ? "incomplete" : "complete"}`}
            onToggle={() => onToggle(task.id)}
          />
        )}

        <h3 className="min-w-0 flex-1">
          <EditableTitle
            value={task.title}
            editing={editingId === task.id}
            onEditingChange={(editing) => onEditingIdChange(editing ? task.id : null)}
            onChange={(title) => onRename(task.id, title)}
            onEmptyCommit={() => {
              if (task.subtasks.length === 0) onDelete(task.id)
              else onEditingIdChange(null)
            }}
            placeholder="New task"
            className={cn(
              "relative rounded-md text-[17px] leading-[1.3] font-bold tracking-[-0.022em] break-words",
              // 44px tall hit area on touch without changing the layout.
              "pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3",
              isComplete ? "text-muted-foreground" : "text-foreground"
            )}
            // Keyboard focus on the read-only title gets the ring; while
            // typing, a soft tint marks the field without a heavy outline.
            buttonClassName="focus-visible:ring-3 focus-visible:ring-ring/50"
            inputClassName="-mx-1.5 -my-0.5 w-[calc(100%+0.75rem)] bg-foreground/[0.05] px-1.5 py-0.5 text-foreground dark:bg-white/[0.07]"
          />
        </h3>

        {hasSubtasks ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 pt-0.5 text-[12px] font-medium whitespace-nowrap text-muted-foreground tabular-nums">
            <span className="sr-only">Steps done: </span>
            {progress.completedCount}/{progress.total}
            <span
              className={cn("inline-flex", settling && "mt-settle")}
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget) setSettling(false)
              }}
            >
              <ProgressDial
                percent={progress.percent}
                viewBox={16}
                radius={6}
                strokeWidth={2.2}
                className="size-4"
              />
            </span>
          </span>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Actions for ${name}`}
              className="relative -mt-0.5 -mr-1.5 rounded-full text-muted-foreground opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 hover:text-foreground data-[state=open]:opacity-100 pointer-coarse:opacity-100 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5"
            >
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="min-w-44"
            onCloseAutoFocus={(event) => {
              // Rename, Add a step and Delete move focus elsewhere; the
              // complete or reopen items keep the trigger focused.
              if (keepFocusAway.current) event.preventDefault()
              keepFocusAway.current = false
            }}
          >
            <DropdownMenuItem
              onClick={() => {
                keepFocusAway.current = true
                onEditingIdChange(task.id)
              }}
            >
              <Pencil />
              Rename
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                keepFocusAway.current = true
                addStep()
              }}
            >
              <Plus />
              Add a step
            </DropdownMenuItem>
            {hasSubtasks ? (
              <DropdownMenuItem onClick={() => onToggle(task.id)}>
                {isComplete ? <RotateCcw /> : <CheckCheck />}
                {isComplete ? "Reopen all steps" : "Complete all steps"}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                keepFocusAway.current = true
                setConfirmOpen(true)
              }}
            >
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <TaskSteps
        listId={task.id}
        steps={task.subtasks}
        editingId={editingId}
        onEditingIdChange={onEditingIdChange}
        onToggle={(stepId) => onToggleSubtask(task.id, stepId)}
        onRename={(stepId, title) => onRenameSubtask(task.id, stepId, title)}
        onDelete={(stepId) => onDeleteSubtask(task.id, stepId)}
        onReorder={(activeId, overId) => onReorderSubtasks(task.id, activeId, overId)}
        onAdd={addStep}
      />

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription>
              {hasSubtasks
                ? "This removes the task and all of its steps."
                : "This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => onDelete(task.id)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  )
}
