"use client"

import { CalendarDays, House, LayoutGrid, Lightbulb, Plus } from "lucide-react"

import { cn } from "@/lib/utils"

export type MobileTab = "today" | "calendar" | "workspaces" | "ideas"

type MobileTabBarProps = {
  tab: MobileTab
  onTabChange: (tab: MobileTab) => void
  onAdd: () => void
  addLabel: string
}

const TABS: {
  id: MobileTab
  label: string
  icon: typeof House
}[] = [
  { id: "today", label: "Today", icon: House },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "workspaces", label: "Workspaces", icon: LayoutGrid },
  { id: "ideas", label: "Ideas", icon: Lightbulb },
]

export function MobileTabBar({
  tab,
  onTabChange,
  onAdd,
  addLabel,
}: MobileTabBarProps) {
  const leading = TABS.slice(0, 2)
  const trailing = TABS.slice(2)

  return (
    <nav
      aria-label="Primary"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-30 px-3 pb-3"
    >
      <div
        className={cn(
          "mintask-glass pointer-events-auto flex items-center justify-between gap-1 rounded-[22px] px-1.5 py-1.5"
        )}
      >
        {leading.map((item) => (
          <TabButton
            key={item.id}
            {...item}
            active={tab === item.id}
            onSelect={() => onTabChange(item.id)}
          />
        ))}

        <button
          type="button"
          aria-label={addLabel}
          onClick={onAdd}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-[0_4px_16px_oklch(0_0_0/0.18)] transition-transform active:scale-95"
        >
          <Plus className="size-5" />
        </button>

        {trailing.map((item) => (
          <TabButton
            key={item.id}
            {...item}
            active={tab === item.id}
            onSelect={() => onTabChange(item.id)}
          />
        ))}
      </div>
    </nav>
  )
}

function TabButton({
  label,
  icon: Icon,
  active,
  onSelect,
}: {
  label: string
  icon: typeof House
  active: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onSelect}
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-medium tracking-[-0.01em] whitespace-nowrap transition-colors",
        active
          ? "bg-foreground/12 text-foreground"
          : "text-foreground/70 hover:text-foreground"
      )}
    >
      <Icon className="size-4" />
      {label}
    </button>
  )
}
