"use client"

import { useSyncExternalStore } from "react"
import { flushSync } from "react-dom"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { viewTransition } from "@/lib/motion"

const subscribe = () => () => {}

function useMounted() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
}

/**
 * The resolved theme plus a toggle that crossfades the whole page through a
 * view transition (keyboard and reduced motion switch instantly). The
 * provider keeps `disableTransitionOnChange`, so no element runs its own
 * color transition on top of the crossfade.
 */
function useThemeToggle() {
  const mounted = useMounted()
  const { resolvedTheme, setTheme } = useTheme()
  const isDark = mounted && resolvedTheme === "dark"

  function toggle() {
    const next = isDark ? "light" : "dark"
    viewTransition(
      () => {
        flushSync(() => setTheme(next))
        // next-themes applies the class from an effect. A sync render flushes
        // it, but make sure the new snapshot is taken with the new theme.
        const root = document.documentElement
        if (root.classList.contains("dark") !== (next === "dark")) {
          root.classList.toggle("dark", next === "dark")
          root.style.colorScheme = next
        }
      },
      { type: "theme" }
    )
  }

  return { mounted, isDark, toggle }
}

/** Theme switch as a menu item, for menus that hold the page's actions on phones. */
export function ThemeMenuItem() {
  const { mounted, isDark, toggle } = useThemeToggle()

  return (
    <DropdownMenuItem disabled={!mounted} onSelect={toggle}>
      {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      {isDark ? "Light theme" : "Dark theme"}
    </DropdownMenuItem>
  )
}

export function ThemeToggle() {
  const { mounted, isDark, toggle } = useThemeToggle()
  const label = !mounted
    ? "Toggle theme"
    : isDark
      ? "Switch to light theme"
      : "Switch to dark theme"

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          disabled={!mounted}
          onClick={toggle}
          className="rounded-full text-muted-foreground hover:text-foreground"
        >
          {!mounted ? (
            <span className="size-4" aria-hidden="true" />
          ) : isDark ? (
            <Sun />
          ) : (
            <Moon />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
