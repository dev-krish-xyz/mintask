"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core"
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CirclePlus, EllipsisVertical } from "lucide-react"

import { useBoardWheel } from "@/components/tickets/board-wheel"
import {
  EMPTY_LANE_TEXT,
  SortableTicketCard,
  TicketCard,
  ticketOverlayClass,
} from "@/components/tickets/ticket-card"
import {
  BOARD_STATUSES,
  STATUS_META,
  StatusIcon,
} from "@/components/tickets/ticket-meta"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useLaneGlide } from "@/hooks/use-motion"
import { EASE_OUT } from "@/lib/motion"
import { laneFirstCollision } from "@/lib/tickets/board-collision"
import type { LaneEntry } from "@/lib/tickets/lane-changes"
import type { TicketStatus } from "@/lib/tickets/status"
import type { TicketDTO } from "@/lib/tickets/types"
import { cn } from "@/lib/utils"

type Columns = Record<TicketStatus, string[]>

const LANE_PREFIX = "lane:"
const laneId = (status: TicketStatus) => `${LANE_PREFIX}${status}`

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"

function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia(REDUCED_MOTION)
  media.addEventListener("change", onChange)
  return () => media.removeEventListener("change", onChange)
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false
  )
}

function findStatus(columns: Columns, id: UniqueIdentifier) {
  const value = String(id)
  if (value.startsWith(LANE_PREFIX)) {
    return value.slice(LANE_PREFIX.length) as TicketStatus
  }
  return BOARD_STATUSES.find((status) => columns[status].includes(value)) ?? null
}

export type TicketBoardProps = {
  /** Visible (filtered) tickets per lane, in board order. */
  lanes: Record<TicketStatus, TicketDTO[]>
  /**
   * The milestone switcher's value (null for all milestones). A change shows a
   * list not comparable to the last one, so that commit moves no cards.
   */
  milestone?: string | null
  /** Columns to show, in board order (the status filter, or all five). */
  statuses: readonly TicketStatus[]
  /** True when the project has no tickets at all. */
  projectEmpty: boolean
  filtersActive: boolean
  highlightId?: string | null
  /**
   * The ticket just created, whose card plays `mt-enter` once. Set only on
   * creation, never derived from lane contents, so a card dragged to another
   * lane does not replay its entrance.
   */
  enteringId?: string | null
  /** Called after a drop that changed status or position. */
  onMove: (ticketId: string, status: TicketStatus, visibleIds: string[]) => void
  /** Told when a drag starts and ends, so background refreshes can wait. */
  onDragActiveChange?: (active: boolean) => void
  /** Opens the detail sheet. */
  onOpenTicket?: (ticket: TicketDTO) => void
  /** Column add button. The button only renders when this is set. */
  onNewTicketInStatus?: (status: TicketStatus) => void
  /** Column kebab ("Show only", "Hide"); renders only when set. */
  onStatusesChange?: (statuses: TicketStatus[]) => void
}

/**
 * Desktop board: status columns with drag and drop (board redesign spec
 * sections 6 and 8). Hidden columns are not drop targets.
 */
export function TicketBoard({
  lanes,
  milestone = null,
  statuses,
  projectEmpty,
  filtersActive,
  highlightId = null,
  enteringId = null,
  onMove,
  onDragActiveChange,
  onOpenTicket,
  onNewTicketInStatus,
  onStatusesChange,
}: TicketBoardProps) {
  const reducedMotion = usePrefersReducedMotion()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: {
        start: ["Space"],
        cancel: ["Escape"],
        end: ["Space", "Enter"],
      },
    })
  )

  const baseColumns = useMemo(() => {
    const columns = {} as Columns
    for (const status of BOARD_STATUSES) {
      columns[status] = lanes[status].map((ticket) => ticket.id)
    }
    return columns
  }, [lanes])

  const byId = useMemo(() => {
    const map = new Map<string, TicketDTO>()
    for (const status of BOARD_STATUSES) {
      for (const ticket of lanes[status]) map.set(ticket.id, ticket)
    }
    return map
  }, [lanes])

  const [activeId, setActiveId] = useState<string | null>(null)
  const [dragColumns, setDragColumns] = useState<Columns | null>(null)
  const columns = dragColumns ?? baseColumns

  const dragActive = activeId !== null
  useEffect(() => {
    onDragActiveChange?.(dragActive)
  }, [dragActive, onDragActiveChange])
  // If the board unmounts mid-drag, let background refreshes run again.
  useEffect(() => () => onDragActiveChange?.(false), [onDragActiveChange])

  // Live copies for the screen reader announcements, which run outside render.
  const columnsRef = useRef(columns)
  const originRef = useRef<{ status: TicketStatus; index: number } | null>(null)
  const dropRef = useRef<{ status: TicketStatus; index: number; count: number } | null>(
    null
  )
  const isKeyboardDrag = useRef(false)
  const gridRef = useRef<HTMLDivElement>(null)
  useBoardWheel(gridRef)

  // Status changes without a drag glide to their new lane; cards a drop just
  // moved are listed here so that commit keeps dnd-kit's motion only.
  const entries = useMemo<LaneEntry[]>(
    () =>
      BOARD_STATUSES.flatMap((status) =>
        lanes[status].map((ticket) => ({ id: ticket.id, status }))
      ),
    [lanes]
  )
  const droppedRef = useRef(new Set<string>())
  const { finishGlides } = useLaneGlide(gridRef, entries, droppedRef, milestone ?? "")

  function setColumns(next: Columns | null) {
    columnsRef.current = next ?? baseColumns
    setDragColumns(next)
  }

  // The lane under the pointer wins, so an empty lane is always reachable;
  // reads the live columns so a card moved mid-drag counts in its new lane.
  const collisionDetection = useCallback<CollisionDetection>(
    (args) =>
      laneFirstCollision(args, (id) => {
        const value = String(id)
        return value.startsWith(LANE_PREFIX)
          ? columnsRef.current[value.slice(LANE_PREFIX.length) as TicketStatus]
          : null
      }),
    []
  )

  function describe(id: UniqueIdentifier) {
    const current = columnsRef.current
    const status = findStatus(current, id)
    if (!status) return null
    const list = current[status]
    const index = list.indexOf(String(id))
    return {
      status,
      label: STATUS_META[status].label,
      position: index === -1 ? list.length + 1 : index + 1,
      count: index === -1 ? list.length + 1 : list.length,
    }
  }

  function ticketName(id: UniqueIdentifier) {
    return byId.get(String(id))?.key ?? "Ticket"
  }

  const announcements: Announcements = {
    onDragStart({ active }) {
      const ticket = byId.get(String(active.id))
      const place = describe(active.id)
      if (!ticket || !place) return undefined
      return `Picked up ${ticket.key}, ${ticket.title}. In ${place.label}, position ${place.position} of ${place.count}.`
    },
    onDragOver({ active, over }) {
      if (!over) return undefined
      const place = describe(over.id)
      if (!place) return undefined
      return `${ticketName(active.id)} is over ${place.label}, position ${place.position} of ${place.count}.`
    },
    onDragEnd({ active }) {
      const drop = dropRef.current
      if (!drop) return undefined
      return `${ticketName(active.id)} dropped in ${STATUS_META[drop.status].label}, position ${drop.index + 1} of ${drop.count}.`
    },
    onDragCancel({ active }) {
      const origin = originRef.current
      const label = origin ? STATUS_META[origin.status].label : "its lane"
      return `Move cancelled. ${ticketName(active.id)} is back in ${label}.`
    },
  }

  function handleDragStart(event: DragStartEvent) {
    finishGlides()
    const id = String(event.active.id)
    const status = findStatus(baseColumns, id)
    originRef.current = status
      ? { status, index: baseColumns[status].indexOf(id) }
      : null
    dropRef.current = null
    setActiveId(id)
    setColumns({ ...baseColumns })
  }

  function handleDragOver({ active, over }: DragOverEvent) {
    if (!over || !dragColumns) return
    const from = findStatus(dragColumns, active.id)
    const to = findStatus(dragColumns, over.id)
    if (!from || !to || from === to) return

    const id = String(active.id)
    const target = dragColumns[to]
    const overIndex = target.indexOf(String(over.id))
    const insertAt = overIndex === -1 ? target.length : overIndex
    setColumns({
      ...dragColumns,
      [from]: dragColumns[from].filter((item) => item !== id),
      [to]: [...target.slice(0, insertAt), id, ...target.slice(insertAt)],
    })
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    const id = String(active.id)
    const current = dragColumns ?? baseColumns
    const origin = originRef.current
    const keyboard = isKeyboardDrag.current
    setActiveId(null)
    setColumns(null)

    const status = over ? findStatus(current, over.id) : null
    if (!status || !origin) {
      dropRef.current = origin
        ? { ...origin, count: baseColumns[origin.status].length }
        : null
      return
    }

    let list = current[status]
    const from = list.indexOf(id)
    const to = list.indexOf(String(over?.id))
    if (from !== -1 && to !== -1 && from !== to) list = arrayMove(list, from, to)
    const index = list.indexOf(id)
    dropRef.current = { status, index, count: list.length }

    if (status !== origin.status || index !== origin.index) {
      droppedRef.current.add(id)
      onMove(id, status, list)
    }
    if (keyboard) {
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(`[data-ticket-id="${byId.get(id)?.key}"]`)
          ?.focus()
      })
    }
  }

  function handleDragCancel() {
    setActiveId(null)
    setColumns(null)
  }

  const activeTicket = activeId ? byId.get(activeId) ?? null : null

  return (
    <DndContext
      id="ticket-board"
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To move a ticket, press Space, use the arrow keys, then press Space again to drop. Press Escape to cancel. Press Enter to open a ticket.",
        },
      }}
      onDragStart={(event) => {
        isKeyboardDrag.current =
          event.activatorEvent instanceof KeyboardEvent
        handleDragStart(event)
      }}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      {/* No scroller of its own: the page scrolls both ways, so lane headers
          can stick to the top of the page. Wheel routing: useBoardWheel. min-w-fit grows the grid to its
          232px-minimum lanes in a narrow window. Chrome leaves the page's
          right padding out of sideways overflow, so the grid carries its own
          (-mr-6 pr-6: same lane edges when wide, a 24px gap after the last
          lane when scrolled fully right). */}
      <div
        ref={gridRef}
        className="-mr-6 grid min-w-fit flex-1 auto-cols-[minmax(232px,1fr)] grid-flow-col gap-4 pr-6">
        {statuses.map((status) => (
          <Lane
            key={status}
            status={status}
            tickets={columns[status]
              .map((id) => byId.get(id))
              .filter((ticket): ticket is TicketDTO => Boolean(ticket))}
            emptyText={
              filtersActive
                ? "No matches"
                : projectEmpty && status === "todo"
                  ? "No tickets yet. Press N to add one."
                  : EMPTY_LANE_TEXT[status]
            }
            baseEmpty={baseColumns[status].length === 0}
            dragActive={activeId !== null}
            highlightId={highlightId}
            enteringId={enteringId}
            onOpenTicket={onOpenTicket}
            onNewTicket={onNewTicketInStatus}
            onShowOnly={
              onStatusesChange ? () => onStatusesChange([status]) : undefined
            }
            onHide={
              onStatusesChange && statuses.length > 1
                ? () =>
                    onStatusesChange(statuses.filter((item) => item !== status))
                : undefined
            }
          />
        ))}
      </div>
      <DragOverlay
        dropAnimation={
          reducedMotion ? null : { duration: 200, easing: EASE_OUT }
        }
      >
        {activeTicket ? (
          <TicketCard ticket={activeTicket} className={ticketOverlayClass} />
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}

function emptyLaneClass(dropHint: boolean) {
  return cn(
    "rounded-[12px] border border-dashed px-3 py-6 text-center text-2 text-muted-foreground/80 transition-colors duration-150 ease-out",
    dropHint
      ? "border-foreground/25 bg-foreground/[0.03]"
      : "border-foreground/10"
  )
}

const laneButtonClass =
  "rounded-[9px] text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"

function Lane({
  status,
  tickets,
  emptyText,
  baseEmpty,
  dragActive,
  highlightId,
  enteringId,
  onOpenTicket,
  onNewTicket,
  onShowOnly,
  onHide,
}: {
  status: TicketStatus
  tickets: TicketDTO[]
  emptyText: string
  /** True when the lane has no cards outside a drag. */
  baseEmpty: boolean
  dragActive: boolean
  highlightId: string | null
  enteringId: string | null
  onOpenTicket?: (ticket: TicketDTO) => void
  onNewTicket?: (status: TicketStatus) => void
  onShowOnly?: () => void
  /** Unset when this is the last visible column. */
  onHide?: () => void
}) {
  const { setNodeRef, isOver, active } = useDroppable({ id: laneId(status) })
  const headingId = `ticket-lane-${status}`
  const label = STATUS_META[status].label
  // The lane is "under the pointer" when the dragged card sits in it.
  const targeted =
    active !== null &&
    (isOver || tickets.some((ticket) => ticket.id === String(active.id)))
  // An empty lane under a dragged card shows a drop hint in place of the
  // card's placeholder (the placeholder stays mounted for dnd-kit, unseen).
  const dropHint = baseEmpty && targeted

  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      className={cn(
        "flex flex-col rounded-[16px] transition-colors duration-150 ease-[ease]",
        targeted &&
          "bg-foreground/[0.035] ring-1 ring-foreground/10 dark:bg-white/[0.035]"
      )}
    >
      {/* Sticks to the top of the page while the lane's cards scroll under
          it. Opaque, so it repaints the lane's drop-target tint itself; the
          4px gap below is padding (not margin) so cards never show through. */}
      <header
        className={cn(
          "group/lane sticky top-0 z-[1] flex h-10 shrink-0 items-center gap-2 rounded-t-[16px] pr-0.5 pb-1 pl-1.5 transition-colors duration-150 ease-[ease]",
          targeted
            ? "bg-[color-mix(in_oklab,var(--foreground)_3.5%,var(--background))] dark:bg-[color-mix(in_oklab,white_3.5%,var(--background))]"
            : "bg-background"
        )}
      >
        <StatusIcon status={status} active={tickets.length > 0} />
        <h2
          id={headingId}
          className="truncate text-4 font-medium text-foreground"
        >
          {label}
        </h2>
        <span
          data-lane-count={status}
          className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-card px-1.5 text-2 font-medium text-muted-foreground tabular-nums ring-1 ring-black/[0.06] dark:ring-white/10">
          {tickets.length}
        </span>
        <div className="ml-auto flex items-center">
          {onShowOnly ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${label} options`}
                  className={laneButtonClass}
                >
                  <EllipsisVertical className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuItem onSelect={onShowOnly}>
                  Show only {label}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!onHide} onSelect={() => onHide?.()}>
                  Hide {label}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {onNewTicket ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`New ticket in ${label}`}
                  className={laneButtonClass}
                  onClick={() => onNewTicket(status)}
                >
                  <CirclePlus className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>New ticket</TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </header>
      <SortableContext
        id={status}
        items={tickets.map((ticket) => ticket.id)}
        strategy={verticalListSortingStrategy}
      >
        {/* Capped so a long lane scrolls on its own: the page scroller's height
            (100cqh: its content box, so a sideways scrollbar and the page's
            bottom padding are already left out) minus the lane header (40px),
            so a lane fits on screen once the page scrolls to the board. overscroll-y-contain
            stops a lane at its end handing leftover scroll or momentum to the
            page (Firefox and Safari do on trackpads); every other in-lane
            route is scrolled by hand in board-wheel.ts. Positioned, so it is
            its cards' offsetParent for the lane glide (useLaneGlide). */}
        <div
          role="list"
          aria-labelledby={headingId}
          data-lane-scroller=""
          data-lane={status}
          className="no-scrollbar relative flex max-h-[calc(100cqh-2.5rem)] flex-col gap-2.5 overflow-y-auto overscroll-y-contain p-1 pb-3"
        >
          {tickets.length === 0 ? (
            <div role="listitem" className={emptyLaneClass(dropHint)}>
              {dropHint ? "Drop to move here" : emptyText}
            </div>
          ) : (
            tickets.map((ticket) => (
              <SortableTicketCard
                key={ticket.id}
                ticket={ticket}
                highlighted={highlightId === ticket.id}
                className={cn(
                  enteringId === ticket.id && "mt-enter",
                  dropHint && "opacity-0"
                )}
                dragActive={dragActive}
                onOpen={onOpenTicket}
              />
            ))
          )}
          {dropHint && tickets.length > 0 ? (
            <div
              aria-hidden="true"
              className={cn(
                emptyLaneClass(true),
                "pointer-events-none absolute inset-x-1 top-1 bottom-3 flex items-center justify-center"
              )}
            >
              Drop to move here
            </div>
          ) : null}
        </div>
      </SortableContext>
    </section>
  )
}
