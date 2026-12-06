"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { CirclePlus, Ellipsis, House, KeyRound, Plus } from "lucide-react"

import { ProjectCard } from "@/components/projects/project-card"
import {
  ProjectsLoadError,
  ProjectsSkeleton,
  projectsGridClass,
} from "@/components/projects/projects-states"
import { ThemeMenuItem, ThemeToggle } from "@/components/theme-toggle"
import { ApiKeysDialog } from "@/components/tickets/api-keys-dialog"
import { LiveUpdatesMenu } from "@/components/tickets/live-updates-menu"
import { NewProjectDialog } from "@/components/tickets/new-project-dialog"
import {
  DeleteProjectDialog,
  RenameProjectDialog,
} from "@/components/tickets/project-manage-dialogs"
import { NoProjects } from "@/components/tickets/ticket-states"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useFlipList } from "@/hooks/use-motion"
import { useMobileLayout } from "@/hooks/use-mobile-layout"
import { useProjectSummaries } from "@/hooks/use-tickets"
import { projectPath } from "@/lib/tickets/project-routes"
import {
  readLiveChoice,
  serverLiveChoice,
  subscribeLiveChoice,
  writeLiveChoice,
  type LiveMode,
} from "@/lib/live/mode"
import { ghostExit } from "@/lib/motion"
import type { ProjectDTO, ProjectSummaryDTO } from "@/lib/tickets/types"

type Manage = {
  dialog: "rename" | "delete" | null
  project: ProjectSummaryDTO | null
  session: number
}

/** The Projects page (design spec section 1). */
export function ProjectsApp({
  serverLiveMode,
}: {
  serverLiveMode: LiveMode
}) {
  const router = useRouter()
  const isPhone = useMobileLayout()
  const summaries = useProjectSummaries()
  const { status, projects, retrying, reload, replaceProject, removeProject } =
    summaries
  const liveChoice = useSyncExternalStore(
    subscribeLiveChoice,
    readLiveChoice,
    serverLiveChoice
  )
  const liveUpdates = {
    choice: liveChoice,
    serverMode: serverLiveMode,
    onChoiceChange: writeLiveChoice,
  }

  // The clock for relative times, ticking each minute.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const gridRef = useRef<HTMLDivElement>(null)
  useFlipList(gridRef, { resetKey: "projects" })

  const [newProject, setNewProject] = useState({ open: false, session: 0 })
  const [apiKeysOpen, setApiKeysOpen] = useState(false)
  const [manage, setManage] = useState<Manage>({
    dialog: null,
    project: null,
    session: 0,
  })

  const openNewProject = () =>
    setNewProject((previous) => ({ open: true, session: previous.session + 1 }))
  const onProjectCreated = (project: ProjectDTO) => {
    setNewProject((previous) => ({ ...previous, open: false }))
    router.push(projectPath(project.key))
  }

  const onProjectRenamed = (project: ProjectDTO) => {
    replaceProject(project)
    setManage((previous) => ({ ...previous, dialog: null }))
  }

  const openManage = (dialog: "rename" | "delete", project: ProjectSummaryDTO) =>
    setManage((previous) => ({ dialog, project, session: previous.session + 1 }))
  const onManageOpenChange = (open: boolean) => {
    if (!open) setManage((previous) => ({ ...previous, dialog: null }))
  }
  // The dialogs open from a menu item, so focus goes back to that card's menu
  // button, or to New project when the card is gone.
  const onManageCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    const key = manage.project?.key
    const target =
      (key &&
        document.querySelector<HTMLElement>(
          `[data-project-menu="${CSS.escape(key)}"] button`
        )) ||
      document.querySelector<HTMLElement>("[data-new-project]")
    target?.focus()
  }
  const onProjectDeleted = (key: string) => {
    const project = projects.find((item) => item.key === key)
    if (project) ghostExit(gridRef.current, project.id)
    removeProject(key)
    setManage((previous) => ({ ...previous, dialog: null }))
  }

  const openCount = projects.reduce(
    (sum, p) => sum + p.counts.todo + p.counts.in_progress + p.counts.in_review,
    0
  )
  const subtitle =
    status === "ready" && projects.length > 0
      ? `${projects.length} ${projects.length === 1 ? "project" : "projects"} · ${openCount} open`
      : null

  const homeButton = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="rounded-full text-muted-foreground hover:text-foreground"
        >
          <Link href="/" aria-label="Today">
            <House />
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent>Today</TooltipContent>
    </Tooltip>
  )

  const moreMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="More"
          className="rounded-full text-muted-foreground hover:text-foreground"
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-60">
        <DropdownMenuItem onSelect={() => setApiKeysOpen(true)}>
          <KeyRound />
          API keys
        </DropdownMenuItem>
        <LiveUpdatesMenu setting={liveUpdates} />
        {isPhone ? (
          <>
            <DropdownMenuSeparator />
            <ThemeMenuItem />
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  let body
  if (status === "loading") {
    body = <ProjectsSkeleton />
  } else if (status === "error") {
    body = <ProjectsLoadError retrying={retrying} onRetry={reload} />
  } else if (projects.length === 0) {
    body = <NoProjects onNewProject={openNewProject} />
  } else {
    body = (
      <div ref={gridRef} role="list" className={projectsGridClass}>
        {projects.map((project) => (
          <div
            key={project.id}
            role="listitem"
            data-flip-key={project.id}
            data-project-menu={project.key}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)]"
          >
            <ProjectCard
              project={project}
              now={now}
              onRename={() => openManage("rename", project)}
              onDelete={() => openManage("delete", project)}
            />
          </div>
        ))}
      </div>
    )
  }

  return (
    <>
      {isPhone ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <header className="flex items-center gap-1 px-4 pt-3 pb-2">
            <h1 className="text-6 font-bold text-foreground">Projects</h1>
            <div className="ml-auto flex items-center gap-1">
              {homeButton}
              {moreMenu}
              <Button
                type="button"
                size="icon"
                aria-label="New project"
                data-new-project=""
                className="size-9 rounded-full"
                onClick={openNewProject}
              >
                <Plus />
              </Button>
            </div>
          </header>
          {subtitle ? (
            <p className="px-4 pb-3 text-3 text-muted-foreground">{subtitle}</p>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            {body}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col px-6 pt-5 pb-4">
          <header className="mb-5 flex items-center gap-4">
            <div className="min-w-0">
              <h1 className="text-6 font-bold text-foreground">Projects</h1>
              {subtitle ? (
                <p className="text-3 text-muted-foreground">{subtitle}</p>
              ) : null}
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              {homeButton}
              {moreMenu}
              <ThemeToggle />
              <Button
                type="button"
                data-new-project=""
                className="h-9 gap-1.5 rounded-full pr-4 pl-3 text-3 font-medium"
                onClick={openNewProject}
              >
                <CirclePlus className="size-4" />
                New project
              </Button>
            </div>
          </header>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {body}
          </div>
        </div>
      )}

      <NewProjectDialog
        key={`project-${newProject.session}`}
        open={newProject.open}
        onOpenChange={(open) =>
          setNewProject((previous) => ({ ...previous, open }))
        }
        onCreated={onProjectCreated}
      />
      <ApiKeysDialog open={apiKeysOpen} onOpenChange={setApiKeysOpen} />
      {manage.project ? (
        <>
          <RenameProjectDialog
            key={`rename-${manage.session}`}
            open={manage.dialog === "rename"}
            onOpenChange={onManageOpenChange}
            onCloseAutoFocus={onManageCloseAutoFocus}
            project={manage.project}
            onRenamed={onProjectRenamed}
          />
          <DeleteProjectDialog
            key={`delete-${manage.session}`}
            open={manage.dialog === "delete"}
            onOpenChange={onManageOpenChange}
            onCloseAutoFocus={onManageCloseAutoFocus}
            project={manage.project}
            ticketCount={manage.project.total}
            onDeleted={onProjectDeleted}
          />
        </>
      ) : null}
    </>
  )
}
