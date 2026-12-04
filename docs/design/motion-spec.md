# mintask motion spec

Status: ready to implement.
Owner surface: home (`/`) and tickets (`/tickets`), desktop and phone, light and dark.
Mode: Operate.
Motion here serves feedback, state and continuity, never decoration.

## 0. Motion thesis

The owner's complaint is real: today almost every state change teleports.
Tabs swap their pill instantly, views and days swap with no bridge, new cards pop in, deleted cards vanish and the gap snaps shut, and the sidebar blinks in and out.
The overlays that do animate (dialog, menu, popover, sheet) run at 100ms with the browser's weak `ease` curve, so they read as a flicker rather than a motion.

The fix is a small, consistent motion language, not more animation:

- One strong ease-out curve for everything that enters or exits, one ease-in-out curve for things that move across the screen, one drawer curve for sheets.
- Segmented controls get a sliding indicator, because "which tab am I on" is the most frequent question in this app.
- Content swaps (day, tab, view, project, lane) get a short crossfade with at most 4px of travel, never a stagger.
- Lists that the user edits with the pointer (task cards, ideas) get an enter animation for new items, a ghost exit for deleted items, and FLIP so siblings glide into place.
- Overlays are retuned, not replaced.
- The sidebar and the theme toggle use the native View Transitions API because they reflow the whole layout, which CSS cannot animate cheaply.

Focal moment: the desktop sidebar close and open, because it is the one place where the whole layout moves and continuity matters most.
Everything else is quiet support.

Hard exclusions, applied everywhere through one input-modality flag (section 3.2):

- Anything triggered from the keyboard is instant: shortcuts (`N`, `⌘I`), arrow keys in tablists, Enter to add a step, Backspace to delete an empty step, Escape to close, keyboard-opened menus and dialogs.
- Nothing staggers.
- Nothing animates on first paint or hydration.

### Library decision

No motion library is needed.
Every effect in this spec is expressible with CSS transitions and keyframes, `tw-animate-css`, the Web Animations API (`element.animate`) and `document.startViewTransition`.

The only effects where a library would be meaningfully easier are list exit plus sibling reflow (task cards and ideas: delete, add, filter).
If the `useFlipList` plus `ghostExit` pair in section 3 proves fragile in review, the fallback is `motion` (the `motion/react` entry, latest major on npm at install time, 12.x or newer) with `AnimatePresence mode="popLayout"` and the `layout` prop on `TaskCard` and `IdeaCard` only.
Do not adopt it for anything else; overlays, tabs, swaps and the sidebar stay on the native stack either way.
Reason CSS alone cannot do it: an unmounted React element cannot run an exit animation, and a grid reflow cannot be transitioned without animating layout properties every frame.
`ghostExit` solves the first with a detached clone, and `useFlipList` solves the second with measured transforms, which is exactly what `popLayout` and `layout` do internally.

## 1. Motion tokens

### 1.1 Where they live

Create `src/styles/motion.css` as plain CSS (no `@theme`, no `@apply`), so it does not depend on being processed as a Tailwind entry.
Import it once at the top of `src/components/task-app.tsx` and once at the top of `src/components/tickets/tickets-app.tsx` with `import "@/styles/motion.css"`.
Next dedupes the stylesheet, so importing it from both entries is safe.
Do not touch `src/app/globals.css`; it is shared with another session.

Put every class and keyframe in `motion.css` inside `@layer components { ... }` so Tailwind utilities on an element still win.
Put the `:root` variables and the `::view-transition-*` rules outside any layer.

App components reference the variables with Tailwind v4 arbitrary syntax, for example `duration-(--mt-dur-base) ease-(--mt-ease-out)`.
The shadcn primitives in `src/components/ui/*` are also used by auth pages that do not import `motion.css`, so they get literal values instead, for example `duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]`, with a trailing code comment naming the token.

### 1.2 Easing

| Token | Value | Use |
|---|---|---|
| `--mt-ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Every enter and exit, press feedback, content swaps, list enters, ghost exits |
| `--mt-ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Things that move across the screen while staying visible: tab indicators, FLIP sibling moves, the sidebar view transition |
| `--mt-ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Sheets (side and bottom) in and out |
| `ease` (built in) | | Color and shadow hover changes only |

Never `ease-in`.
Never `linear` except the existing infinite `mintask-edge-wave` and skeleton pulses, which stay as they are.

### 1.3 Durations

| Token | Value | Use |
|---|---|---|
| `--mt-dur-press` | `120ms` | Press scale down and back |
| `--mt-dur-fast` | `150ms` | Menus and popovers in, checkbox tick, content fade on tab content |
| `--mt-dur-base` | `200ms` | Dialogs in, list item enter, view and day swaps, banners |
| `--mt-dur-move` | `220ms` | Tab indicators, FLIP sibling moves |
| `--mt-dur-layout` | `260ms` | Sidebar view transition |
| `--mt-dur-sheet` | `300ms` | Sheet in |
| `--mt-dur-exit` | `140ms` | Dialog out, ghost exit |
| `--mt-dur-exit-fast` | `100ms` | Menu and popover out |
| `--mt-dur-sheet-exit` | `220ms` | Sheet out |
| `--mt-dur-data` | `300ms` | Progress ring and bar value changes (already in code) |

Exits are always shorter than enters.
No UI duration exceeds 300ms.

### 1.4 Distances

| Token | Value | Use |
|---|---|---|
| `--mt-rise` | `4px` | Swap-in vertical travel |
| `--mt-enter-rise` | `6px` | New list item travel |
| `--mt-lane-shift` | `12px` | Phone lane horizontal travel |
| Scale floor | `0.96` (overlays), `0.97` (press, ghost exit), `0.98` (list enter) | Never `scale(0)` |

### 1.5 Keyframes and classes in `motion.css`

```css
@keyframes mt-enter { from { opacity: 0; transform: translateY(var(--mt-enter-rise)) scale(0.98); } }
@keyframes mt-enter-down { from { opacity: 0; transform: translateY(calc(var(--mt-enter-rise) * -1)); } }
@keyframes mt-fade-in { from { opacity: 0; } }
@keyframes mt-settle { from { transform: scale(0.9); } }
.mt-enter { animation: mt-enter var(--mt-dur-base) var(--mt-ease-out) backwards; }
.mt-enter-down { animation: mt-enter-down var(--mt-dur-base) var(--mt-ease-out) backwards; }
.mt-settle { animation: mt-settle 260ms var(--mt-ease-out); }
.mt-press { transition-property: color, background-color, border-color, box-shadow, opacity, scale; transition-duration: var(--mt-dur-fast); transition-timing-function: var(--mt-ease-out); }
.mt-press:active:not(:disabled):not([aria-disabled="true"]) { scale: 0.97; transition-duration: var(--mt-dur-press); }
```

`.mt-press` replaces the element's own `transition-colors` class; remove that class when adding it, otherwise the two `transition-property` declarations fight.
Tailwind v4 `scale-*` utilities write the `scale` property, not `transform`, so every transition list that should animate a press must name `scale`.

Reduced motion block, at the end of `motion.css`:

```css
@media (prefers-reduced-motion: reduce) {
  .mt-enter, .mt-enter-down { animation-name: mt-fade-in; }
  .mt-settle { animation: none; }
  .mt-press:active:not(:disabled) { scale: 1; }
  :is([data-slot$="-content"], [data-slot$="-overlay"]) {
    --tw-enter-translate-x: 0 !important; --tw-enter-translate-y: 0 !important; --tw-enter-scale: 1 !important;
    --tw-exit-translate-x: 0 !important; --tw-exit-translate-y: 0 !important; --tw-exit-scale: 1 !important;
  }
}
```

The last rule keeps every Radix overlay's fade and drops its movement, without touching each primitive.
Because `!important` inverts layer order, it beats the utilities that set those variables.
For the sheet primitive, which no longer fades its content (section 2.3), reduced motion adds the fade back: `[data-slot="sheet-content"] { --tw-enter-opacity: 0 !important; --tw-exit-opacity: 0 !important; }` inside the same media block.

Keyboard rule, also in `motion.css`, outside the media query:

```css
html[data-mt-input="keyboard"] :is(
  [data-slot="dialog-content"], [data-slot="dialog-overlay"],
  [data-slot="alert-dialog-content"], [data-slot="alert-dialog-overlay"],
  [data-slot="sheet-content"], [data-slot="sheet-overlay"],
  [data-slot="dropdown-menu-content"], [data-slot="dropdown-menu-sub-content"],
  [data-slot="popover-content"]
) { animation-duration: 0s !important; }
```

A 0s animation still fires `animationend`, so Radix Presence unmounts on close as before.
Check the `data-slot` names against each primitive file before shipping; add any that differ.

## 2. Surfaces

Column key: Trigger, What moves, Properties, Timing, Reduced motion, Implementation note.
"Swap" means `useSwapIn`, "Indicator" means `useSlidingIndicator`, "Enter" means `useEnterIds` plus `.mt-enter`, "FLIP" means `useFlipList`, "Ghost" means `ghostExit`, "VT" means `viewTransition` (all in section 3).

### 2.1 Home, desktop

| Trigger | What moves | Properties | Timing | Reduced motion | Implementation note |
|---|---|---|---|---|---|
| Sidebar close or open (pointer) | Sidebar slides out to or in from the left; main content glides to its new left edge while its old and new layouts crossfade | View transition snapshots: sidebar `translateX(-100%)` plus opacity; main group position and size; main old image fades out, new image fades in | `--mt-dur-layout` 260ms, `--mt-ease-in-out`; main old image fades in 120ms, new image in 260ms | Instant, no view transition | `task-app.tsx:73-85` wrap `setSidebarOpen(open)` in `viewTransition(..., { type: "sidebar" })`; move the focus hand-off from `requestAnimationFrame` to `.updated.then(...)`. Add class `mt-vt-sidebar` to the `<aside>` at `task-app.tsx:155-167` and `mt-vt-main` to the main column wrapper at `task-app.tsx:190`. CSS in 3.3. |
| Sidebar toggle via keyboard (Enter or Space on the toggle) | Nothing | | Instant | Instant | `viewTransition` checks `isKeyboardIntent()` and runs the update synchronously. |
| Day change from sidebar calendar, recent days or the calendar sheet | Header date and the summary plus task grid region swap | Opacity 0 to 1, `translateY(4px)` to 0 | `--mt-dur-base` 200ms, `--mt-ease-out` | Opacity only, same duration | `useSwapIn(dayRef, activeDate, { variant: "rise" })` on a wrapper around `HomeSummary` and the task row at `task-app.tsx:243-266`, and on `HomeHeader`'s title block. Baseline skips `""` (server `today`). Ideas panel does not swap; it is not per-day. |
| Loading skeleton to content | Content region | Opacity 0 to 1 | 200ms `--mt-ease-out` | Same (opacity is allowed) | `useSwapIn(dayRef, ready, { variant: "fade" })` at `task-app.tsx:241`. Only the `false` to `true` change animates. |
| Open / Done / All tab click | Selected pill slides to the new tab | Indicator `transform: translateX()` and `width` | `--mt-dur-move` 220ms, `--mt-ease-in-out` | Instant jump | `task-grid.tsx:120-150`: add `useSlidingIndicator`. The indicator copies the selected classes (`bg-card shadow-[0_1px_2px_oklch(0_0_0/0.08)] dark:bg-foreground/[0.12] dark:shadow-none rounded-[9px]`). Selected buttons keep their own background until the hook reports `ready`, then drop it. |
| Open / Done / All tab content | Card panel | Opacity 0 to 1 | `--mt-dur-fast` 150ms `--mt-ease-out` | Same | `useSwapIn(panelRef, filter, { variant: "fade" })` on the tabpanel at `task-grid.tsx:160-170`. No stagger, no per-card animation. Arrow-key tab changes are instant (keyboard rule). |
| New task (header button or New task tile, pointer) | The new card | `.mt-enter`: opacity, `translateY(6px) scale(0.98)` to rest | 200ms `--mt-ease-out` | Opacity only | `task-grid.tsx:178-187`: `const entering = useEnterIds(visibleIds, scopeKey)`; add `mt-enter` to `TaskCard` when `entering.has(task.id)`. The `N` shortcut is keyboard, so the card appears instantly. |
| New task, siblings and the New task tile | Tiles that shift to make room | FLIP transform | `--mt-dur-move` 220ms `--mt-ease-in-out` | Instant | `useFlipList(panelRef, { resetKey: `${scopeKey}:${filter}` })`; every `TaskCard` root and the `NewTaskTile` get `data-flip-key`. |
| Delete task (menu item, confirm dialog, or empty title commit) | The deleted card leaves as a ghost while siblings close the gap at the same time | Ghost clone: opacity 1 to 0, `scale(1)` to `scale(0.97)`; siblings FLIP | Ghost `--mt-dur-exit` 140ms `--mt-ease-out`; siblings 220ms `--mt-ease-in-out`, both start together | Ghost opacity only 140ms; siblings instant | `task-grid.tsx`: wrap the `onDelete` passed in `actions` so it calls `ghostExit(panelRef.current, taskId)` and then the real `onDelete(taskId)` in the same tick. The data mutation is not delayed. `task-card.tsx:78` gets `data-flip-key={task.id}`. |
| Task completes (last step ticked, or Mark done) | The card's step ring | `scale(0.9)` to 1 settle (`mt-settle`) | 260ms `--mt-ease-out`, once | None | `task-card.tsx` around the ring at line 115: when `task.completed` flips from false to true during this mount and input is not keyboard, add `mt-settle` for one animation (`onAnimationEnd` removes it). This is the one delight beat; it happens a few times a day. The card stays in Open because of held ids (`home-filters.ts:62`), so there is no exit. |
| Summary ring and steps bar change | Ring arc and bar fill | Existing `stroke-dasharray` and `width` transitions | Keep 300ms; replace built-in `ease-out` with `--mt-ease-out` if the file is touched anyway | Existing `motion-reduce:transition-none` | `progress-dial.tsx:47`, `home-summary.tsx:105`. Not in a brief; already acceptable. The bar animates `width`, which is a tolerated exception on a tiny isolated element. |
| Ideas filter change | Idea list | Opacity 0 to 1 | 150ms `--mt-ease-out` | Same | `ideas-panel.tsx:159`: `useSwapIn(listRef, filter, { variant: "fade" })`. |
| Idea captured (pointer submit) | New idea card drops in from the input above; existing cards glide down | New: `.mt-enter-down` (opacity, `translateY(-6px)` to 0); siblings FLIP | 200ms `--mt-ease-out`; siblings 220ms `--mt-ease-in-out` | New: opacity only; siblings instant | `ideas-panel.tsx:159-175`: `useEnterIds(shownIds, filter)` and `useFlipList(listRef, { resetKey: filter })`. Submitting with Enter is keyboard, so it is instant. `idea-card.tsx:46` root `<li>` gets `data-flip-key={idea.id}`. |
| Idea deleted | Ghost plus sibling FLIP | As task delete | As task delete | As task delete | Wrap `onDelete` in `ideas-panel.tsx` with `ghostExit(listRef.current, id)`. |

### 2.2 Home, steps (inside task cards, desktop and phone)

| Trigger | What moves | Properties | Timing | Reduced motion | Implementation note |
|---|---|---|---|---|---|
| Step check (pointer) | Box fill, check glyph, label | Box `background-color` and `border-color`; glyph `opacity` 0 to 1 and `scale` 0.5 to 1; label `color` and `text-decoration-color` | Box and label 150ms `ease`; glyph 150ms `--mt-ease-out` | Glyph opacity only (drop `scale`) | `task-steps.tsx:317`: keep the glyph always mounted and toggle `opacity-0 scale-50` versus `opacity-100 scale-100`, with `transition-[opacity,scale] duration-(--mt-dur-fast) ease-(--mt-ease-out) motion-reduce:transition-opacity`. Label at `task-steps.tsx:200`: add `transition-[color,text-decoration-color] duration-150`. |
| Step uncheck | Same, reversed | Same | Glyph 100ms `--mt-ease-out` | Same | Same classes; the shorter duration comes from `data-[checked=false]:duration-100` or equivalent. |
| Add step via the "Add a step" button (pointer) | The new row | `.mt-enter` | 200ms `--mt-ease-out` | Opacity only | `task-steps.tsx:88`: `useEnterIds(stepIds, taskId)`; add `mt-enter` to the `<li>` at line 161 when entering. Do not add FLIP here; dnd-kit owns transforms on these rows. |
| Add step via Enter, delete step via Backspace or the delete control | Nothing | | Instant | Instant | Keyboard rule for Enter and Backspace. The pointer delete control is also instant on purpose: rows are 33px and deletion is frequent; a ghost row would compete with dnd-kit's own transforms. |
| Step drag reorder | Existing dnd-kit transforms | Unchanged | Unchanged | Unchanged | `task-steps.tsx:155-167`. Do not wrap with any new motion. |
| Task check circle | Existing transition | Keep | Replace `ease-out` with `--mt-ease-out` only if touched | Existing | `task-check.tsx:26,41`. Not in a brief. |

### 2.3 Home, phone (`mobile-app.tsx`, `mobile-tab-bar.tsx`, `week-strip.tsx`)

| Trigger | What moves | Properties | Timing | Reduced motion | Implementation note |
|---|---|---|---|---|---|
| Bottom tab bar switch | Active pill (h-7 w-12) slides under the new icon | Indicator `transform: translateX()` only; width is constant | 220ms `--mt-ease-in-out` | Instant | `mobile-tab-bar.tsx:37-66`: `useSlidingIndicator(listRef, tab, { size: "fixed" })`. Indicator classes copy the current active pill (`h-7 w-12 rounded-full bg-foreground/[0.07] dark:bg-foreground/[0.12]`), aligned to each button's icon span (`data-indicator-anchor`). Remove the per-tab pill background once `ready`. Icon stroke weight and label weight stay instant. |
| Tab content swap | `<main>` content | Opacity 0 to 1 | 150ms `--mt-ease-out` | Same | `mobile-app.tsx:225`: `useSwapIn(mainRef, tab, { variant: "fade" })`. Also reset `scrollTop` to 0 before the fade starts, if the code does not already. Tapping the already-active Today tab (`mobile-app.tsx:122`) does not swap. |
| Week strip day select | Existing smooth scroll under the fixed center pill | Unchanged | Unchanged | Existing | `week-strip.tsx`. The strip already animates by scrolling; do not add more. |
| Day content after week strip select | Today content (summary and tasks) | Opacity, `translateY(4px)` | 200ms `--mt-ease-out` | Opacity only | `mobile-app.tsx:227-285`: `useSwapIn(todayRef, activeDate, { variant: "rise" })`. The rapid guard (section 3.4) absorbs the burst of selections while the user flicks the strip. |
| Menus (the `...` button), sync dialog, notes pad, delete confirm, calendar sheet | Overlay primitives | Section 2.6 | Section 2.6 | Section 2.6 | No local changes. |

### 2.4 Tickets, desktop (`tickets-desktop.tsx`, `ticket-toolbar.tsx`, `ticket-board.tsx`)

| Trigger | What moves | Properties | Timing | Reduced motion | Implementation note |
|---|---|---|---|---|---|
| Board / List / Table tab click | Selected pill slides | Indicator `translateX()` and `width` | 220ms `--mt-ease-in-out` | Instant | `ticket-toolbar.tsx:84-106`: `useSlidingIndicator`. Indicator copies `bg-card shadow-[0_1px_2px_oklch(0_0_0/0.08)] ring-1 ring-black/[0.04] rounded-[9px] dark:bg-white/[0.11] dark:shadow-none dark:ring-white/10`. The same toolbar renders on phone, so phone gets it for free. |
| View content swap | The keyed tabpanel | Opacity 0 to 1, `translateY(4px)` to 0 | 200ms `--mt-ease-out` | Opacity only | `tickets-desktop.tsx:228-234`: the panel is already keyed by `view`. Attach a ref and call `useSwapIn(panelRef, view, { variant: "rise" })` in the parent; the hook animates whichever element the ref holds after commit. |
| Project switch (project switcher menu) | Header title and the tabpanel | Opacity 0 to 1 only | 200ms `--mt-ease-out` | Same | Same `useSwapIn` call with key `${projectId}:${view}` and `variant: (prev, next) => prev.view !== next.view ? "rise" : "fade"`, or two hook calls on the same ref; pick whichever reads cleaner. |
| Skeleton to loaded | Tabpanel | Opacity 0 to 1 | 200ms `--mt-ease-out` | Same | Key on `phase === "ready"`. Also fix the 3px header jump: in the skeleton the view tabs sit at y=114 and after load at y=111 (1440×900). Match the skeleton title block height to the loaded title so nothing shifts. |
| New ticket created and visible | The new card on the board | `.mt-enter` | 200ms `--mt-ease-out` | Opacity only | `tickets-app.tsx:222`: next to `setHighlight(...)`, set `enteringId` state to `ticket.id` (clear it on the next animation end or after 400ms). Pass it to `TicketBoard` and the phone lane list; `ticket-card.tsx` gets `mt-enter` when `ticket.id === enteringId`. Do not derive "new" from the lane's id list, because a drag between lanes remounts the card in another lane and must not animate. |
| Card drag | Existing dnd-kit lift, overlay and drop | Keep lift styles (`ticket-card.tsx:23`) | Change `dropAnimation` from `{ duration: 150, easing: "ease" }` to `{ duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }` | Existing `null` when reduced | `ticket-board.tsx:334`. Nothing else in the drag path changes. |
| Lane drop target highlight | Existing `transition-colors duration-150 ease-out` | Keep | Keep | Keep | `ticket-board.tsx:382`. |
| "Created but hidden by filters" banner appears or is dismissed | Banner height opens, content fades and drops 4px | Wrapper `grid-template-rows: 0fr` to `1fr`; inner opacity and `translateY(-4px)` to 0 | Open 200ms `--mt-ease-out`; close 140ms `--mt-ease-out` | Opacity only, rows switch instantly | `ticket-states.tsx:236-260`: keep the `role="status"` element always rendered (it already is), add an inner grid wrapper with `data-open`, and keep the last `ticketKey` in local state so the note can play its exit before it empties. `grid-template-rows` is a tolerated layout animation (accordion class); it is one small element. |
| Move failed alert | Same as the banner | Same | Same | Same | `ticket-states.tsx:~345`, and `tickets-desktop.tsx:206-208` stops conditionally mounting it, passing `ticketKey={moveError}` instead. |
| Filter menu, filter chips | Menu uses section 2.6; an added chip appears with opacity and `scale(0.96)` to 1 | `.mt-enter`-like, 150ms | 150ms `--mt-ease-out` | Opacity only | Only if chips are rendered as a list of removable pills in `ticket-filters.tsx` or `ticket-toolbar.tsx`; reuse `useEnterIds(chipIds, projectId)`. Chip removal is instant. Low priority; drop it if it needs a file outside the brief. |
| Ticket detail sheet open and close | Section 2.6 sheet | | | | `ticket-detail-sheet.tsx:270` uses `side="right"` on desktop and `side="bottom"` on phone; both get the retuned primitive. |
| Detail sheet loading to loaded | Sheet body | Opacity 0 to 1 | 150ms `--mt-ease-out` | Same | Optional, only if the loaded body mounts as a separate subtree in `ticket-detail-sheet.tsx`; it is outside the brief file list, so leave it for a follow-up. |

### 2.5 Tickets, phone (`tickets-phone.tsx`)

| Trigger | What moves | Properties | Timing | Reduced motion | Implementation note |
|---|---|---|---|---|---|
| Lane tab tap | Selected lane pill slides inside the horizontally scrolling tablist | Indicator `translateX()` and `width` | 220ms `--mt-ease-in-out` | Instant | `tickets-phone.tsx:470-508`: `useSlidingIndicator(listRef, lane)`. The indicator is a child of the scrolling list, so it scrolls with the tabs. Copies `bg-foreground/12 rounded-full h-9`. |
| Lane content swap | Lane panel | Opacity 0 to 1 and `translateX(±12px)` to 0; enters from the side of travel (higher lane index enters from the right) | 200ms `--mt-ease-out` | Opacity only | `tickets-phone.tsx:332`: `useSwapIn(lanePanelRef, lane, { variant: (prev, next) => indexOf(next) > indexOf(prev) ? "from-right" : "from-left" })`. |
| View switch, project switch, skeleton to loaded | Same as desktop | Same | Same | Same | `tickets-phone.tsx:312-320` keyed panel. |
| Created banner | Same as desktop | Same | Same | Same | `tickets-phone.tsx:296-301`. |
| New ticket in the current lane | `.mt-enter` on the card | 200ms | | Opacity only | `tickets-phone.tsx:366` next to `highlighted`, using `enteringId`. |

### 2.6 Global primitives (`src/components/ui/*`)

Current measured values (1440×900, ticket sheet): overlay `enter` 100ms `ease`; sheet content 200ms `cubic-bezier(0.4, 0, 0.2, 1)` with a 40px slide plus fade.
Dialogs, menus and popovers are 100ms `ease` with `zoom-in-95`.

| Primitive | Enter | Exit | Reduced motion | Implementation note (literal values, token in a comment) |
|---|---|---|---|---|
| Dialog content (`dialog.tsx:64`) | opacity 0 to 1, scale 0.96 to 1, 200ms `cubic-bezier(0.23,1,0.32,1)` | opacity to 0, scale to 0.98, 140ms same curve | Fade only (motion.css rule) | Replace `duration-100` with `duration-200 data-closed:duration-140 ease-[cubic-bezier(0.23,1,0.32,1)]`; `zoom-in-95` to `zoom-in-96`; `zoom-out-95` to `zoom-out-98`. Stays centered; no transform-origin. |
| Dialog overlay (`dialog.tsx:42`) | opacity, 200ms `ease` | opacity, 140ms `ease` | Same | `duration-200 data-closed:duration-140`. Do not animate the backdrop blur amount. |
| Alert dialog (`alert-dialog.tsx:39,61`) | Same as dialog | Same as dialog | Same | Same class swap. |
| Sheet content (`sheet.tsx:65`) | Full-edge slide: `slide-in-from-right` (100%), `slide-in-from-left`, `slide-in-from-bottom`; no fade; 300ms `cubic-bezier(0.32,0.72,0,1)` | Slide back out the same edge, 220ms same curve | Fade only, no slide (motion.css adds the fade back) | Remove `transition duration-200 ease-in-out`, `data-open:fade-in-0`, `data-closed:fade-out-0`; change every `slide-*-10` to the full-edge utility (`slide-in-from-right`, `slide-out-to-right`, and so on); add `duration-300 data-closed:duration-220 ease-[cubic-bezier(0.32,0.72,0,1)]`. |
| Sheet overlay (`sheet.tsx:40`) | opacity, 300ms `ease` | opacity, 220ms `ease` | Same | `duration-300 data-closed:duration-220`. The ticket sheet's overlay blurs heavily; only its opacity animates, which is fine. |
| Dropdown menu content and sub content (`dropdown-menu.tsx:46,247`) | opacity, scale 0.96 to 1, 4px slide from the trigger side, origin at the trigger (already `origin-(--radix-dropdown-menu-content-transform-origin)`), 150ms `cubic-bezier(0.23,1,0.32,1)` | opacity only, 100ms same curve | Fade only | `duration-150 data-closed:duration-100 ease-[...]`; `zoom-in-95` to `zoom-in-96`; `slide-in-from-*-2` to `slide-in-from-*-1`; `zoom-out-95` to `zoom-out-100` so the exit is a pure fade. |
| Popover content (`popover.tsx:33`) | Same as dropdown | Same as dropdown | Fade only | Same class swap. Origin variable already set. |
| Tooltip (`tooltip.tsx:45`) | Leave as is | Leave as is | | 100ms is inside the tooltip budget; not in a brief. |
| Button (`button.tsx:8`) | Press: `scale` to 0.97 | Release back to 1 | No scale | Replace `transition-all` with `transition-[color,background-color,border-color,box-shadow,opacity,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]`; replace `active:not-aria-[haspopup]:translate-y-px` with `active:not-aria-[haspopup]:scale-[0.97] active:duration-[120ms] motion-reduce:active:scale-100`. |
| Custom pressables in app code | Same press via `.mt-press` | Same | Same | Home header buttons (`home-header.tsx:61,154`), `NewTaskTile` (`task-grid.tsx:202`), mobile primary tile (`mobile-app.tsx:174,351`), ticket "New ticket". Only where the file is already in a brief; the rest are a follow-up. |
| Hover | Colors and shadows only, existing 150 to 200ms | | Unchanged | No transform hovers are added anywhere, so no `(hover: hover)` gating is needed. If anyone adds one later, gate it with `@media (hover: hover) and (pointer: fine)`. |

### 2.7 Theme toggle

| Trigger | What moves | Properties | Timing | Reduced motion | Implementation note |
|---|---|---|---|---|---|
| Theme toggle click (sidebar button, ticket header button, menu item) | Whole page crossfades between themes | View transition root old and new images, opacity | 200ms `ease` | Instant | `theme-toggle.tsx:34,61`: `viewTransition(() => setTheme(next), { type: "theme" })`. Keep `disableTransitionOnChange` in `providers.tsx:14`; it stops every element's color transition from running separately. After the update callback, assert that `document.documentElement.classList.contains("dark")` matches the new theme; next-themes applies the class from an effect, and `flushSync` must flush it inside the callback. If it does not, toggle the class manually inside the callback before returning. Menu-item activation by keyboard stays instant. |

## 3. Reusable pieces

Two new modules plus the stylesheet.
Keep the hooks together in one file so the home brief stays inside its file cap.

### 3.1 `src/styles/motion.css`

Contents are fully listed in section 1.5 and section 3.3.

### 3.2 `src/lib/motion.ts`

```ts
export function installInputModality(): () => void
export function isKeyboardIntent(): boolean
export function prefersReducedMotion(): boolean
export function viewTransition(update: () => void, opts?: { type?: "sidebar" | "theme" }): { updated: Promise<void>; finished: Promise<void> }
export function ghostExit(container: HTMLElement | null, key: string): void
```

`installInputModality` adds capture-phase `keydown` and `pointerdown` listeners on `document`.
On `keydown` (ignore bare modifier keys) it sets `document.documentElement.dataset.mtInput = "keyboard"`; on `pointerdown` it sets `"pointer"`.
It writes only when the value changes.
Call it from a `useEffect` in `task-app.tsx` and in `tickets-app.tsx` and return its cleanup.
It runs after hydration, so the server HTML never carries the attribute and there is no mismatch.
`isKeyboardIntent()` returns `dataset.mtInput === "keyboard"`.

`viewTransition` runs `flushSync(update)` directly when `document.startViewTransition` is missing, `prefersReducedMotion()` is true, or `isKeyboardIntent()` is true, and returns already-resolved promises.
Otherwise it sets `document.documentElement.dataset.mtVt = opts.type`, calls `document.startViewTransition(() => flushSync(update))`, removes the data attribute when `finished` settles, and returns `{ updated: transition.updateCallbackDone, finished: transition.finished }`.
Swallow the `AbortError` a skipped transition rejects with.
Do not use the `types` option of `startViewTransition`; the data attribute works in every browser that supports view transitions.

`ghostExit(container, key)` finds `container.querySelector('[data-flip-key="' + CSS.escape(key) + '"]')`, reads its `getBoundingClientRect()` relative to the container, clones it with `cloneNode(true)`, sets on the clone `position:absolute`, the measured `top`, `left`, `width`, `height`, `margin:0`, `pointer-events:none`, `aria-hidden="true"`, `inert`, removes its `data-flip-key`, and appends it to the container (which gets `position: relative` if it is not positioned).
It then runs `clone.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(0.97)" }], { duration: 140, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" })` and removes the clone on `finish` and on `cancel`.
Reduced motion drops the `transform` keyframes.
Keyboard intent skips the ghost entirely.
The caller deletes the real item in the same tick, so siblings reflow at once and `useFlipList` animates them into the gap while the ghost fades: the leaving card stops taking space immediately.

### 3.3 View transition CSS (in `motion.css`, unlayered)

```css
.mt-vt-sidebar { view-transition-name: mt-sidebar; }
.mt-vt-main { view-transition-name: mt-main; }

html[data-mt-vt="sidebar"]::view-transition-group(*) {
  animation-duration: var(--mt-dur-layout);
  animation-timing-function: var(--mt-ease-in-out);
}
html[data-mt-vt="sidebar"]::view-transition-old(root),
html[data-mt-vt="sidebar"]::view-transition-new(root) { animation: none; }
::view-transition-old(mt-sidebar):only-child { animation: mt-vt-out-left var(--mt-dur-layout) var(--mt-ease-in-out) both; }
::view-transition-new(mt-sidebar):only-child { animation: mt-vt-in-left var(--mt-dur-layout) var(--mt-ease-in-out) both; }
::view-transition-old(mt-main), ::view-transition-new(mt-main) {
  width: 100%; height: 100%; object-fit: none; object-position: left top;
}
::view-transition-old(mt-main) { animation-duration: 120ms; }
@keyframes mt-vt-out-left { to { transform: translateX(-100%); opacity: 0; } }
@keyframes mt-vt-in-left { from { transform: translateX(-100%); opacity: 0; } }

html[data-mt-vt="theme"]::view-transition-old(root),
html[data-mt-vt="theme"]::view-transition-new(root) { animation-duration: 200ms; animation-timing-function: ease; }
html[data-mt-vt="theme"] .mt-vt-sidebar, html[data-mt-vt="theme"] .mt-vt-main { view-transition-name: none; }
```

`object-fit: none` with a left-top anchor stops the browser from scaling the main column's snapshot while its width changes, which would otherwise zoom all the text by about 23%.
The theme rule removes the named elements so the whole page crossfades as one image.
The closed sidebar is `display: none` (`task-app.tsx:156-158`), so in each direction only one sidebar snapshot exists, which is what `:only-child` targets.

### 3.4 `src/hooks/use-motion.ts`

```ts
export function useSlidingIndicator(
  listRef: RefObject<HTMLElement | null>,
  selectedKey: string,
  opts?: { size?: "measure" | "fixed" }
): { indicatorRef: RefObject<HTMLSpanElement | null>; ready: boolean }

export function useSwapIn<K>(
  ref: RefObject<HTMLElement | null>,
  key: K,
  opts?: { variant?: SwapVariant | ((prev: K, next: K) => SwapVariant); duration?: number }
): void
type SwapVariant = "fade" | "rise" | "from-right" | "from-left"

export function useEnterIds(ids: readonly string[], scopeKey: string): ReadonlySet<string>

export function useFlipList(
  containerRef: RefObject<HTMLElement | null>,
  opts: { resetKey: string; disabled?: boolean }
): void
```

`useSlidingIndicator`:

- Each tab button carries `data-indicator-key={key}`; if the indicator should align to an inner element (the phone tab bar icon pill), that element carries `data-indicator-anchor`.
- The indicator is a single `<span aria-hidden="true" ref={indicatorRef}>` rendered as the first child of the tablist, `position: absolute; left: 0; top: 0; pointer-events: none`, with the tabs on `relative z-10` above it.
- In `useLayoutEffect` on `[selectedKey]`, measure the selected element's `offsetLeft`, `offsetTop`, `offsetWidth`, `offsetHeight` (offsets, not client rects, so it stays correct inside a scrolled list) and write `transform: translate3d(x, y, 0)` plus `width` and `height` (`size: "fixed"` writes only the transform).
- Its transition is `transform var(--mt-dur-move) var(--mt-ease-in-out), width var(--mt-dur-move) var(--mt-ease-in-out)`; animating `width` on this one absolutely positioned span is a tolerated exception because it lays out nothing else.
- The first measurement writes with `transition: none`, then re-enables the transition on the next frame, so the indicator never slides in from 0 on mount.
- When `isKeyboardIntent()` or `prefersReducedMotion()` is true, the write also uses `transition: none`.
- A `ResizeObserver` on the list and the selected tab re-measures without transition (fonts loading, counts changing width, the selected tab switching to `font-semibold`, container resize).
- `ready` is `false` on the server and the first client render and becomes `true` after the first measurement; the list sets `data-indicator-ready` and the selected tab's own background classes are scoped to `group-data-[indicator-ready]/tabs:bg-transparent` (and `shadow-none`, `ring-0`), so there is no flash and no hydration mismatch.

`useSwapIn`:

- Stores the previous key in a ref and does nothing on the first effect run, when the previous key is `""`, `null` or `undefined` (the server `today`), or when the key is unchanged.
- On a real change, in `useLayoutEffect`, it calls `ref.current.animate(keyframes, { duration, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "backwards" })`, with `duration` defaulting to 200ms for `rise` and the lanes, 150ms for `fade`.
- Keyframes: `fade` is `[{ opacity: 0 }, { opacity: 1 }]`; `rise` adds `translateY(4px)` to none; `from-right` and `from-left` add `translateX(12px)` or `translateX(-12px)` to none.
- Rapid guard: if the previous swap animation on this hook is still running, it calls `finish()` on it and skips the new animation, so key-repeat and flicking produce instant swaps.
- Keyboard intent skips the animation; reduced motion strips every `transform` from the keyframes and keeps the opacity.

`useEnterIds`:

- Uses the "previous value in state" pattern the codebase already uses in `task-grid.tsx:60-75`, not refs read during render.
- Returns the ids present now but not in the previous render within the same `scopeKey`; on the first render of a scope it returns an empty set.
- Returns an empty set when `isKeyboardIntent()` is true at the time of the change.
- An id stays in the set for one render only, so its `mt-enter` class is removed on the next render and never replays.

`useFlipList`:

- Runs a `useLayoutEffect` with no dependency array.
- Reads every `[data-flip-key]` child's `getBoundingClientRect()` and stores them by key; on the next commit compares old and new rects.
- Animates only if the ordered key list changed and `resetKey` did not; otherwise it just re-baselines. This keeps resize commits, the sidebar view transition and filter switches from triggering FLIP.
- For each surviving child with a delta over 1px it runs `el.animate([{ transform: "translate(dx, dy)" }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(0.77, 0, 0.175, 1)" })`.
- Children that are entering this commit are skipped; they have their own `mt-enter`.
- Skips entirely under reduced motion or keyboard intent.
- Never use it on dnd-kit lists (steps, ticket lanes); dnd-kit owns those transforms.

## 4. Build plan

The home surface alone touches more files than one brief's six-file cap, so home is split into two briefs.
That makes four briefs in order; 1a must land before the others because it creates the shared modules.

### Brief 1a: foundation and the desktop home task area (6 files)

1. `src/styles/motion.css` (new): tokens, keyframes, `.mt-enter`, `.mt-enter-down`, `.mt-settle`, `.mt-press`, reduced-motion block, keyboard rule, view transition CSS.
2. `src/lib/motion.ts` (new): `installInputModality`, `isKeyboardIntent`, `prefersReducedMotion`, `viewTransition`, `ghostExit`.
3. `src/hooks/use-motion.ts` (new): `useSlidingIndicator`, `useSwapIn`, `useEnterIds`, `useFlipList`.
4. `src/components/task-app.tsx`: import `motion.css`, install input modality, sidebar view transition with focus hand-off on `updated`, day swap and loading fade.
5. `src/components/home/task-grid.tsx`: tab indicator, panel fade, `useEnterIds`, `useFlipList`, `ghostExit` wrapper on delete, `.mt-press` on `NewTaskTile`.
6. `src/components/home/task-card.tsx`: `data-flip-key`, `mt-enter` prop pass-through, completion `mt-settle` on the ring.

Unit tests: `src/lib/motion.test.ts` is optional; if added it counts against nothing because it is a test file, and it should cover `viewTransition` falling back when `startViewTransition` is undefined and when `data-mt-input="keyboard"`.

### Brief 1b: home steps, ideas, phone and theme (6 files)

1. `src/components/home/task-steps.tsx`: check glyph and label transitions, `mt-enter` on pointer-added steps.
2. `src/components/home/ideas-panel.tsx`: filter fade, capture enter, FLIP, ghost delete.
3. `src/components/home/idea-card.tsx`: `data-flip-key` and enter class pass-through on the root `<li>`.
4. `src/components/mobile-app.tsx`: tab content fade, day rise, scroll reset.
5. `src/components/mobile-tab-bar.tsx`: fixed-size sliding pill.
6. `src/components/theme-toggle.tsx`: theme crossfade through `viewTransition`.

### Brief 2: tickets (6 files)

1. `src/components/tickets/tickets-app.tsx`: import `motion.css`, install input modality, `enteringId` state next to `setHighlight` at line 222.
2. `src/components/tickets/tickets-desktop.tsx`: view, project and loaded swaps; skeleton header height fix; always-mounted move-failed banner.
3. `src/components/tickets/tickets-phone.tsx`: lane indicator, directional lane swap, view swap, `enteringId` on lane cards.
4. `src/components/tickets/ticket-toolbar.tsx`: view tab indicator.
5. `src/components/tickets/ticket-states.tsx`: banner open and close (both banners).
6. `src/components/tickets/ticket-board.tsx`: drop animation retune and `enteringId` pass-through to `TicketCard` (the card only needs a `className` prop, which it already accepts through `cn`; if not, add the class at the board's call site wrapper instead of editing `ticket-card.tsx`).

### Brief 3: global primitives (6 files)

1. `src/components/ui/button.tsx`
2. `src/components/ui/dialog.tsx`
3. `src/components/ui/alert-dialog.tsx`
4. `src/components/ui/sheet.tsx`
5. `src/components/ui/dropdown-menu.tsx`
6. `src/components/ui/popover.tsx`

All class swaps from section 2.6, literal values with a token comment.
Brief 3 has no dependency on the others and can run in parallel with 1b or 2 if file ownership stays disjoint.

## 5. Acceptance checklist

Run at 1440×900 and 390×844, in light and dark.
Use Chrome DevTools Animations panel at 10 percent speed for the feel checks, and the Rendering panel's "Emulate prefers-reduced-motion: reduce" for the reduced checks.
Do not create, edit or delete real data except where a step says so; use a throwaway task and idea and delete them at the end.

### Tokens and hygiene

- [ ] `src/styles/motion.css` exists and `src/app/globals.css` is unchanged by this work.
- [ ] `grep -rn "transition-all" src/components` returns only `ui/progress.tsx` (unused) or nothing.
- [ ] `grep -rnE "ease-in[^-]|ease-in\"" src/components src/styles` returns nothing.
- [ ] No console errors or hydration warnings on a hard reload of `/` and `/tickets`.

### Home, desktop

- [ ] Clicking the sidebar close button slides the sidebar left and glides the main column left in about 260ms; text in the main column is never stretched or zoomed mid-transition.
- [ ] After close, focus is on the "open sidebar" button in the header; after open, focus is on the sidebar's close button.
- [ ] Tabbing to the sidebar toggle and pressing Enter closes it instantly with no animation.
- [ ] Clicking Done then All then Open slides one pill between the tabs (no pill pops in or out), and the card panel fades in about 150ms with no card-by-card stagger.
- [ ] Focusing the tablist and pressing ArrowRight moves the pill and content instantly.
- [ ] On a hard reload the pill is already in place on first paint; it does not slide in from the left edge.
- [ ] Clicking New task adds a card that rises 6px and fades in, while the New task tile glides to its new slot.
- [ ] Pressing `N` adds a card instantly with no animation.
- [ ] Deleting that task from its menu fades it out in place while the cards after it glide into the gap at the same time; there is no pause with an empty hole.
- [ ] Clicking a different day in the sidebar calendar fades and rises the summary and tasks once; the Ideas panel does not move.
- [ ] Ticking a step with the mouse fills the box and scales the check in; unticking reverses faster.
- [ ] Clicking "Add a step" makes the new row fade in; adding another step with Enter is instant.
- [ ] Dragging a step to reorder behaves exactly as before.
- [ ] Ticking the last open step of a task makes its ring do one small settle; nothing else on the page moves.
- [ ] Capturing an idea by clicking the submit button drops it in from above while the others glide down; submitting with Enter is instant.
- [ ] Changing the ideas filter fades the list once.

### Home, phone

- [ ] Tapping each bottom tab slides the pill under the new icon and fades the content; the bar never shows two pills.
- [ ] Tapping the active Today tab again does not fade anything.
- [ ] Flicking the week strip quickly across several days ends on the final day without a queue of fades.

### Tickets, desktop and phone

- [ ] Board, List and Table switch with a sliding pill and a single 200ms fade and 4px rise of the content.
- [ ] Reloading `/tickets` shows the skeleton, then the board fades in, and the view tabs do not shift vertically between skeleton and loaded (compare y positions; they must match).
- [ ] Switching project fades the content without vertical travel.
- [ ] Dragging a card to another lane, the card lands with a 200ms ease-out settle and does not play an enter animation in its new lane.
- [ ] On phone, tapping a lane to the right slides content in from the right; tapping a lane to the left slides it in from the left.
- [ ] Creating a ticket that the current filters hide shows the banner by growing its height and fading it in; dismissing it collapses smoothly and the board below moves up without a jump.
- [ ] Creating a visible ticket makes its card fade and rise once in its lane.

### Overlays

- [ ] Opening a ticket on desktop slides the sheet in from the right edge over about 300ms with no fade; closing slides it back out the same edge faster.
- [ ] On phone the ticket sheet slides up from the bottom and back down.
- [ ] Dialogs (New ticket, Delete workspace) scale from 0.96 and fade in 200ms, and leave in 140ms.
- [ ] Menus open from their trigger (origin at the button), in 150ms, and close with a 100ms fade.
- [ ] Opening the notes pad with `⌘I` is instant; opening it from the header button animates.
- [ ] Closing any dialog or menu with Escape is instant.
- [ ] Buttons visibly press to 0.97 scale on mousedown and release smoothly; holding Tab and pressing Space on a button does not scale it.

### Theme

- [ ] Toggling theme with the mouse crossfades the whole page in about 200ms, with no individual elements animating their colors on their own.
- [ ] Toggling theme with the keyboard switches instantly.

### Reduced motion (emulate `prefers-reduced-motion: reduce`)

- [ ] Sidebar toggle and theme toggle switch instantly.
- [ ] Tab pills jump instead of sliding.
- [ ] Swaps, new cards, new ideas and banners fade without moving.
- [ ] Sheets fade in place without sliding; dialogs and menus fade without scaling.
- [ ] Ghost deletes fade without scaling, and siblings jump into place.
- [ ] Button press does not scale.

### Performance

- [ ] In the Performance panel, a tab switch, a view switch and a sheet open show no layout or paint work per animation frame, apart from the indicator span and the banner wrapper.
- [ ] The Animations panel shows no animation longer than 300ms except the sheet enter (300ms).

## 6. Rejected candidates

- Keyboard shortcuts (`N`, `⌘I`), tablist arrow keys, Enter to add, Backspace to delete, Escape to close: keyboard-initiated and frequent, so instant.
- Staggered entrance of task cards, idea cards or board columns on page load: the app is opened many times a day; one container fade is enough.
- Row animations in the List and Table views, including FLIP on sort: dense data the user is reading and comparing; motion would only slow scanning.
- The six-week activity heatmap and the step counter numbers: functional data; they update instantly.
- Pointer-deleted step rows: small, frequent, and inside a dnd-kit list whose transforms a ghost would fight.
- Hover lifts on cards: the existing shadow change already gives hover feedback, and a transform hover on a draggable card would conflict with drag.

## 7. Other findings from the walk-through

- Tickets desktop: the header and view tabs shift 3px up when the skeleton is replaced by the loaded board (tabs at y=114 in the skeleton, y=111 loaded, at 1440×900). Fixed in Brief 2.
- `button.tsx:8` uses `transition-all`, which also animates layout properties when classes change. Fixed in Brief 3.
- The sheet primitive (`sheet.tsx:65`) combines a `transition` utility with keyframe animations; the transition is dead weight and is removed in Brief 3.
