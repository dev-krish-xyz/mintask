import { cn } from "@/lib/utils"

/**
 * Sidebar toggle glyph: a soft rounded panel with a divider near the left
 * edge. The same mark opens and closes the sidebar.
 */
export function SidebarIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-5", className)}
    >
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="3.25" />
      <path d="M7.75 3.75v12.5" />
    </svg>
  )
}
