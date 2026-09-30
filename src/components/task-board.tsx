"use client"

import { TaskItem } from "@/components/task-item"
import { surfaceClass } from "@/lib/surface"
import type { Task } from "@/lib/tasks"
import { cn } from "@/lib/utils"

type TaskBoardProps = {
  tasks: Task[]
  variant?: "list" | "cards"
  editingId: string | null
  onEditingIdChange: (id: string | null) => void
  onRename: (taskId: string, title: string) => void
  onToggle: (taskId: string) => void
  onDelete: (taskId: string) => void
  onAddSubtask: (taskId: string) => string | Promise<string>
  onRenameSubtask: (taskId: string, subtaskId: string, title: string) => void
  onToggleSubtask: (taskId: string, subtaskId: string) => void
  onDeleteSubtask: (taskId: string, subtaskId: string) => void
  onReorderSubtasks: (taskId: string, activeId: string, overId: string) => void
}

export function TaskBoard({
  tasks,
  variant = "list",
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
}: TaskBoardProps) {
  const cards = variant === "cards"

  return (
    <ul
      aria-label="Tasks"
      className={cn(cards ? "flex flex-col gap-3" : "divide-y divide-border/80")}
    >
      {tasks.map((task) => (
        <li
          key={task.id}
          className={cn(
            cards
              ? cn(surfaceClass, "px-3 py-3")
              : "px-3 py-2.5 transition-colors hover:bg-foreground/[0.02] sm:px-4 sm:py-3 dark:hover:bg-foreground/[0.03]"
          )}
        >
          <TaskItem
            task={task}
            editingId={editingId}
            onEditingIdChange={onEditingIdChange}
            onRename={(title) => onRename(task.id, title)}
            onToggle={() => onToggle(task.id)}
            onDelete={() => onDelete(task.id)}
            onAddSubtask={() => onAddSubtask(task.id)}
            onRenameSubtask={(subtaskId, title) =>
              onRenameSubtask(task.id, subtaskId, title)
            }
            onToggleSubtask={(subtaskId) => onToggleSubtask(task.id, subtaskId)}
            onDeleteSubtask={(subtaskId) => onDeleteSubtask(task.id, subtaskId)}
            onReorderSubtasks={(activeId, overId) =>
              onReorderSubtasks(task.id, activeId, overId)
            }
          />
        </li>
      ))}
    </ul>
  )
}
