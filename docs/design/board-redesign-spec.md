# Tickets board redesign spec

Status: ready to build, 2026-12-03.
Supersedes the header, filter row, board, card, phone header and URL-state parts (sections 2 to 8) of `docs/design/tickets-ui-spec.md`.
Everything not mentioned here (detail sheet body, notes, API keys dialog, project dialogs, move-failed banner) stays as built.

Reference: the owner's screenshots of a "Creative Sprint Board" (Board view, Table view with a status chip, phone width with the Filters menu open).
We copy its structure and rhythm, not its people features: there are no assignees, avatars or avatar stacks anywhere.

## 0. Surface, mode and how to build it

- Surface: `/tickets`, the single-user ticket board that people and agents (through the CLI and API) both write to.
- Mode: Operate.
  Scan speed, a stable layout and the ticket key (`CB-12`) staying visible matter more than decoration.
- Look: same neutral Geist world as today (`src/app/globals.css`), with the reference's bigger bold title, white cards that float on the grey page without column backgrounds, 12px-radius toolbar controls, and small colored dots as the only color.
- Stack: Next.js 16.4.6, Tailwind 4, shadcn on `radix-ui`, lucide icons, dnd-kit.
  No new npm dependency.
  One new shadcn primitive: `src/components/ui/popover.tsx` (run `npx shadcn add popover`; it uses the existing `radix-ui` package).

Suggested developer briefs, in order (each about 6 files):

1. **Brief A, foundations, card and board**: sections 1, 2, 3, 4, 5, 6, 7, 8, 12 (board parts).
2. **Brief B, List, Table and phone**: sections 9, 10, 11, 12 (list and table parts).
3. **Brief C, priority and due date controls**: section 13.

Brief C only depends on section 3 (meta and helpers) from Brief A.

## 1. Design system to reuse

| Thing | Where | Use |
|---|---|---|
| Tokens | `src/app/globals.css` | `bg-background` (page, grey), `bg-card` (cards, white), `text-foreground`, `text-muted-foreground`, `border-border`, `ring-ring`, `bg-primary`. |
| Surface | `src/lib/surface.ts` | `surfaceClass` for the List and Table containers and state blocks. |
| Buttons | `src/components/ui/button.tsx` | `default` (primary pill), `ghost`, `outline`; sizes `icon-sm` (28px), `icon` (32px). |
| Menus | `src/components/ui/dropdown-menu.tsx` | Filters menu, column kebab, priority picker. `DropdownMenuCheckboxItem` already draws its check on the right, as in the reference. |
| Input | `src/components/ui/input.tsx` | Search. |
| Status and kind meta | `src/components/tickets/ticket-meta.tsx` | Extend; see section 3. |
| Dates | `src/lib/dates.ts` | `todayKey`, `parseDateKey`, `addDaysToKey`, `getMonthGrid`, `formatMonthYear`, `WEEKDAYS` for due-date logic and the calendar. |
| Calendar look | `src/components/month-calendar.tsx` | Copy its day-button styling for the due-date picker (do not reuse the component, it is tied to workspaces). |
| States | `src/components/tickets/ticket-states.tsx` | `StateBlock`, `LoadError`, `NoProjects`, `NoMatches`, `MoveFailedBanner`. |

Radius family for this surface: cards and toolbar controls 12px (`rounded-[12px]`), tab pills inside the track 9px, containers 14px (`surfaceClass`), dots and the primary button fully round.

## 2. URL state

All writes use `router.replace` except opening a ticket (`router.push`, unchanged).
Owner: `src/components/tickets/use-ticket-params.ts`.

| Param | Example | Notes |
|---|---|---|
| `project` | `CB` | Unchanged. |
| `view` | `list`, `table` | New. Missing or unknown means `board`. Write `null` for board so the default URL stays clean. |
| `status` | `in_progress,in_review` | **Changed meaning**: now the status filter, comma list, all views. Empty means all statuses. |
| `priority` | `high,none` | New. Comma list of `high`, `medium`, `low`, `none` (`none` = no priority set). |
| `kind` | `bug,task` | Unchanged. |
| `milestone` | `M1a` or `none` | Unchanged. |
| `q` | `login` | Unchanged, 150ms debounce. Also matches the description text now (case-insensitive substring of `body`). |
| `lane` | `in_review` | **Renamed** from the old phone-only `status`. Phone Board view only, selected lane tab, default `in_progress`. |
| `sort` | `due`, `-priority` | New. Table view only. Keys: `key`, `status`, `priority`, `due`, `progress`. A leading `-` reverses. Missing means board order. |
| `ticket` | `CB-12` | Unchanged. |

Filter logic: values inside one facet are OR, facets are AND, search is AND with everything.
`filtersActive` becomes true when any of `status`, `priority`, `kind`, `milestone`, `q` is set.
"Clear" removes those five and leaves `view`, `sort`, `lane`, `project` alone.

## 3. Color map, meta and helpers

Owner: `src/components/tickets/ticket-meta.tsx` (UI), `src/lib/tickets/due.ts` (new, pure), `src/lib/tickets/excerpt.ts` (new, pure).
If the data developer has not already exported them, add `TICKET_PRIORITIES = ["high", "medium", "low"] as const`, `TicketPriority` and `PRIORITY_LABELS` to `src/lib/tickets/status.ts`.

Color still lives only in 8px dots, the progress ring when complete, the bug icon tint, and due-date text when overdue or due today.
Every dot sits next to a text label or `sr-only` text.

### Status dots (replace `STATUS_META.dotClassName`)

All dots: `size-2 shrink-0 rounded-full` plus:

| Status | Label | Light | Dark |
|---|---|---|---|
| backlog | Backlog | `bg-zinc-400` | `dark:bg-zinc-500` |
| todo | Todo | `bg-sky-500` | `dark:bg-sky-400` |
| in_progress | In progress | `bg-violet-500` | `dark:bg-violet-400` |
| in_review | In review | `bg-amber-500` | `dark:bg-amber-400` |
| done | Done | `bg-emerald-500` | `dark:bg-emerald-400` |

Note the swap: in progress becomes violet and in review becomes amber, per the owner.
Label for todo changes from "To do" to "Todo" to match `STATUS_LABELS`.

### Priority (new `PRIORITY_META`, `PriorityDot`, `PriorityLabel`)

| Priority | Label | Menu label | Dot light | Dot dark | Sort rank |
|---|---|---|---|---|---|
| high | High | High priority | `bg-red-500` | `dark:bg-red-400` | 0 |
| medium | Medium | Medium priority | `bg-amber-500` | `dark:bg-amber-400` | 1 |
| low | Low | Low priority | `bg-zinc-400` | `dark:bg-zinc-500` | 2 |
| null | No priority | No priority | `border border-dashed border-foreground/35` | same | 3 |

`PriorityLabel`: `inline-flex items-center gap-1.5 text-[12px] text-foreground/80`, dot then label.
On cards and list rows a null priority renders nothing.
In the Table it renders a muted dash: the character `–` (en dash) in `text-muted-foreground/60`, with `sr-only` "No priority".

### Due date (`src/lib/tickets/due.ts`, new `DueDateLabel` in ticket-meta)

`dueState(due_date, status, today = todayKey())` returns:

- `null` when `due_date` is null.
- `"done"` when status is `done` (never alarming once finished).
- `"overdue"` when `due_date < today`.
- `"today"` when equal.
- `"tomorrow"` when `due_date === addDaysToKey(today, 1)`.
- `"later"` otherwise.

Compare `YYYY-MM-DD` strings only; never build UTC dates from them.

`formatDue(due_date, today)`:

- `"Today"`, `"Tomorrow"`, `"Yesterday"` for those three days.
- Otherwise `Sep 04` (`month: "short", day: "2-digit"`, `en-US`), plus `, 2027` when the year differs from today's.

`DueDateLabel` (`inline-flex items-center gap-1 text-[12px] tabular-nums`): `CalendarDays` icon `size-3.5` then the text.

| State | Text and icon color | Extra |
|---|---|---|
| later, done | `text-muted-foreground` | none |
| tomorrow | `text-muted-foreground` | none |
| today | `text-amber-700 dark:text-amber-400`, `font-medium` | `sr-only` ", due today" |
| overdue | `text-red-600 dark:text-red-400`, `font-medium` | `sr-only` ", overdue"; `title` attribute "Overdue by N days" |

Contrast: red-600 on white card 4.8:1, amber-700 on white 5.0:1, red-400 and amber-400 on the dark card above 5.5:1, all AA.

### Progress ring (new `ProgressRing` in ticket-meta)

Only for `kind === "milestone"` with `progress.total > 0`.
Non-milestone cards show nothing in that slot.

- SVG `size-4` (16px), `viewBox="0 0 16 16"`, circle `r=6.5`, `strokeWidth=2`, rotated `-90deg`, `strokeLinecap="round"`.
- Track `stroke-foreground/12`; arc `stroke-foreground/70`; when `done === total` the arc is `stroke-emerald-500 dark:stroke-emerald-400`.
- 0 done draws the track only.
- Followed by the percent, `Math.round(done / total * 100)` + `%`, `text-[11.5px] tabular-nums text-muted-foreground`, `gap-1.5`.
- Wrapper: `role="img"` with `aria-label="3 of 5 children done"`.

### Excerpt (`src/lib/tickets/excerpt.ts`)

`plainExcerpt(body, max = 180)`: strips Markdown (headings, list and quote markers, code fences and inline code ticks, emphasis marks, images, `[text](url)` to `text`, HTML tags), collapses whitespace, trims, cuts at `max` on a word boundary with `…`.
Returns `null` for empty results.
Memoize per ticket `updated_at` in the board model so it is not recomputed on every render.

## 4. Page shell and header (desktop, 860px and up)

Owner: `src/components/tickets/tickets-desktop.tsx`, title size in `src/components/tickets/project-switcher.tsx`.

- Page wrapper: `px-6 pt-5 pb-4`, column flex, unchanged otherwise.
- Header: `mb-5 flex items-start justify-between gap-4`.
- Left: the existing back button (`ChevronLeft`, ghost `icon`, tooltip "Today") then the title block.
  - Title (plain `h1` and `ProjectSwitcher` desktop branch): `text-[26px] leading-[1.15] font-bold tracking-[-0.04em] text-foreground`.
    Back button gets `mt-1` so it centers on the title's first line.
  - Subtitle: `mt-1 text-[13.5px] text-muted-foreground`.
    Copy when ready: `{open} open`, plus ` · {n} overdue` when n > 0 (open = not done; overdue = `dueState === "overdue"`).
    Other phases keep today's copy ("Tickets", "No projects yet.").
- Right: `flex items-center gap-1.5`, in this order:
  1. More menu (ghost `icon`, `Ellipsis`, unchanged items: New project, API keys).
  2. `ThemeToggle` (unchanged).
  3. Primary button: `Button` default, `h-9 rounded-full pl-3 pr-4 gap-1.5 text-[13.5px] font-medium`, icon `CirclePlus` `size-4`, label "New ticket", tooltip "Press N".
     Keep "New ticket" rather than the reference's "Add": it says what gets added.
- No avatar stack, no invite button.

## 5. Toolbar (desktop)

Owner: new `src/components/tickets/ticket-toolbar.tsx`; it replaces `TicketFilterRow` in `ticket-filters.tsx` (keep `MilestoneRadioGroup`, `milestoneLabel`, `filterSummary` there, and extend `filterSummary` with status and priority).

Row: `mb-4 flex min-w-0 shrink-0 flex-wrap items-center gap-2`.
Left: view tabs.
Right group: `ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2`, in this order: active filter chips, Clear, search, Filters.
When the row is too narrow the right group wraps under the tabs; nothing scrolls sideways.

Visibility: view tabs render whenever `phase !== "no-projects"`.
Chips, Clear, search and Filters render only when `phase === "ready" && !projectEmpty` (as today).

### 5.1 View tabs

- Track: `inline-flex h-9 items-center gap-0.5 rounded-[12px] bg-foreground/[0.05] p-1 dark:bg-white/[0.06]`, `role="tablist"`, `aria-label="View"`.
- Tab: `h-7 rounded-[9px] px-3.5 text-[13px] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/50`, `role="tab"`, `aria-selected`, `aria-controls="tickets-view-panel"`, roving `tabIndex`.
  - Selected: `bg-card text-foreground shadow-[0_1px_2px_oklch(0_0_0/0.08)] ring-1 ring-black/[0.04] dark:bg-white/[0.11] dark:ring-white/10 dark:shadow-none`.
  - Not selected: `text-muted-foreground hover:text-foreground`.
- Labels: "Board", "List", "Table". Text only.
- Keys: Left and Right move and activate (wrapping), Home and End jump.
- The view region below gets `id="tickets-view-panel"`, `role="tabpanel"`, `aria-labelledby` the selected tab.
- Switching writes `view` and resets the panel's scroll to top. No transition between views.

### 5.2 Search

- Wrapper `relative w-[240px]`; `Search` icon `size-4` at `left-3`, `text-muted-foreground`.
- `Input` `type="search"`, `h-9 rounded-[12px] bg-card pl-9 pr-3 text-[13px] shadow-[0_1px_2px_oklch(0_0_0/0.04)]`, placeholder "Search tickets", `aria-label="Search tickets"`.
- Keeps `searchRef`, the `/` shortcut, and Escape behavior (clear, then blur).

### 5.3 Filters button and menu

Trigger: `Button variant="outline"`, `h-9 rounded-[12px] bg-card px-3 gap-2 text-[13px] font-medium`, icon `ListFilter` `size-4`, label "Filters".
When menu filters (status, priority, kind, milestone) are set, append a count badge: `inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground px-1 text-[11px] font-semibold text-background tabular-nums`, and the trigger's `aria-label` becomes "Filters, 2 active".

Menu: `DropdownMenuContent align="end" sideOffset={6} className="w-60 max-h-[min(70dvh,34rem)]"`.
Picking an item never closes the menu (`onSelect={e => e.preventDefault()}`), as the phone menu already does.

Sections, each with a `DropdownMenuLabel` (`text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground`):

1. **Status**: 5 `DropdownMenuCheckboxItem`, `StatusDot` then label, board order.
2. Separator, **Priority**: High priority, Medium priority, Low priority, No priority, each with its dot.
3. Separator, **Kind**: 4 checkbox items with `KindIcon`, as today.
4. Separator, **Milestone**: desktop uses a `DropdownMenuSub`; trigger shows "Milestone" and, right-aligned in `text-muted-foreground`, the current value or "All"; sub content is `MilestoneRadioGroup` (`max-h-80`).
5. Separator, "Clear filters" item, disabled when no filter is active.

### 5.4 Active filter chips

One chip per active menu facet (status, priority, kind, milestone), in that order.
Search is not a chip; its text is already visible in the field.

- Chip: `inline-flex h-9 max-w-[18rem] items-center gap-1.5 rounded-[12px] bg-card pl-3 pr-1 text-[13px] ring-1 ring-black/[0.06] dark:ring-white/10`.
- Content: facet name in `text-muted-foreground` ("Status", "Priority", "Kind", "Milestone"), then the value in `text-foreground font-medium truncate`.
  - One value: its dot or kind icon plus label, for example "● In progress".
  - Several: up to 3 dots overlapping by 2px, then "In progress, In review" truncated, or "3 statuses" when 3 or more.
- Remove: ghost `icon-sm` (`size-7 rounded-[9px]`) with `X` `size-3.5`, `aria-label="Remove status filter"`.
  The × sits at the end, not between name and value as in the reference, so the chip reads naturally.
- After removing, focus moves to the next chip's × or, if none, to the Filters button.

Clear: `Button variant="ghost"`, `h-9 rounded-[12px] px-2.5 text-[13px] text-muted-foreground hover:text-foreground`, label "Clear", shown when `filtersActive` (including search only).
Clear moves focus to the search field.

## 6. Board view

Owner: `src/components/tickets/ticket-board.tsx`.

- Columns container: `no-scrollbar grid min-h-0 flex-1 auto-cols-[minmax(232px,1fr)] grid-flow-col gap-4 overflow-x-auto overscroll-x-contain`.
  Five columns fit at 1280px wide; narrower screens scroll sideways inside the board only.
- Columns shown: all five, or only the statuses in the `status` filter, in board order.
  Hidden columns are not drop targets.
- Column (`section`): **no background**, `flex min-h-0 flex-col rounded-[14px] transition-colors duration-150`.

### 6.1 Column header

`group/lane mb-1 flex h-9 shrink-0 items-center gap-2 pl-1.5 pr-0.5`

- Name: `h2`, `text-[14px] font-medium tracking-[-0.01em] text-foreground`, plain label, no dot, no uppercase.
- Count pill: `inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-card px-1.5 text-[11.5px] font-medium tabular-nums text-muted-foreground ring-1 ring-black/[0.06] dark:ring-white/10`.
  Shows the visible (filtered) count.
- Right, `ml-auto flex items-center`:
  - Kebab: ghost `icon-sm`, `EllipsisVertical` `size-4`, `text-muted-foreground hover:text-foreground`, `aria-label="{Label} options"`.
    Menu (`align="end"`): "Show only {Label}" (sets `status` to this one), "Hide {Label}" (sets `status` to all visible statuses except this one; disabled when it is the last visible column).
  - Add: ghost `icon-sm`, `CirclePlus` `size-4`, same colors, `aria-label="New ticket in {Label}"`, tooltip "New ticket".
    Opens the new-ticket dialog with that status.
  - Both are always visible (the old hover-only "+" goes away).

### 6.2 Card list

- `role="list"`, `no-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain p-1 pb-3`.
  The `p-1` keeps focus rings and the drop highlight from clipping and stops layout shift when the highlight appears.
- Empty column: `rounded-[12px] border border-dashed border-foreground/10 py-6 text-center text-[12px] text-muted-foreground/80`.
  Copy: "No matches" when filtering, "No tickets yet. Press N to add one." in Todo when the project is empty, else "No tickets".

## 7. Ticket card

Owner: `src/components/tickets/ticket-card.tsx`. Used by Board (desktop) and the phone Board view.

Card: `group/card relative rounded-[12px] bg-card p-3.5 text-left outline-none ring-1 ring-black/[0.06] shadow-[0_1px_2px_oklch(0_0_0/0.04),0_4px_14px_oklch(0_0_0/0.035)] transition-[box-shadow,opacity] duration-150 hover:ring-black/[0.1] hover:shadow-[0_1px_2px_oklch(0_0_0/0.05),0_8px_20px_oklch(0_0_0/0.06)] focus-visible:ring-2 focus-visible:ring-ring/60 dark:ring-white/10 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.07)] dark:hover:ring-white/[0.16]`.

Rows, top to bottom:

1. **Title**: `text-[14px] leading-snug font-semibold tracking-[-0.015em] text-foreground line-clamp-2 break-words`.
   Done tickets: `text-muted-foreground`.
2. **Description** (only when `plainExcerpt(body)` is not null): `mt-1 text-[12.5px] leading-[1.45] text-muted-foreground line-clamp-2`.
3. **Identity row** (replaces the avatar row; always present): `mt-3 flex h-5 items-center gap-2`.
   - Left: `KindIcon` (`size-3.5`) with `sr-only` kind label, then the key in `font-mono text-[11.5px] tabular-nums text-muted-foreground`.
   - Then, if the ticket has a milestone and is not itself a milestone: milestone chip `max-w-[7rem] truncate rounded-full bg-foreground/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground`.
   - Then, if `pr_url`: `GitPullRequest` `size-3.5 text-muted-foreground` with `sr-only` "Has pull request".
   - Right (`ml-auto`): `ProgressRing` with percent, milestones only.
4. **Meta row** (only when at least one item exists): `mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]`.
   - `PriorityLabel` if set.
   - A `·` separator in `text-muted-foreground/60`, only when both priority and due date exist.
   - `DueDateLabel` if set.
   - Right (`ml-auto flex items-center gap-2.5 text-muted-foreground tabular-nums`): `ListTree` `size-3.5` + `child_count` when > 0, `MessageSquare` `size-3.5` + `note_count` when > 0.
     Each pair is `inline-flex items-center gap-1` with `sr-only` "3 child tickets", "2 notes".
     Zero counts are hidden (the reference's "0" pairs are noise).

New-card highlight: unchanged mechanism; class `ring-2 ring-foreground/20`.

Content ranges to handle: title up to 200 characters (clamped to 2 lines), no description, keys up to `ABCDE-1234`, milestone names up to 40 characters (truncated), counts up to 999.

## 8. Drag and drop (desktop Board only)

Owner: `ticket-board.tsx`, `ticket-card.tsx`. Behavior, sensors, announcements and keyboard instructions stay as built.

- Source card while dragging: `opacity-40` (unchanged).
- Overlay card: `cursor-grabbing rotate-[1.5deg] scale-[1.02] ring-black/[0.08] shadow-[0_14px_32px_oklch(0_0_0/0.14)] dark:shadow-[0_14px_32px_oklch(0_0_0/0.5)]`; with reduced motion use `rotate-0 scale-100`.
- Target column (the one holding the dragged card): `bg-foreground/[0.035] ring-1 ring-foreground/10 dark:bg-white/[0.035]`.
  Since columns have no background at rest, this is the only time a column shows a surface.
- Drop animation: 150ms ease, `null` with reduced motion (unchanged).
- Grab cursor: cards get `cursor-grab` on desktop Board only; List and Table rows get `cursor-pointer`.

## 9. List view

Owner: new `src/components/tickets/ticket-list.tsx`. Desktop and phone.

A dense, grouped list for scanning; no drag.

- Container: `surfaceScrollClass` (scrolls vertically inside the page).
- Groups: one per visible status, in board order, each a `section` with `aria-labelledby`.
  Empty groups are skipped when filtering; when not filtering they show their header with a quiet "No tickets" row.
- Group header: `sticky top-0 z-[1] flex h-10 items-center gap-2 border-b border-border bg-card/95 px-4 backdrop-blur-sm`.
  `StatusDot`, `h2` label `text-[13px] font-semibold text-foreground`, count `text-[12px] tabular-nums text-muted-foreground`, then `ml-auto` ghost `icon-sm` `CirclePlus` "New ticket in {Label}".
- Rows: `role="list"`; each row is a `button` (`role="listitem"` on its wrapper) so Enter and Space open it.
  `grid h-12 w-full grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/70 px-4 text-left last:border-b-0 hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50`.
  - Col 1: `KindIcon` + key (`font-mono text-[11.5px] text-muted-foreground`).
  - Col 2: title `truncate text-[13.5px] font-medium text-foreground`; at 1100px and up, the excerpt follows on the same line in `text-[12.5px] text-muted-foreground` after a `gap-2` (title gets `shrink-0 max-w-[60%]`, excerpt truncates).
  - Col 3, `flex items-center gap-4`, fixed-width slots so columns line up across rows: milestone chip (`w-[96px]`, desktop only), `PriorityLabel` (`w-[76px]`), `DueDateLabel` (`w-[72px]`), `ProgressRing` with percent (`w-[52px]`, empty slot for non-milestones), counts (`w-[64px]`, right-aligned).
  - On phone, col 3 keeps only priority dot (no label, `sr-only` label) and due date; key column shrinks to `72px`; row height `h-14` with title on line one and key plus due date on line two.
- Highlighted new ticket: row `bg-foreground/[0.05]`, fading like the card highlight.

## 10. Table view

Owner: new `src/components/tickets/ticket-table.tsx`. Desktop and phone.

- Container: `surfaceClass` + `flex min-h-0 flex-1 flex-col`; inner wrapper `no-scrollbar min-h-0 flex-1 overflow-auto overscroll-contain`.
- `table`: `w-full min-w-[920px] border-separate border-spacing-0 text-left`.
- `thead th`: `sticky top-0 z-[2] h-10 border-b border-border bg-card px-3 text-[12.5px] font-medium text-muted-foreground whitespace-nowrap`; first and last cells `pl-4` / `pr-4`.
- `tbody td`: `border-b border-border/70 px-3 py-3 align-middle`; last row no border.
- Row: `cursor-pointer hover:bg-foreground/[0.025]`; clicking anywhere in the row opens the detail sheet.

| Column | Width | Cell content | Sort key |
|---|---|---|---|
| Task | `min-w-[300px]` (flexible) | Line 1: `KindIcon`, key (`font-mono text-[11.5px] text-muted-foreground`), title (`text-[13.5px] font-semibold text-foreground truncate`). Line 2: excerpt `mt-0.5 truncate text-[12.5px] text-muted-foreground`. The title is a `button` (`text-left outline-none focus-visible:underline focus-visible:decoration-2`) so the keyboard path exists. | `key` (project number) |
| Status | `w-[140px]` | Pill `inline-flex h-6 items-center gap-1.5 rounded-full bg-foreground/[0.05] px-2 text-[12px] font-medium text-foreground dark:bg-white/[0.07]`, dot + label. | `status` (board order) |
| Priority | `w-[112px]` | `PriorityLabel` or muted `–`. | `priority` (high first) |
| Due date | `w-[112px]` | `DueDateLabel` without icon, or muted `–`. | `due` (earliest first) |
| Milestone | `w-[128px]` | `truncate text-[13px] text-muted-foreground`, or `–`. | none |
| Progress | `w-[168px]` | Milestones: bar `h-1.5 w-24 rounded-full bg-foreground/[0.08]` with fill `bg-foreground/70` (`bg-emerald-500 dark:bg-emerald-400` at 100%), then `w-9 text-right text-[12px] tabular-nums text-muted-foreground` percent. Others: `–`. `role="img"` label as the ring. | `progress` (most done first) |

Sorting:

- Sortable headers render a `button` (`inline-flex items-center gap-1 rounded-md -ml-1.5 px-1.5 h-7 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50`).
- Click cycles: natural direction, reversed, back to default (board order). Writes `sort`.
- Active column: header text `text-foreground`, icon `ArrowUp` or `ArrowDown` `size-3.5`; inactive sortable columns show no icon until hover, then `ArrowUpDown` `size-3.5 text-muted-foreground/70`.
- `th` gets `aria-sort="ascending" | "descending" | "none"` on sortable columns.
- Empty values (no priority, no due date, no progress) always sort last in both directions.
- Ties fall back to board order.

Narrow screens (below 920px of table width): the wrapper scrolls sideways; the Task column is sticky: `sticky left-0 z-[1] bg-card` on its `th` and `td`, `w-[240px] min-w-[240px]` on phone, with a right edge shadow `shadow-[1px_0_0_var(--border)]` so the frozen edge is visible.
Row hover color must also apply to the sticky cell (`group-hover:bg-...` on the cell, since its own background covers the row's).

## 11. Phone layout (below 860px, `useMobileLayout`)

Owner: `src/components/tickets/tickets-phone.tsx`.

Rows from the top:

1. **Header** `flex items-center gap-1 px-4 pt-3 pb-2`: back, title (`ProjectSwitcher` phone branch and plain `h1`: `text-[20px] font-bold tracking-[-0.035em]`), `ml-auto` More menu (New project, API keys, theme, unchanged), primary round button `size-9 rounded-full` with `Plus` `size-4`, `aria-label="New ticket"`.
   The search and filter icon buttons leave the header.
2. **View tabs**: `px-4 pb-3`, same track as desktop but `grid w-full grid-cols-3`, tabs `h-8`.
3. **Search row** `flex gap-2 px-4 pb-3` (only when ready and the project has tickets): search `flex-1`, `h-10 rounded-[12px]`; Filters button `h-10 rounded-[12px] px-3` with icon, label and count badge.
   Filters menu as desktop but `align="end"`, `w-[min(18rem,calc(100vw-2rem))]`, items `min-h-11`, Milestone inline (label plus `MilestoneRadioGroup`, as today) instead of a submenu.
4. **Filter summary** when `filtersActive`: existing one-line "Filtered: … Clear" (`filterSummary` now lists statuses and priorities too).
5. **View body**:
   - Board: existing lane tabs (param `lane`), showing only statuses allowed by the `status` filter; if the current lane is filtered out, select the first allowed lane.
     Lane tab dots use the new colors.
     Cards use section 7, `gap-2.5`, no drag.
   - List: section 9 phone rows, `px-4`, container edge to edge inside the padding.
   - Table: section 10 with horizontal scroll and sticky Task column, `mx-4`.
   - Bottom padding `pb-[calc(1.5rem+env(safe-area-inset-bottom))]` on whichever element scrolls.

Touch targets: every phone control is at least 40px tall in a row with at least 4px gaps and extended hit areas to 44px (`before:-inset-y-1` pattern already used on lane tabs); menu items `min-h-11`.

## 12. States per view

Owner: `src/components/tickets/ticket-states.tsx` plus the view files.

| State | Board | List | Table |
|---|---|---|---|
| Loading | Toolbar shows view tabs only. `BoardSkeleton` without column backgrounds: per column a header bar `h-5 w-24 rounded-md bg-foreground/[0.06]` then 3 skeleton cards (`h-[104px]`, `h-[128px]`, `h-[92px]`, `rounded-[12px]`). | `surfaceClass` with 8 rows `h-12`, each a pulse bar `h-3 w-[40%]` plus a short `h-3 w-16` at the right. | `surfaceClass` with the real header row (labels, no sort buttons) and 6 rows of pulse bars matching column widths. |
| Error | `LoadError` (unchanged). | same | same |
| No projects | `NoProjects` (unchanged). | same | same |
| Project has no tickets | Columns render; Todo shows "No tickets yet. Press N to add one." | `StateBlock` "No tickets yet" / "Tickets you and your agents create show up here." + "New ticket" button (rename `NoTicketsPhone` to `NoTickets` and reuse). | same as List |
| Filters match nothing | `NoMatches` line above the board "No tickets match these filters. Clear filters"; columns show "No matches". | Inside the container, centered `py-16`: "No tickets match these filters." + "Clear filters" link. | Header stays; body is one full-width cell with the same message and link. |

All pulse animations use `motion-reduce:animate-none` (as today).
`aria-busy="true"` and `aria-label="Loading tickets"` on each skeleton root.

## 13. Priority and due date controls

### 13.1 New ticket dialog

Owner: `src/components/tickets/new-ticket-dialog.tsx`.

Chip row order: Status, Kind, Priority, Due date, Milestone, Parent.

- **Priority** chip: existing `ChipMenu` with options High, Medium, Low, No priority (dots as section 3).
  When null the chip shows the dashed dot and "Priority" in `text-muted-foreground`; otherwise the dot and "High".
  `aria-label` "Priority: High" or "Priority: None".
- **Due date** chip: same `chipClass`, `CalendarDays` `size-3.5`, text "Due date" (muted) or `formatDue` output (with the overdue/today color rules).
  Opens `TicketDueDatePicker` in a popover (`align="start"`).
  When set, the chip ends with a small `X` button (`size-5 rounded-full`, `aria-label="Remove due date"`) that clears without opening.
- Defaults: priority null, due date null; both sent with the create call.
- Return in the title still creates; Escape in an open picker closes only the picker.

### 13.2 Due date picker (new)

Owner: new `src/components/tickets/ticket-due-date-picker.tsx`, plus `src/components/ui/popover.tsx` from shadcn.

`PopoverContent` `w-[272px] rounded-[14px] p-3`.

1. Presets row `mb-3 flex gap-1.5`: "Today", "Tomorrow", "Next week" (next Monday, via `addDaysToKey`), as `Button variant="outline" size="sm" className="h-7 rounded-full px-2.5 text-[12px]"`.
2. Month header: copy from `month-calendar.tsx` (month name, previous and next `icon-xs` buttons, `aria-label` "Previous month" / "Next month").
3. Grid: 7 columns, weekday initials row, day buttons `size-8 rounded-full text-[12px]` styled as `month-calendar.tsx`: selected `bg-foreground text-background font-semibold`, today `ring-1 ring-foreground/20 font-semibold`, past days `text-muted-foreground`, others `text-foreground hover:bg-foreground/[0.06]`.
   `role="grid"`; one day has `tabIndex=0` (selected, else today); Arrow keys move by 1 or 7 days and change month when needed; PageUp and PageDown change month; Home and End go to week start and end; Enter or Space selects.
   Each day's `aria-label` is the long date, for example "Friday, September 4, 2026"; selected uses `aria-selected`.
4. Footer when a value exists: `mt-2 flex justify-end` with ghost `h-7` "Clear due date".

Selecting a day, a preset or Clear calls `onChange(YYYY-MM-DD | null)` and closes the popover; focus returns to the trigger.
Opening focuses the selected day, or today when empty.

### 13.3 Detail sheet

Owner: `src/components/tickets/ticket-detail-sheet.tsx`, `ticket-detail-fields.tsx`.

In the property grid (`grid-cols-[88px_minmax(0,1fr)]`), after Kind and before Milestone:

- **Priority**: `PropertyMenu` with the four options; null shows the dashed dot and "No priority".
  Saves on pick like Status and Kind (optimistic, same `commit` path).
- **Due date**: a trigger styled like `PropertyMenu`'s ghost button (`-ml-2 h-7 rounded-md px-2 text-[13px] font-normal`) showing `CalendarDays`, the full date ("Sep 04, 2026" style via `formatDue` with year forced) and, after it, a relative hint in `text-muted-foreground`: "today", "tomorrow", "in 5 days", "3 days overdue" (red/amber rules apply to the hint only when overdue or today and not done).
  Empty shows "None" in `text-muted-foreground`.
  Opens `TicketDueDatePicker` (`align="start"`); picking saves at once.
  Labelled by the "Due date" label through `aria-labelledby`, like the other rows.

## 14. Interaction, keyboard and motion

- Shortcuts kept: `N` new ticket, `/` focus search (both ignored while typing in a field or with a dialog open).
- Board cards: Tab to focus, Enter opens, Space picks up for keyboard drag (unchanged).
- List rows and Table title buttons: Tab order follows visual order; Enter opens the sheet; the sheet's close returns focus to the row or title button that opened it.
- Filters menu: arrow keys, Space toggles a checkbox item, Escape closes and returns focus to the Filters button.
- Hover and color changes: 150ms `ease-out`, colors and shadows only.
- No animation on view switch, sort change or filter change; lists update in place.
- Reduced motion: overlay tilt and scale off, drop animation off, pulses off.

## 15. Dark mode notes

- Cards: `bg-card` (L 0.22) on `bg-background` (L 0.16) with `ring-white/10` and the inset top highlight; no outer shadow.
- Selected view tab: `bg-white/[0.11]`; chips and count pill: `ring-white/10` on `bg-card`.
- Dots use the `-400` shades listed in section 3 (zinc uses `-500`).
- Table sticky column and list sticky headers use `bg-card` so nothing shows through.

## 16. Accessibility checklist for the developer

- View switcher is a real tablist with a tabpanel; the board, list and table each live inside it.
- Board columns are `section` with `aria-labelledby` their `h2`; card lists are `role="list"`.
- Table uses native `table`, `thead`, `th scope="col"`, `aria-sort`, and a caption `sr-only` "Tickets in {project}".
- Every dot has adjacent text or `sr-only` text; status and priority never rely on color alone.
- Icon-only buttons all have `aria-label`s exactly as written in this spec.
- Focus rings: `ring-2 ring-ring/50` (or `/60` on cards) visible on every interactive element, in both themes.
- Contrast pairs to check: `text-muted-foreground` on `bg-card` and on `bg-background` (both themes), `text-red-600` and `text-amber-700` on `bg-card`, `text-red-400` and `text-amber-400` on dark `bg-card`, selected tab text on `bg-card`, count badge `text-background` on `bg-foreground`.

## 17. Copy

| Where | Exact text |
|---|---|
| Primary button | New ticket |
| View tabs | Board, List, Table |
| Search placeholder and label | Search tickets |
| Filters button | Filters (with badge: aria-label "Filters, N active") |
| Filter menu labels | Status, Priority, Kind, Milestone |
| Priority menu items | High priority, Medium priority, Low priority, No priority |
| Milestone sub trigger value | All, No milestone, or the milestone name |
| Clear (toolbar) | Clear |
| Clear (menu) | Clear filters |
| Chip remove | Remove status filter / Remove priority filter / Remove kind filter / Remove milestone filter |
| Column kebab | {Label} options; Show only {Label}; Hide {Label} |
| Column add | New ticket in {Label} |
| Empty column | No tickets / No matches / No tickets yet. Press N to add one. |
| No matches (all views) | No tickets match these filters. + Clear filters |
| Empty project (List, Table) | No tickets yet / Tickets you and your agents create show up here. |
| Subtitle | {n} open, or {n} open · {m} overdue |
| Due labels | Today, Tomorrow, Yesterday, Sep 04, Sep 04, 2027 |
| Due relative hints (sheet) | today, tomorrow, in {n} days, 1 day overdue, {n} days overdue |
| Due picker | Today, Tomorrow, Next week, Clear due date, Previous month, Next month |
| Dialog chips | Priority, Due date, Remove due date |
| Counts (sr-only) | {n} child ticket(s), {n} note(s) |
| Progress (aria) | {done} of {total} children done |

## 18. Acceptance checks

1. At 1280×800 desktop, Board shows all five columns without horizontal scroll, and no column has a background at rest.
2. At 1024px wide, the board scrolls sideways inside its own area and the page itself has no horizontal scroll.
3. The title is 26px bold, the subtitle reads "{n} open" and adds "· {m} overdue" when a ticket is overdue.
4. No avatar, avatar stack or invite button appears anywhere.
5. Clicking List then Table sets `?view=list` then `?view=table`; clicking Board removes `view`; reloading keeps the view; Left and Right arrows on a focused tab switch views.
6. Each column header shows the plain name, a count pill matching its visible cards, a kebab and a ⊕; ⊕ opens New ticket with that status preselected.
7. Kebab "Show only In review" leaves one column and sets `?status=in_review`; "Hide" is disabled on the last visible column.
8. A card with a body shows at most 2 lines of plain text without Markdown symbols; a card without a body has no empty gap.
9. Every card shows its kind icon and key (for example `CB-12`) in the row under the description.
10. A milestone card with 3 of 5 children done shows a ring and "60%"; at 5 of 5 the ring is green; a task card shows nothing in that slot.
11. A ticket due yesterday that is not done shows its due date in red on card, list and table; the same ticket marked done shows it muted.
12. A ticket due today shows "Today" in amber; tomorrow shows "Tomorrow" muted; a date next year shows the year.
13. Child and note counts appear only when above zero.
14. A card with no priority, no due date and no counts has no meta row.
15. Filters menu lists Status (5, with dots), Priority (4), Kind (4), Milestone (submenu on desktop), Clear filters; ticking items keeps the menu open.
16. Ticking "In progress" shows a chip "Status ● In progress ×" and the Filters badge "1"; × removes it and moves focus sensibly; "Clear" removes all filters and the search text but keeps `view`.
17. On Board with a status filter, only those columns render; on phone Board only those lane tabs render.
18. `?status=` and `?priority=` and `?kind=` combine as AND across facets, OR within a facet (verify with two tickets).
19. Search matches title, key and description text.
20. Dragging a card between columns: source fades, overlay tilts slightly (not with reduced motion), the target column shows a faint surface, and the move persists after reload.
21. Keyboard drag (Space, arrows, Space) still works and announces positions.
22. List view groups by status in board order with sticky group headers; Enter on a focused row opens the detail sheet; closing returns focus to that row.
23. Table shows Task, Status, Priority, Due date, Milestone, Progress; clicking a row anywhere opens the sheet; Tab reaches each title button.
24. Clicking "Due date" sorts earliest first with empty dates last, again reverses (empty still last), a third click restores board order; `aria-sort` and `?sort=` follow.
25. At 375px, Table scrolls sideways inside its container with the Task column frozen; the page does not scroll sideways.
26. At 375px, the page shows header, view tabs, a full-width search plus Filters row; all tap targets are at least 44px tall including hit area.
27. Phone Board lane tabs use `?lane=` and the new dot colors; old `?status=in_review` links act as a status filter.
28. New ticket dialog has Priority and Due date chips; choosing Tomorrow and High creates a ticket whose card shows "● High · Tomorrow".
29. The due date picker opens on today, arrow keys move days, PageDown moves a month, Enter picks and closes, focus returns to the chip.
30. The detail sheet shows Priority and Due date rows after Kind; changing them updates the card at once and survives reload; "3 days overdue" shows in red for an open ticket.
31. Loading shows view tabs plus the matching skeleton for the current view; error, no-projects and empty-project states render in all three views with the copy in section 17.
32. Dark mode: cards, tabs, chips, table header and sticky column read correctly, dots use the lighter shades, no white flashes.
33. Focus ring is visible on view tabs, search, Filters, chips' ×, column buttons, cards, list rows, table title buttons and sort headers, in both themes.
34. `impeccable detect` against the running `/tickets` page in both themes reports no new findings.

## 19. Defaults chosen (owner may flip later)

- Primary button keeps the label "New ticket" instead of "Add".
- Filter chip × sits at the end of the chip.
- Zero child and note counts are hidden.
- Column headers have no status dot (dots appear in filters, list headers and table pills).
- The phone lane tab param is renamed to `lane` so `status` can mean the same filter everywhere.
- The view is not remembered across visits beyond the URL; the default is Board.
