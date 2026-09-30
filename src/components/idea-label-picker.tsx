"use client"

import {
  IDEA_LABELS,
  IDEA_LABEL_CLASS,
  type IdeaLabel,
} from "@/lib/idea-labels"
import { cn } from "@/lib/utils"

type IdeaLabelPickerProps = {
  value: IdeaLabel | null
  onChange: (value: IdeaLabel | null) => void
  className?: string
}

export function IdeaLabelPicker({
  value,
  onChange,
  className,
}: IdeaLabelPickerProps) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {IDEA_LABELS.map((label) => {
        const selected = value === label
        return (
          <button
            key={label}
            type="button"
            aria-pressed={selected}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChange(selected ? null : label)}
            className={cn(
              "rounded-full px-2.5 py-1 text-[11.5px] font-medium capitalize transition-opacity",
              IDEA_LABEL_CLASS[label],
              selected
                ? "opacity-100 ring-1 ring-current/20"
                : "opacity-55 hover:opacity-80"
            )}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}
