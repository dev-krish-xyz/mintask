"use client"

import { ChevronDown, Plus } from "lucide-react"
import type { Ref } from "react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ProjectDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

type ProjectSwitcherProps = {
  title: string
  projects: ProjectDTO[]
  activeKey: string | null
  isPhone: boolean
  onSelect: (key: string) => void
  onNewProject: () => void
  /** The title button, so the page can move focus to it (after a project delete). */
  triggerRef?: Ref<HTMLButtonElement>
}

/** The header title as a project menu (spec sections 4 and 9). */
export function ProjectSwitcher({
  title,
  projects,
  activeKey,
  isPhone,
  onSelect,
  onNewProject,
  triggerRef,
}: ProjectSwitcherProps) {
  return (
    // The pull-left sits on the h1, not the button: a negative margin inside
    // the h1 shrinks its fit-content width below the button's and truncates
    // the title even with room to spare.
    <h1
      className={cn(
        "-ml-1.5 min-w-0 text-foreground",
        isPhone
          ? "text-[20px] font-bold tracking-[-0.035em]"
          : "text-[26px] leading-[1.15] font-bold tracking-[-0.04em]"
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            ref={triggerRef}
            type="button"
            className="inline-flex max-w-full items-center gap-1 rounded-lg px-1.5 outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-muted"
          >
            <span className="truncate">{title}</span>
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span className="sr-only">, switch project</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-w-[min(20rem,calc(100vw-2rem))] min-w-60">
          <DropdownMenuLabel>Projects</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={activeKey ?? ""}
            onValueChange={(key) => {
              if (key !== activeKey) onSelect(key)
            }}
          >
            {projects.map((project) => (
              <DropdownMenuRadioItem key={project.id} value={project.key}>
                <span className="min-w-0 truncate">{project.name}</span>
                <DropdownMenuShortcut className="font-mono tracking-normal">
                  {project.key}
                </DropdownMenuShortcut>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onNewProject}>
            <Plus />
            New project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </h1>
  )
}
