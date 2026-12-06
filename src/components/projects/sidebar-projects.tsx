"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState, useSyncExternalStore } from "react"
import { ArrowRight, ChevronRight, Plus, SquareKanban } from "lucide-react"

import { focusRing, hairline } from "@/components/home/home-styles"
import { KeyBadge } from "@/components/projects/key-badge"
import {
  readProjectsOpen,
  serverProjectsOpen,
  subscribeProjectsOpen,
  writeProjectsOpen,
} from "@/components/projects/projects-open"
import { NewProjectDialog } from "@/components/tickets/new-project-dialog"
import { useProjectSummaries } from "@/hooks/use-tickets"
import { isKeyboardIntent } from "@/lib/motion"
import { projectPath } from "@/lib/tickets/project-routes"
import type { ProjectDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

const MAX_ROWS = 8
const LIST_ID = "sidebar-projects"

const itemClass = cn(
  "flex h-8 w-full items-center gap-2 rounded-[8px] px-2 text-3 transition-colors",
  focusRing
)
const badgeSlot = "grid min-w-[34px] shrink-0 place-items-center"
const skeletonBar =
  "animate-pulse rounded-md bg-foreground/[0.06] motion-reduce:animate-none"

/** The project key in a `/projects/KEY` path, uppercased, or null. */
function pathProjectKey(pathname: string | null) {
  const match = pathname?.match(/^\/projects\/([^/]+)/)
  return match ? decodeURIComponent(match[1]).toUpperCase() : null
}

/**
 * "Projects" in the home sidebar with its accordion (design spec section 2):
 * the label links to `/projects`, the chevron opens a one-level list of
 * projects, then "New project".
 */
export function SidebarProjects({ navItem }: { navItem: string }) {
  const router = useRouter()
  const currentKey = pathProjectKey(usePathname())
  const open = useSyncExternalStore(
    subscribeProjectsOpen,
    readProjectsOpen,
    serverProjectsOpen
  )
  // Off until the user toggles, so the stored state paints without motion.
  const [animate, setAnimate] = useState(false)
  const { status, projects, reload } = useProjectSummaries()
  const [newProject, setNewProject] = useState({ open: false, session: 0 })

  const toggle = () => {
    setAnimate(!isKeyboardIntent())
    writeProjectsOpen(!open)
  }
  const openNewProject = () =>
    setNewProject((previous) => ({ open: true, session: previous.session + 1 }))
  const onProjectCreated = (project: ProjectDTO) => {
    setNewProject((previous) => ({ ...previous, open: false }))
    router.push(projectPath(project.key))
  }

  const newProjectRow = (
    <li>
      <button
        type="button"
        onClick={openNewProject}
        className={cn(
          itemClass,
          "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
        )}
      >
        <span aria-hidden="true" className={badgeSlot}>
          <Plus className="size-3.5" />
        </span>
        <span className="font-medium">New project</span>
      </button>
    </li>
  )

  let rows
  if (status === "loading") {
    rows = Array.from({ length: 3 }, (_, index) => (
      <li key={index} aria-hidden="true" className="flex h-8 items-center gap-2 px-2">
        <span className={cn(skeletonBar, "h-4 w-[34px]")} />
        <span className={cn(skeletonBar, "h-3 w-24")} />
      </li>
    ))
  } else if (status === "error") {
    rows = (
      <>
        <li className="flex h-8 items-center gap-1 px-2 text-2 text-muted-foreground">
          Couldn&apos;t load projects.
          <button
            type="button"
            onClick={reload}
            className={cn(
              "rounded-sm text-foreground underline-offset-2 hover:underline",
              focusRing
            )}
          >
            Retry
          </button>
        </li>
        {newProjectRow}
      </>
    )
  } else {
    const shown = projects.slice(0, MAX_ROWS)
    rows = (
      <>
        {projects.length === 0 ? (
          <li className="flex h-8 items-center px-2 text-2 text-muted-foreground">
            No projects yet
          </li>
        ) : null}
        {shown.map((project) => {
          const current = project.key === currentKey
          const openCount =
            project.counts.todo +
            project.counts.in_progress +
            project.counts.in_review
          return (
            <li key={project.id}>
              <Link
                href={projectPath(project.key)}
                aria-current={current ? "page" : undefined}
                className={cn(
                  itemClass,
                  current
                    ? "bg-foreground/[0.06] font-semibold text-foreground dark:bg-foreground/[0.08]"
                    : "hover:bg-foreground/[0.05] hover:text-foreground"
                )}
              >
                <KeyBadge className="min-w-[34px] justify-center">
                  {project.key}
                </KeyBadge>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    current ? "text-foreground" : "font-medium text-foreground/80"
                  )}
                >
                  {project.name}
                </span>
                {openCount > 0 ? (
                  <span className="text-2 font-normal tabular-nums text-muted-foreground">
                    {openCount}
                    <span className="sr-only"> open</span>
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
        {projects.length > MAX_ROWS ? (
          <li>
            <Link
              href="/projects"
              className={cn(
                itemClass,
                "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
              )}
            >
              <span aria-hidden="true" className={badgeSlot}>
                <ArrowRight className="size-3.5" />
              </span>
              <span className="font-medium">View all {projects.length}</span>
            </Link>
          </li>
        ) : null}
        {newProjectRow}
      </>
    )
  }

  return (
    <div>
      <div className="relative flex items-center">
        <Link
          href="/projects"
          className={cn(
            navItem,
            "flex-1 pr-10 font-medium text-foreground/80 hover:bg-foreground/[0.05] hover:text-foreground"
          )}
        >
          <SquareKanban aria-hidden="true" />
          Projects
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={LIST_ID}
          aria-label={open ? "Hide projects" : "Show projects"}
          onClick={toggle}
          className={cn(
            focusRing,
            "absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-[8px] text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground",
            "pointer-coarse:after:absolute pointer-coarse:after:-inset-2"
          )}
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              "size-4",
              open && "rotate-90",
              animate &&
                "transition-transform duration-(--mt-dur-base) ease-(--mt-ease-out) motion-reduce:transition-none"
            )}
          />
        </button>
      </div>

      <div
        id={LIST_ID}
        inert={!open}
        className={cn(
          "grid",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          animate &&
            cn(
              "transition-[grid-template-rows] ease-(--mt-ease-out) motion-reduce:transition-none",
              open ? "duration-200" : "duration-[140ms]"
            )
        )}
      >
        <div
          className={cn(
            "min-h-0 overflow-hidden",
            open ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0",
            animate &&
              cn(
                "transition-[opacity,translate] ease-(--mt-ease-out) motion-reduce:translate-y-0 motion-reduce:transition-opacity",
                open ? "duration-200" : "duration-[140ms]"
              )
          )}
        >
          <ul
            aria-label="Projects"
            aria-busy={status === "loading" ? true : undefined}
            className={cn(
              "mt-0.5 ml-[18px] flex flex-col gap-0.5 border-l pl-2",
              hairline
            )}
          >
            {rows}
          </ul>
        </div>
      </div>

      <NewProjectDialog
        key={`project-${newProject.session}`}
        open={newProject.open}
        onOpenChange={(value) =>
          setNewProject((previous) => ({ ...previous, open: value }))
        }
        onCreated={onProjectCreated}
      />
    </div>
  )
}
