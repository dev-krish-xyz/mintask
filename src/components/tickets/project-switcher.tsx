"use client"

import { ChevronDown, LayoutGrid, Plus } from "lucide-react"
import Link from "next/link"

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
import { PROJECTS_PATH } from "@/lib/tickets/project-routes"
import type { ProjectDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

type ProjectSwitcherProps = {
  title: string
  projects: ProjectDTO[]
  activeKey: string | null
  onSelect: (key: string) => void
  onNewProject: () => void
  /** Dims the title, for a key that names no project. */
  muted?: boolean
}

/** The header title as a project menu (spec sections 4 and 9). */
export function ProjectSwitcher({
  title,
  projects,
  activeKey,
  onSelect,
  onNewProject,
  muted = false,
}: ProjectSwitcherProps) {
  return (
    // The pull-left sits on the h1, not the button: a negative margin inside
    // the h1 shrinks its fit-content width below the button's and truncates
    // the title even with room to spare.
    <h1
      className={cn(
        "-ml-1.5 min-w-0 text-6 font-bold",
        muted ? "text-muted-foreground" : "text-foreground"
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="relative inline-flex max-w-full items-center gap-1 rounded-lg px-1.5 outline-none before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2 transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-muted"
          >
            <span className="truncate">{title}</span>
            {/* Optical alignment: centred on the x-height, not the cap
                height, since titles are mostly lowercase (2px lower). */}
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 translate-y-0.5 text-muted-foreground"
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
          <DropdownMenuItem asChild>
            <Link href={PROJECTS_PATH}>
              <LayoutGrid />
              All projects
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onNewProject}>
            <Plus />
            New project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </h1>
  )
}
