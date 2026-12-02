# Tickets UI spec

Surface: `/tickets`, a per-project ticket board for one person and the agents working for them.
Mode: Operate.
Scanning status at a glance and moving tickets quickly matter more than expression.
This extends mintask's existing look; nothing here introduces a new visual system.

Pass 1 (P1): page, header, board, cards, drag, filters, phone tabs, board states.
Pass 2 (P2): detail sheet, new ticket, project switcher and new project, API keys, Tickets entry button.

## 1. Design system to reuse

- Tokens: `src/app/globals.css` (grayscale oklch, `--radius: 0.7rem`, Geist and Geist Mono, light and `.dark`).
- Surfaces: `surfaceClass` and `surfaceScrollClass` from `src/lib/surface.ts` (14px radius, soft shadow, `ring-black/[0.05]`, dark `ring-white/10`).
- Components: `Button`, `Input`, `Dialog`, `Sheet`, `DropdownMenu` (with `RadioGroup`, `CheckboxItem`, `Label`, `Separator`, `Shortcut`), `Tooltip`, `AlertDialog` from `src/components/ui/`.
- Patterns copied from existing code:
  - Header title `text-[22px] font-semibold tracking-[-0.035em]`, subtitle `mt-1 text-[13px] text-muted-foreground` (`task-app.tsx` `WorkspaceHeader`).
  - Header buttons `variant="ghost"` `h-8 rounded-full px-2.5 text-muted-foreground hover:text-foreground`; icon-only `size="icon"` `rounded-full`.
  - Primary action `h-8 rounded-full px-3.5` default variant, with `Plus` (like "New Task").
  - Section label `text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase` (Ideas list).
  - Toggle chip pattern from `idea-label-picker.tsx`: `opacity-55 hover:opacity-80` at rest, `opacity-100 ring-1 ring-current/20` when selected, `aria-pressed`.
  - Dialog shell from `sync-unfinished.tsx`: `flex w-[min(100%-2rem,440px)] flex-col gap-0 overflow-hidden p-0`, header `px-5 pt-5 pb-3`, footer `border-t px-5 py-3`.
  - Empty state from `EmptyTasks`: `surfaceClass` block, 15px semibold title, 13px muted body, `mt-6` primary button.
  - dnd-kit setup from `subtask-list.tsx`: `PointerSensor` with `distance: 5`, `KeyboardSensor` with `sortableKeyboardCoordinates`.
  - Phone header and gutters from `mobile-app.tsx`: `px-4 pt-3 pb-2`, 17px title, `size="icon"` ghost buttons.
- Phone layout switch: `useMobileLayout()` (`max-width: 859px`). Everything called "phone" below means this hook is true.
- No new primitives and no new dependencies. Two class maps are added (section 3).

## 2. URL state

Query params, written with `router.replace` (no history entry per keystroke):

| Param | Example | Notes |
|---|---|---|
| `project` | `CB` | Missing: last used project from `localStorage`, else first project. |
| `milestone` | `M1a` or `none` | Single value. |
| `kind` | `bug,task` | Comma list. Empty means all kinds. |
| `q` | `login` | Matches ticket id or title, case-insensitive, 150ms debounce before writing to URL. |
| `ticket` | `CB-12` | Open detail sheet. Use `router.push` to open so browser Back closes it. |
| `status` | `in_review` | Phone only, selected tab. Default `in_progress`. |

Milestone filter options are the distinct milestone values in the project, sorted with `localeCompare(..., { numeric: true })`, plus "All milestones" and "No milestone".

## 3. Status and kind colors (muted)

Color lives only in 8px dots and one icon tint.
Text is always `text-foreground` or `text-muted-foreground`.

`STATUS_META` (new map next to the ticket types):

| Status | Label | Dot classes (`size-2 rounded-full shrink-0` plus) |
|---|---|---|
| backlog | Backlog | `border border-dashed border-foreground/40` |
| todo | To do | `border border-foreground/45` |
| in_progress | In progress | `bg-amber-500/75` |
| in_review | In review | `bg-violet-500/70` |
| done | Done | `bg-emerald-500/70` |

`KIND_META` (lucide icons, all `size-3.5`):

| Kind | Label | Icon | Color |
|---|---|---|---|
| milestone | Milestone | `Milestone` | `text-muted-foreground` |
| brief | Brief | `FileText` | `text-muted-foreground` |
| task | Task | `CircleDot` | `text-muted-foreground` |
| bug | Bug | `Bug` | `text-rose-500/80 dark:text-rose-400/80` |

Dots and icons are always paired with a text label or `sr-only` text, so they never carry meaning alone.
The same dots and icons appear in lane headers, menus, filter chips and the detail sheet.

## 4. Page shell and header (P1, switcher in P2)

New route `src/app/tickets/page.tsx`, auth-guarded like `src/app/page.tsx`.
Desktop root: `flex h-full min-h-0 w-full flex-col overflow-hidden px-4 pt-4 pb-4 sm:px-6`.

Desktop wireframe (1280px, the Mac app default width):

```
 [<]  Command Bar v                                [...] [theme] [+ New ticket]
      Tickets · 18 open
 [(s) Search tickets   ] (Milestone v) (Milestone)(Brief)(Task)(Bug)        Clear
 +------------+------------+------------+------------+------------+
 | : BACKLOG 4| o TO DO  6 | * IN PROG 3| * IN REV 2 | * DONE  11 |
 | [card]     | [card]     | [card]     | [card]     | [card]     |
 | [card]     | [card]     |            |            | [card]     |
 +------------+------------+------------+------------+------------+
```

Header row: `mb-4 flex w-full min-w-0 shrink-0 items-start justify-between gap-3`.

- Back: `Button asChild variant="ghost" size="icon"` wrapping `<Link href="/">`, `mt-0.5 rounded-full text-muted-foreground hover:text-foreground`, icon `ChevronLeft`, `aria-label="Back to today"`, Tooltip "Today".
- Title block `min-w-0`:
  - P1: `h1` with the project name, 22px classes above, `truncate`.
  - P2: the `h1` content becomes the project switcher trigger (section 9). Same type size, then `ChevronDown size-4 text-muted-foreground`; trigger classes `-ml-1.5 inline-flex max-w-full items-center gap-1 rounded-lg px-1.5 hover:bg-muted aria-expanded:bg-muted`.
  - Subtitle: `Tickets · {n} open`, where open means status is not done. With no projects: title "Tickets", subtitle "No projects yet."
- Right cluster `flex shrink-0 items-center gap-1`:
  - Overflow: ghost `size="icon"` `rounded-full text-muted-foreground hover:text-foreground`, `Ellipsis`, `aria-label="More"`. Menu `align="end" min-w-44`: "New project" (`Plus`), separator, "API keys" (`KeyRound`). P2 wires the items.
  - `ThemeToggle`, always visible here because this page has no sidebar.
  - New ticket: primary `h-8 rounded-full px-3.5`, `Plus`, label "New ticket", Tooltip "Press N". Hidden when there are no projects.

Filter row, hidden when there are no projects or the project has zero tickets: `mb-3 flex min-w-0 shrink-0 flex-wrap items-center gap-2`.

- Search: wrapper `relative w-[220px]`; `Search size-3.5` at `pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground`; `Input` `h-8 rounded-full pr-3 pl-8 text-[13px]`, `type="search"`, placeholder "Search tickets", `aria-label="Search tickets"`. Esc clears the field, a second Esc blurs it.
- Chip base (milestone trigger and kind chips): `inline-flex h-7 items-center gap-1.5 rounded-full bg-foreground/[0.06] px-2.5 text-[12px] font-medium text-foreground transition-opacity`. At rest `opacity-55 hover:opacity-80`; selected `opacity-100 ring-1 ring-foreground/15`.
- Milestone: `DropdownMenu` whose trigger uses the chip base. Text "Milestone" or "Milestone: M1a", then `ChevronDown size-3`. Content is a `DropdownMenuRadioGroup`.
- Kind chips: four toggle buttons with kind icon and label, `aria-pressed`.
- Clear: only when any filter or search is active, `ml-auto`, `Button variant="ghost" size="xs"` `rounded-full text-muted-foreground hover:text-foreground`, label "Clear".

Page keyboard, as a window listener with the day view's guard (ignore inside `input, textarea, select, [contenteditable='true']`, ignore with Cmd, Ctrl or Alt, ignore while any dialog or sheet is open):

- `n`: open New ticket (P2). A no-op in P1.
- `/`: focus search on desktop, open search on phone.

## 5. Board, desktop (P1)

Board: `no-scrollbar grid min-h-0 flex-1 auto-cols-[minmax(220px,1fr)] grid-flow-col gap-3 overflow-x-auto overscroll-x-contain`.
At 1280px all five lanes fit; below about 1200px the board scrolls sideways inside itself, never the page.

Lane: a `section` with `aria-labelledby` pointing at its heading.

- `flex min-h-0 flex-col rounded-[14px] bg-foreground/[0.03] dark:bg-white/[0.025]`. This is a tint, not a card, so cards inside are not card-in-card.
- Header `group/lane flex shrink-0 items-center gap-2 px-3 pt-3 pb-2`:
  - status dot, then an `h2` with the label in the section label style;
  - count `text-[11px] tabular-nums text-muted-foreground/70`, the number visible under current filters;
  - `ml-auto` add button: `Button variant="ghost" size="icon-xs"` `rounded-full text-muted-foreground hover:text-foreground md:opacity-0 md:group-hover/lane:opacity-100 focus-visible:opacity-100`, `Plus`, `aria-label="New ticket in {Status}"`. Opens New ticket with that status (P2; not rendered in P1).
- List: `role="list"`, `no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-2 pb-2`.
- Empty lane placeholder, which is also a drop target: `rounded-[10px] border border-dashed border-foreground/10 px-3 py-6 text-center text-[12px] text-muted-foreground/80`. Copy in section 12.

## 6. Ticket card (P1)

```
+-----------------------------------+
| (icon) CB-12                  (PR)|
| Fix token refresh on wake from    |
| sleep                             |
| [M1a]               ====--  3/5   |
+-----------------------------------+
```

- Element: the `useSortable` node, a `div` with `role="button"` (dnd-kit default), `tabIndex={0}`, `data-ticket-id`.
- Classes: `group/card relative rounded-[10px] bg-card px-3 py-2.5 text-left shadow-[0_1px_2px_oklch(0_0_0/0.04)] ring-1 ring-black/[0.05] outline-none transition-[box-shadow,opacity] duration-150 hover:ring-black/[0.1] focus-visible:ring-2 focus-visible:ring-ring/50 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)] dark:ring-white/10 dark:hover:ring-white/[0.16]`.
- Row 1 `flex items-center gap-1.5`: kind icon with `sr-only` kind label; id `font-mono text-[11px] tabular-nums text-muted-foreground`; then, when `pr_url` is set, `ml-auto` `GitPullRequest size-3.5 text-muted-foreground` with `sr-only` "Has pull request".
- Title: `mt-1 line-clamp-3 text-[13.5px] leading-snug font-medium tracking-[-0.015em] break-words text-foreground`. In the Done lane use `text-muted-foreground`, no strike-through.
- Footer `mt-2 flex items-center gap-2`, rendered only when there is a milestone value or the card is a milestone with children:
  - Milestone chip: `max-w-[8rem] truncate rounded-full bg-foreground/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground`.
  - Milestone progress (kind milestone, at least one child): `ml-auto flex items-center gap-1.5`; track `relative h-1 w-12 overflow-hidden rounded-full bg-foreground/[0.08] dark:bg-foreground/12`, fill `h-full rounded-full bg-foreground/70`; count `text-[11px] tabular-nums text-muted-foreground` as `3/5`. Track has `role="progressbar"` and `aria-label="3 of 5 children done"`.
- Click or Enter opens the detail sheet (P2). In P1 it does nothing.
- New card: `ring-foreground/20` for 1.2s, then back to rest, and `scrollIntoView({ block: "nearest" })`.

## 7. Drag and drop (P1, desktop only)

- One `DndContext` for the board with `collisionDetection={closestCorners}`; one `SortableContext` per lane with `verticalListSortingStrategy`; each lane is also `useDroppable` so empty lanes accept drops.
- Sensors: `PointerSensor` with `activationConstraint: { distance: 5 }` so a click still opens the card; `KeyboardSensor` with `sortableKeyboardCoordinates` and `keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] }`. Enter opens a card only when no drag is active.
- Across lanes: update status and position. Within a lane: update position. Apply optimistically on drop.
- Visual states:
  - Source card while dragging: `opacity-40`, keeps its slot.
  - `DragOverlay`: card classes plus `scale-[1.02] cursor-grabbing shadow-[0_8px_24px_oklch(0_0_0/0.12)] ring-black/[0.08] dark:shadow-[0_8px_24px_oklch(0_0_0/0.45)]`. No rotation. Drop animation 150ms; `dropAnimation={null}` with reduced motion.
  - Lane under the pointer: `bg-foreground/[0.05] ring-1 ring-foreground/10 dark:bg-white/[0.04]`.
- Failed save: return the card to where it was and show the banner in section 12.
- `accessibility` prop on `DndContext`:
  - `screenReaderInstructions`: "To move a ticket, press Space, use the arrow keys, then press Space again to drop. Press Escape to cancel. Press Enter to open a ticket."
  - `onDragStart`: "Picked up CB-12, {title}. In {Status}, position {i} of {n}."
  - `onDragOver`: "CB-12 is over {Status}, position {i} of {n}."
  - `onDragEnd`: "CB-12 dropped in {Status}, position {i} of {n}."
  - `onDragCancel`: "Move cancelled. CB-12 is back in {Status}."
- After a keyboard drop, focus stays on the moved card.

## 8. Phone layout (P1)

```
 [<] Command Bar v           (s)(f)(...)(+)
 (o To do 6)(* In progress 3)(* In review 2)(..   <- row scrolls on its own
 Filtered: M1a, Bug  Clear
 [card, full width]
 [card, full width]
```

- Root `flex h-full min-h-0 flex-col overflow-hidden`. No tab bar on this page.
- Header `flex shrink-0 items-center gap-1 px-4 pt-3 pb-2`:
  - Back: as desktop.
  - Title: `min-w-0 flex-1 truncate text-[17px] font-semibold tracking-[-0.03em]`; becomes the switcher trigger in P2.
  - Search toggle: ghost `size="icon"` `rounded-full`, `Search`, `aria-pressed`; reveals `Input` `h-9 rounded-full px-3.5` in a `shrink-0 px-4 pb-3` row, as in the day view.
  - Filters: ghost icon, `ListFilter`, `aria-label="Filters"`. When filters are active, add a `size-1.5 rounded-full bg-foreground` dot at `absolute top-1.5 right-1.5` and say "Filters, active" in the label. Menu: label "Milestone" with a radio group, separator, label "Kind" with four `DropdownMenuCheckboxItem`, separator, "Clear filters". Items on this page get `min-h-11`.
  - Overflow `Ellipsis`: New project, API keys, and "Dark mode" or "Light mode" in place of ThemeToggle.
  - New ticket: default variant `size="icon"` `rounded-full`, `Plus`, `aria-label="New ticket"`.
- Status tabs: `role="tablist" aria-label="Status"`, `no-scrollbar flex shrink-0 gap-1 overflow-x-auto px-4 pb-3`.
  - Tab: `relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium whitespace-nowrap transition-colors before:absolute before:inset-x-0 before:-inset-y-1`, so the tap area is 44px tall.
  - Inactive `text-foreground/70 hover:text-foreground`; active `bg-foreground/12 text-foreground` (same as the mobile tab bar), `aria-selected="true"`.
  - Content: status dot, label, count `text-[12px] tabular-nums text-muted-foreground`.
  - Roving tabindex; Left and Right move and select; Home and End jump; the selected tab scrolls into view.
- Filter summary, only when filtered: `px-4 pb-2 text-[12px] text-muted-foreground`, "Filtered: M1a, Bug" then `Button variant="link" size="xs"` "Clear".
- List: `role="tabpanel"`, `no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]`. Same card component at full width.
- No drag on phone. Tap opens the detail sheet, where Status changes the column. Order within a status follows the desktop order.
- The Mac app loads at 1280px and gets the desktop board; if its window is made narrower than 860px it gets this layout, which is fine.

## 9. Project switcher and New project (P2)

Switcher: `DropdownMenuContent align="start" className="min-w-60"`.

- `DropdownMenuLabel` "Projects".
- `DropdownMenuRadioGroup` of projects: name `truncate`, key in `DropdownMenuShortcut` with `font-mono tracking-normal`.
- Separator, then "New project" with `Plus`.
- Choosing a project sets `project`, clears `milestone`, `kind`, `q` and `ticket`, keeps phone `status`, and stores it as last used.

New project: `DialogContent className="w-[min(100%-2rem,420px)] gap-4 rounded-2xl p-5 sm:max-w-[420px] sm:p-6"`.

- Title "New project" in the uppercase muted dialog title style of NotesPad and Sync (`text-[13px] font-medium tracking-[0.04em] text-muted-foreground uppercase`).
- "Name": label `mb-1.5 text-[12.5px] font-medium text-foreground`, `Input h-9`, autofocus, placeholder "Command Bar".
- "Key": `Input h-9 w-28 font-mono tracking-[0.04em] uppercase`, `maxLength={6}`, keeps only A to Z while typing, prefilled from the name's initials until the user edits it. Help `mt-1.5 text-[12px] text-muted-foreground`: "2 to 6 letters. Ticket IDs start with it, like CB-12."
- Validation appears on blur or submit, replacing the help line in `text-destructive`, with `aria-invalid` and `aria-describedby`.
- Footer `flex justify-end gap-2`: "Cancel" ghost `h-8 rounded-full`; "Create project" primary `h-8 rounded-full px-3.5`, disabled while invalid or saving, "Creating…" while saving.
- On success: close and switch to the new project.

## 10. New ticket dialog (P2)

Decision: a dialog, not inline add.
Status, kind and milestone need setting at creation, `n` already means "new" in the day view, and the dialog mirrors NotesPad (⌘I).

```
+--------------------------------------------------------+
| NEW TICKET · CB                                         |
| Ticket title                                            |
|                                                         |
| (o To do v) (Task v) (Milestone ___) (Parent v)         |
|--------------------------------------------------------|
| Return to create · ⌘Return to open    [Cancel] [Create] |
+--------------------------------------------------------+
```

- `DialogContent className="w-[min(100%-2rem,540px)] gap-3 rounded-2xl p-5 sm:max-w-[540px] sm:p-6"`.
- Title `NEW TICKET · {KEY}` in the uppercase muted style.
- Title field: auto-growing `textarea` (set height from `scrollHeight` on input) `min-h-[56px] w-full resize-none bg-transparent text-[17px] leading-relaxed tracking-[-0.02em] outline-none placeholder:text-muted-foreground/50`, placeholder "Ticket title", autofocus, `aria-label="Title"`.
- Property row `flex flex-wrap gap-1.5`. Each is a chip trigger: `inline-flex h-7 items-center gap-1.5 rounded-full bg-foreground/[0.06] px-2.5 text-[12px] font-medium opacity-80 hover:opacity-100 aria-expanded:opacity-100`.
  - Status: dot plus label; default is the lane whose "+" was used, else To do.
  - Kind: icon plus label; default Task.
  - Milestone: an `input` inside the chip, `w-16 bg-transparent font-medium outline-none`, placeholder "Milestone", prefilled from the active milestone filter.
  - Parent: only when kind is not milestone; menu of milestone tickets ("CB-3 Auth rework") and "No parent".
- Footer `flex items-center gap-2 border-t pt-3`: hint `text-[11px] text-muted-foreground` "Return to create · ⌘Return to create and open" (hidden on phone); `ml-auto` "Cancel" ghost and "Create ticket" primary, both `h-8 rounded-full`.
- Enter creates, Shift+Enter adds a line, ⌘Enter or Ctrl+Enter creates and opens the sheet. Empty title disables Create.
- On success: close, highlight the new card (section 6), focus it. On error, stay open with the error line above the footer.

## 11. Ticket detail sheet (P2)

Desktop: `Sheet side="right"`, `SheetContent className="gap-0 p-0 data-[side=right]:w-[min(560px,100%)] data-[side=right]:sm:max-w-[560px]"`.
Phone: `side="bottom"`, `className="h-[92dvh] gap-0 rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)]"`, the Ideas sheet pattern.
Open state is the `ticket` param.

```
+-----------------------------------------------------+
| (icon) CB-12 · in CB-3                 Saved (...) (x)|
| Fix token refresh on wake from sleep                 |
|                                                      |
| Status     (* In progress v)                         |
| Kind       (Bug v)                                   |
| Milestone  [M1a                 ]                    |
| Parent     (CB-3 Auth rework v)                      |
| Brief      [docs/briefs/auth.md       ] (copy)       |
| PR         [https://github.com/.../42 ] (open)       |
| ---------------------------------------------------- |
| DESCRIPTION                                          |
| Short body text...                                   |
| ---------------------------------------------------- |
| CHILDREN 3/5  ====--   (milestone only)              |
| NOTES                                                |
| | (bot claude-dev) · 2h ago                          |
| | Opened PR, tests green.                            |
| | You · Yesterday                                    |
| | Moving to review after the lint fix.               |
|------------------------------------------------------|
| [Add a note…                                   ] (^) |
+-----------------------------------------------------+
```

Structure: scroll body `no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-5 pb-6` (phone `px-4`), with the note footer outside it.

- `SheetTitle className="sr-only"` "Ticket CB-12"; `SheetDescription className="sr-only"` "Edit details and add notes."
- Top row `flex items-center gap-1.5 pr-20 text-[12px] text-muted-foreground`: kind icon, `font-mono` id, and with a parent " · in " plus a link-style button with the parent id that opens it in this sheet. Then `ml-auto` save status, and a ghost `size="icon-sm"` `rounded-full` `Ellipsis` menu: "Copy ID" (`Copy`), "Copy link" (`Link`), separator, "Delete ticket" (`Trash2`, `variant="destructive"`). Delete opens an `AlertDialog`: title "Delete CB-12?", description "Its notes are deleted too. Child tickets stay and lose their parent. This can't be undone.", "Cancel" and destructive "Delete". On success the sheet closes and the card leaves the board; on failure the card stays and the banner in section 12 shows. The built-in close button stays at `top-3 right-3`.
- Title: auto-growing `textarea`, `mt-2 -mx-1.5 w-full resize-none rounded-md bg-transparent px-1.5 text-[20px] leading-snug font-semibold tracking-[-0.03em] outline-none hover:bg-muted/60 focus-visible:bg-transparent focus-visible:ring-3 focus-visible:ring-ring/50`. Enter commits (no newlines); an empty title reverts.
- Properties: `mt-5 grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-3 gap-y-1`; label cells `text-[12.5px] text-muted-foreground`.
  - Status, Kind, Parent: `Button variant="ghost" size="sm"` `-ml-2 h-7 justify-start gap-1.5 rounded-md px-2 text-[13px] font-normal text-foreground` showing dot or icon plus label, opening a `DropdownMenuRadioGroup`. Parent is hidden for milestones; options are milestone tickets plus "No parent".
  - Milestone, Brief, PR: `Input` with `-ml-2 h-7 rounded-md border-transparent bg-transparent px-2 text-[13px] shadow-none hover:bg-muted/60 focus-visible:border-ring dark:bg-transparent`. Brief adds `font-mono text-[12.5px]`. Placeholders "None", "path/to/brief.md", "Paste a pull request URL".
  - Brief trailing: ghost `icon-xs` `Copy`, `aria-label="Copy brief path"`, shows `Check` for 1.5s.
  - PR trailing: ghost `icon-xs` `Button asChild` around `<a target="_blank" rel="noreferrer">`, `ArrowUpRight`, `aria-label="Open pull request in a new tab"`. Only for valid http(s) URLs.
- Description: `Separator className="my-5"`, label "Description", then auto-growing `textarea` `mt-2 -mx-1.5 min-h-[72px] w-full resize-none rounded-md bg-transparent px-1.5 text-[14px] leading-relaxed tracking-[-0.01em] outline-none hover:bg-muted/60 placeholder:text-muted-foreground/60`, placeholder "Add a description…". The body is Markdown.
  At rest it renders with `react-markdown` (no raw HTML, no plugins) in a wrapper `text-[14px] leading-relaxed tracking-[-0.01em] text-foreground` with element styles: `p` `my-2`, `h1-h3` `mt-4 mb-1.5 text-[15px] font-semibold`, `ul` `my-2 list-disc pl-5`, `ol` `my-2 list-decimal pl-5`, `li` `my-0.5`, `code` `rounded bg-foreground/[0.06] px-1 py-0.5 font-mono text-[12.5px]`, `pre` `my-2 overflow-x-auto rounded-lg bg-foreground/[0.04] p-3 font-mono text-[12.5px]`, `a` `underline underline-offset-2 decoration-foreground/30 hover:decoration-foreground` opening in a new tab with `rel="noreferrer"` (only http, https and mailto links are kept), `blockquote` `border-l-2 border-border pl-3 text-muted-foreground`.
  Clicking the rendered body (not a link), or pressing Enter when it is focused, swaps it for the textarea with the raw Markdown; blur or ⌘Enter saves and swaps back.
  Empty body shows the placeholder "Add a description…" as a muted button that opens the textarea.
- Children (milestones only): label "Children" with `3/5` in `tabular-nums` and the card's progress bar at `w-20`. Rows `flex items-center gap-2 rounded-md px-1.5 py-1.5 hover:bg-muted/60`: status dot, `font-mono text-[11px]` id, `truncate text-[13px]` title. Clicking opens that child here. None: "No children yet."
- Notes: `Separator className="my-5"`, label "Notes", then an `ol` with a rail like the sub-task list (`absolute inset-y-0 left-[5px] w-px bg-border/70`); items `relative pb-4 pl-5`.
  - Meta `flex items-center gap-1.5 text-[11px] text-muted-foreground`. Author `me` shows "You" as `text-[12px] font-medium text-foreground`. Any other author shows an agent chip `inline-flex items-center gap-1 rounded-full bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground` with `Bot size-3` and `sr-only` "Agent". Then " · " and the relative time in `<time dateTime title>` with the full date.
  - Text `mt-1 text-[13.5px] leading-relaxed tracking-[-0.01em] break-words whitespace-pre-wrap text-foreground`.
  - Oldest first, newest last, next to the input. Empty: `text-[13px] text-muted-foreground` "No notes yet."
- Note footer `flex shrink-0 items-end gap-2 border-t px-6 py-3` (phone `px-4`):
  - Auto-growing `textarea` up to 5 lines, `min-h-9 flex-1 resize-none rounded-[10px] border border-input bg-transparent px-3 py-2 text-[13.5px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30`, placeholder "Add a note…", `aria-label="Add a note"`.
  - Send: default variant `size="icon"` `rounded-full`, `ArrowUp`, `aria-label="Add note"`, disabled when empty or sending.
  - Enter sends, Shift+Enter adds a line. The note appears at the bottom, the body scrolls to it, focus stays in the input.
- Saving: fields save on commit (blur, Enter, menu choice). Save status `text-[11px]`: "Saving…" muted, then "Saved" muted fading after 1.5s; on failure `text-destructive` "Not saved" plus `Button variant="link" size="xs"` "Retry". The field keeps the typed value.
- Relative time: "Just now", "5m ago", "2h ago", "Yesterday", then "Nov 3", with the year when not this year.

Focus and keyboard:

- `onOpenAutoFocus`: prevent default and focus the scroll body (`tabIndex={-1}`), so no field enters editing by accident.
- Tab order: parent link, overflow menu, close, title, Status, Kind, Milestone, Parent, Brief and copy, PR and open, Description, child rows, note input, Send.
- Esc: in a text field with changes, the first Esc reverts and blurs it (`onEscapeKeyDown` calls `preventDefault`); otherwise Esc closes the sheet. Open menus close first, as Radix already does.
- `onCloseAutoFocus`: prevent default and focus the card with the matching `data-ticket-id`.

## 12. States and copy

Board (P1):

| State | Desktop | Phone |
|---|---|---|
| Loading | Title as `h-6 w-40 animate-pulse rounded-md bg-foreground/[0.06]`. Five lanes, each with 3 skeleton cards (`h-[72px]`, `h-[88px]`, `h-16`; `animate-pulse rounded-[10px] bg-card/60 ring-1 ring-black/[0.04] dark:ring-white/[0.06]`). Filter row hidden. Board has `aria-busy="true"`. | 3 pill skeletons `h-9 w-24 rounded-full`, then 4 skeleton cards. |
| Error | `surfaceClass` block filling the board, centered, `role="alert"`: title `text-[15px] font-semibold` "Couldn't load tickets", body `text-[13px] text-muted-foreground` "Check your connection and try again.", `Button variant="outline"` `mt-6 h-8 rounded-full px-3.5` with `RotateCw`, "Try again". | Same block in the list area. |
| No projects | `EmptyTasks`-style block: title "Start your first project", body "A project groups tickets under a short key, like CB for CB-12.", primary "New project" (dialog in P2). | Same. |
| Project with no tickets | Lanes render. To do placeholder: "No tickets yet. Press N to add one." Other lanes: "Empty". | Empty block: "No tickets yet", body "Tickets you and your agents create show up here.", primary "New ticket". |
| Lane empty | "Empty" | "Nothing in {Status}." |
| Filters match nothing | Lanes show "No matches". Above the board, `mb-3 text-[13px] text-muted-foreground`: "No tickets match these filters." plus link button "Clear filters". | "No tickets in {Status} match these filters." plus "Clear filters". |
| Move failed | Banner above the board, `role="alert"`, `mb-3 flex items-center gap-2 rounded-[10px] bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive`: "Couldn't move CB-12. It's back where it was." with ghost `icon-xs` `X`, `aria-label="Dismiss"`. Auto-dismiss after 6s. | Not applicable. |

Detail sheet (P2):

- Loading: id bar `h-3 w-16`, title bar `h-6 w-3/4`, six property rows `h-7`, body block `h-20`, all `animate-pulse rounded-md bg-foreground/[0.06]`.
- Error: centered "Couldn't load CB-12." and outline "Try again".
- Not found: "CB-99 isn't in this project." and outline "Close".
- Note failed: under the input, `text-[12px] text-destructive` "Couldn't add the note. Try again." The text stays in the input.

Other errors, all `text-[12px] text-destructive`: "Couldn't create the ticket. Try again.", "Couldn't create the project. Try again.", "Use 2 to 6 letters, A to Z.", "{KEY} is already used by another project."

## 13. API keys dialog (P2)

Opened from the overflow menu.
`DialogContent className="flex max-h-[min(85dvh,640px)] w-[min(100%-2rem,520px)] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[520px]"`.

```
+---------------------------------------------------+
| API KEYS                                           |
| Keys let agents read and update your tickets.      |
| Each key acts as you.                              |
| [Key name, e.g. claude-dev           ] [Create key]|
|---------------------------------------------------|
| claude-dev                                [Revoke] |
| mt_Ab12C… · Last used 2h ago · Created Nov 3       |
| ci-bot                                    [Revoke] |
| mt_Zq9Lk… · Never used · Created Oct 28            |
+---------------------------------------------------+
```

- Header `px-5 pt-5 pb-4`: title in the uppercase muted style; `DialogDescription className="mt-1 text-[12.5px]"`: "Keys let agents read and update your tickets. Each key acts as you."
- Create row `mt-4 flex gap-2`: `Input h-8 flex-1 font-mono text-[13px]`, placeholder "Key name, e.g. claude-dev", `aria-label="Key name"`; primary `h-8 rounded-full px-3.5` "Create key", disabled when empty, "Creating…" while saving. Enter submits.
- Shown-once panel, replacing the create row after success:
  - `mt-4 rounded-[10px] bg-foreground/[0.04] p-3 ring-1 ring-foreground/10`, `role="status"`.
  - `text-[12.5px] font-medium text-foreground`: "New key for claude-dev".
  - Key box `mt-2 flex items-center gap-2 rounded-lg bg-card px-2.5 py-2 ring-1 ring-black/[0.05] dark:ring-white/10`; key `min-w-0 flex-1 font-mono text-[12.5px] break-all select-all`; `Button variant="outline" size="sm"` `rounded-full` "Copy" with `Copy`, then "Copied" with `Check` for 2s. Focus moves to Copy when the panel appears.
  - Note `mt-2 flex items-start gap-1.5 text-[12px] text-foreground` with `TriangleAlert size-3.5 mt-px text-muted-foreground`: "Copy this key now. You won't be able to see it again."
  - "Done": ghost `size="sm"` `rounded-full`, right-aligned, brings back the create row.
- List `no-scrollbar min-h-0 flex-1 overflow-y-auto border-t`, `ul divide-y divide-border/70`, rows `flex items-start gap-3 px-5 py-3`:
  - Name `truncate text-[14px] font-medium tracking-[-0.015em]`.
  - Meta `mt-0.5 flex flex-wrap gap-x-1.5 text-[11.5px] text-muted-foreground`: `font-mono` prefix ("mt_Ab12C…"), "Last used 2h ago" or "Never used", "Created Nov 3", joined by " · ".
  - Revoke: `Button variant="ghost" size="xs"` `ml-auto rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive`, `aria-label="Revoke claude-dev"`.
- Revoke confirm, an `AlertDialog` like "Delete this task?": title "Revoke claude-dev?", description "Anything using this key stops working right away. This can't be undone.", "Cancel" and destructive "Revoke". The row disappears on success.
- States: loading is 3 rows of `h-4 w-32` and `h-3 w-56` pulse bars; error "Couldn't load your keys." with outline "Try again"; empty `px-5 py-8 text-center text-[13px] text-muted-foreground` "No keys yet. Create one to let an agent work on your tickets."; create failed "Couldn't create the key. Try again."; revoke failed puts "Couldn't revoke claude-dev. Try again." in that row's meta line in `text-destructive`.
- Closing while the key is shown discards it; the note already warns about this.

## 14. Tickets entry button (P2)

- `WorkspaceHeader` in `src/components/task-app.tsx`, both branches, directly after Ideas:
  - Workspace branch: `Button asChild variant="ghost"` around `<Link href="/tickets">`, classes identical to Ideas (`h-8 rounded-full px-2.5 text-muted-foreground hover:text-foreground`), icon `SquareKanban`, label `<span className="hidden min-[420px]:inline">Tickets</span>`, `aria-label="Tickets"`, Tooltip "Tickets".
  - No-workspace branch: icon-only `size="icon"` `rounded-full`, like its Ideas neighbour.
- Phone header in `src/components/mobile-app.tsx`: ghost `size="icon"` `rounded-full text-muted-foreground hover:text-foreground` link, `SquareKanban`, `aria-label="Tickets"`, placed before Search.

## 15. Motion

- Only existing motion: Radix sheet and dialog enter and exit, dropdown zoom, 150ms color and opacity transitions on hover.
- Drag overlay lift and 150ms drop animation, both off with `prefers-reduced-motion: reduce`.
- Skeletons `animate-pulse motion-reduce:animate-none`.
- The new-card highlight changes ring color only.

## 16. Dark mode and contrast

- Every surface uses tokens or the listed `dark:` pairs; no hard-coded white or black text.
- Lane tint `dark:bg-white/[0.025]` on `--background` (0.16) stays clearly darker than cards on `--card` (0.22).
- Status dots keep the same classes in both themes; they always sit next to a text label.
- Verify 4.5:1 in both themes for: `text-muted-foreground` on `bg-card`, on the lane tint, and on `bg-foreground/[0.06]` chips; `text-destructive` on `bg-destructive/10`. Chips at rest use `opacity-55`, so their text must not be the only place a filter's state is shown; `aria-pressed` and the selected ring carry it.

## 17. Acceptance checks

Screenshots at 1280x840 (Mac app size), 1024x768 and 390x844, each in light and dark, unless noted.

Pass 1:

1. `/tickets` at 1280px shows five lanes in the order Backlog, To do, In progress, In review, Done, with no horizontal scroll.
2. At 1024px the board scrolls sideways inside its area; header and filters stay put; the page has no horizontal scrollbar.
3. Title is 22px semibold and subtitle 13px muted, matching the day view header side by side.
4. Header buttons are 32px tall and fully rounded; the back button goes to `/`.
5. Lane headers show dot, 11px uppercase label and count; the lane "+" shows only on lane hover or focus at desktop widths (P2 renders it).
6. Dots: Backlog dashed hollow, To do solid hollow, In progress amber, In review violet, Done green, all muted; no colored text except the bug icon and errors.
7. A card shows kind icon, mono id and title, plus milestone chip, PR icon and milestone progress `done/total` when they apply.
8. A 200-character title clamps to 3 lines; a 60-character unbroken word wraps inside the card.
9. Done cards show muted titles without strike-through.
10. Card hover darkens its ring; keyboard focus shows a visible 2px ring.
11. Dragging shows a lifted overlay, a faded origin slot and a tinted target lane; after dropping in another lane, a reload keeps the new status.
12. Reordering within a lane survives a reload.
13. Keyboard: focus a card, Space, Right Arrow, Space moves it one lane right; Escape mid-drag restores it; a screen reader announces pick up, position and drop.
14. A single click on a card never starts a drag.
15. Search filters by id and title, writes `q=` to the URL, and survives reload.
16. Milestone and kind filters write `milestone=` and `kind=`, chips show rest and selected looks, and "Clear" removes all filters.
17. Filters matching nothing show "No tickets match these filters." and lanes show "No matches".
18. Loading shows skeleton lanes; a forced API error shows "Couldn't load tickets" and "Try again" works.
19. No projects shows "Start your first project"; an empty project shows "No tickets yet. Press N to add one." in To do.
20. A failed move restores the card and shows the red banner, which closes on X or after 6 seconds.
21. At 390px: 16px gutters, status tabs instead of lanes, the tab row scrolls on its own, no page horizontal scroll.
22. At 390px the active tab has the `bg-foreground/12` pill and each tab's tap area is at least 44px tall.
23. At 390px cards cannot be dragged, and each tab shows only its status.
24. `/` focuses search on desktop and opens search on phone.

Pass 2:

25. The day view shows "Tickets" right after "Ideas" with identical styling, icon-only below 420px; the phone header has a Tickets icon before Search.
26. Clicking the project name opens the switcher; picking another project updates the URL and clears filters.
27. New project keeps only letters, caps at 6, and shows "Use 2 to 6 letters, A to Z." for a single letter.
28. `n` on the board opens New ticket with the title focused; `n` typed into search does not.
29. A lane "+" opens New ticket with that status chosen; Enter creates it and the new card highlights in that lane.
30. ⌘Enter in New ticket creates the ticket and opens its sheet.
31. Clicking a card opens a 560px sheet from the right on desktop and a 92% height sheet from the bottom on phone; the URL gains `ticket=`.
32. Browser Back and Esc both close the sheet, and focus returns to the card.
33. Esc while editing the title reverts it without closing the sheet.
34. Changing Status in the sheet moves the card to that lane or tab.
35. The PR button opens a new tab; the Brief copy button copies and shows a check.
36. Notes show "You" for the owner and a mono chip with a bot icon for agent keys, newest last.
37. Enter adds a note and keeps focus in the input; Shift+Enter adds a line break.
38. A failed save shows "Not saved" with "Retry" and keeps the typed value.
39. A milestone shows Children with `done/total` and a bar; clicking a child opens it.
40. A new API key is shown once with Copy and "Copy this key now. You won't be able to see it again."; after Done or reopening, only the prefix like `mt_Ab12C…` shows.
41. Revoke asks "Revoke claude-dev?" and the row disappears after confirming.
42. The API keys dialog shows loading, empty and error states with the copy above.
43. Every dialog and the sheet fit at 390px with no horizontal scroll, in light and dark.
44. Every control in the sheet and dialogs is reachable by Tab in the listed order with a visible focus ring.
45. A body with a heading, a list, inline code and a link renders as Markdown in the sheet; the link opens in a new tab; clicking the body shows the raw text for editing.
46. Deleting a ticket from the sheet asks for confirmation, closes the sheet and removes the card; its children stay and show no parent.

## 18. Owner decisions (2026-12-02)

- The ticket body renders Markdown with `react-markdown` (section 11).
- Tickets can be deleted from the detail sheet (section 11) and through the API.
- A project key is permanent once created.
