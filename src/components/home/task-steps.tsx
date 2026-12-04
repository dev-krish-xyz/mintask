"use client"

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { useRef } from "react"
import { ArrowDown, ArrowUp, Ellipsis, GripVertical, Pencil, Plus, Trash2 } from "lucide-react"

import { EditableTitle } from "@/components/editable-title"
import { Button } from "@/components/ui/button"
import { useEnterIds } from "@/hooks/use-motion"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { Subtask } from "@/lib/tasks"
import { cn } from "@/lib/utils"

import { focusRing } from "./home-styles"

type TaskStepsProps = {
  listId: string
  steps: Subtask[]
  editingId: string | null
  onEditingIdChange: (id: string | null) => void
  onToggle: (stepId: string) => void
  onRename: (stepId: string, title: string) => void
  onDelete: (stepId: string) => void
  onReorder: (activeId: string, overId: string) => void
  onAdd: () => void
}

const rowHover = "transition-colors hover:bg-foreground/[0.035] dark:hover:bg-foreground/[0.05]"
const rowPad = "flex items-center gap-2.5 px-1.5 py-[7px]"
const revealOnHover =
  "opacity-0 group-hover/step:opacity-100 group-focus-within/step:opacity-100 pointer-coarse:opacity-100"

/** Sub-task rows for a home task card: tick, rename, delete, drag to reorder, add. */
export function TaskSteps({
  listId,
  steps,
  editingId,
  onEditingIdChange,
  onToggle,
  onRename,
  onDelete,
  onReorder,
  onAdd,
}: TaskStepsProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    onReorder(String(active.id), String(over.id))
  }

  // A step added with the pointer fades in; Enter (keyboard) adds it instantly.
  // No FLIP here: dnd-kit owns the transforms on these rows.
  const stepIds = steps.map((step) => step.id)
  const entering = useEnterIds(stepIds, listId)

  return (
    <div className="-mx-1.5 flex flex-col gap-px">
      {steps.length > 0 ? (
        <DndContext
          id={listId}
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={stepIds}
            strategy={verticalListSortingStrategy}
          >
            <ul aria-label="Steps" className="flex flex-col gap-px">
              {steps.map((step, index) => (
                <StepRow
                  key={step.id}
                  step={step}
                  entering={entering.has(step.id)}
                  draggable={steps.length > 1}
                  editing={editingId === step.id}
                  onEditingChange={(editing) => onEditingIdChange(editing ? step.id : null)}
                  onToggle={() => onToggle(step.id)}
                  onRename={(title) => onRename(step.id, title)}
                  onDelete={() => onDelete(step.id)}
                  onMoveUp={index > 0 ? () => onReorder(step.id, steps[index - 1].id) : undefined}
                  onMoveDown={
                    index < steps.length - 1
                      ? () => onReorder(step.id, steps[index + 1].id)
                      : undefined
                  }
                  onEnterCommit={index === steps.length - 1 ? onAdd : undefined}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      ) : null}

      <button
        type="button"
        onClick={onAdd}
        className={cn(
          rowPad,
          rowHover,
          focusRing,
          "rounded-[10px] text-left text-[13px] text-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
        )}
      >
        <Plus aria-hidden="true" className="size-4 shrink-0" />
        Add a step
      </button>
    </div>
  )
}

function StepRow({
  step,
  entering,
  draggable,
  editing,
  onEditingChange,
  onToggle,
  onRename,
  onDelete,
  onMoveUp,
  onMoveDown,
  onEnterCommit,
}: {
  step: Subtask
  /** Added with the pointer this render: fades in once. */
  entering: boolean
  draggable: boolean
  editing: boolean
  onEditingChange: (editing: boolean) => void
  onToggle: () => void
  onRename: (title: string) => void
  onDelete: () => void
  /** Undefined for the first step. */
  onMoveUp?: () => void
  /** Undefined for the last step. */
  onMoveDown?: () => void
  onEnterCommit?: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: step.id })
  const name = step.title || "Untitled step"
  const keepFocusAway = useRef(false)

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group/step flex items-center rounded-[10px]",
        rowHover,
        entering && "mt-enter",
        isDragging && "relative z-10 bg-muted opacity-90 shadow-sm"
      )}
    >
      {editing ? (
        <div className={cn(rowPad, "min-w-0 flex-1")}>
          <StepBox done={step.completed} />
          <EditableTitle
            value={step.title}
            editing
            onEditingChange={onEditingChange}
            onChange={onRename}
            onEmptyCommit={onDelete}
            onCommit={(via) => {
              if (via === "enter") onEnterCommit?.()
            }}
            placeholder="Step"
            className="min-w-0 flex-1 text-[13.5px] leading-[1.35] text-foreground"
          />
        </div>
      ) : (
        <button
          type="button"
          role="checkbox"
          aria-checked={step.completed}
          onClick={onToggle}
          onDoubleClick={() => onEditingChange(true)}
          className={cn(rowPad, focusRing, "group/box min-w-0 flex-1 rounded-[10px] text-left pointer-coarse:min-h-11")}
        >
          <StepBox done={step.completed} />
          <span
            className={cn(
              "min-w-0 flex-1 break-words text-[13.5px] leading-[1.35] transition-[color,text-decoration-color] duration-150",
              step.completed
                ? "text-muted-foreground line-through decoration-foreground/25"
                : step.title
                  ? "text-foreground"
                  : "text-muted-foreground"
            )}
          >
            {name}
          </span>
        </button>
      )}

      {editing ? null : (
        <div className={cn("flex shrink-0 items-center pr-1", revealOnHover)}>
          {draggable ? (
            <button
              type="button"
              aria-label={`Reorder ${name}`}
              className={cn(
                focusRing,
                // Touch screens use Move up / Move down in the step menu instead.
                "flex size-6 cursor-grab touch-none items-center justify-center rounded-[6px] text-muted-foreground hover:text-foreground active:cursor-grabbing pointer-coarse:hidden"
              )}
              {...attributes}
              {...listeners}
            >
              <GripVertical aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Rename ${name}`}
            onClick={() => onEditingChange(true)}
            className="rounded-[6px] text-muted-foreground hover:text-foreground pointer-coarse:hidden"
          >
            <Pencil />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Delete ${name}`}
            onClick={onDelete}
            className="rounded-[6px] text-muted-foreground hover:text-foreground pointer-coarse:hidden"
          >
            <Trash2 />
          </Button>
          {/* Touch screens: one 44px menu button keeps room for the step text. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Actions for ${name}`}
                className="hidden size-11 rounded-md text-muted-foreground hover:text-foreground pointer-coarse:inline-flex"
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="min-w-40"
              onCloseAutoFocus={(event) => {
                // Rename and Delete move focus elsewhere; Move up and down
                // keep the trigger, so focus returns to it as usual.
                if (keepFocusAway.current) event.preventDefault()
                keepFocusAway.current = false
              }}
            >
              <DropdownMenuItem
                onClick={() => {
                  keepFocusAway.current = true
                  onEditingChange(true)
                }}
              >
                <Pencil />
                Rename
              </DropdownMenuItem>
              {onMoveUp ? (
                <DropdownMenuItem onClick={onMoveUp}>
                  <ArrowUp />
                  Move up
                </DropdownMenuItem>
              ) : null}
              {onMoveDown ? (
                <DropdownMenuItem onClick={onMoveDown}>
                  <ArrowDown />
                  Move down
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  keepFocusAway.current = true
                  onDelete()
                }}
              >
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </li>
  )
}

/**
 * 16px rounded box: solid foreground with a check when done. The glyph stays
 * mounted so it can scale in on tick and fade out (faster) on untick.
 */
function StepBox({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-[5px] border-[1.5px] text-background transition-colors duration-150",
        done
          ? "border-foreground bg-foreground"
          : "border-foreground/30 bg-card group-hover/box:border-foreground/55"
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={cn(
          "size-2.5 transition-[opacity,scale] ease-(--mt-ease-out) motion-reduce:transition-opacity",
          done
            ? "scale-100 opacity-100 duration-(--mt-dur-fast)"
            : "scale-50 opacity-0 duration-(--mt-dur-exit-fast)"
        )}
      >
        <path
          d="M5 12.5l4.5 4.5L19 7.5"
          stroke="currentColor"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}
