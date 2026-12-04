# Board redesign handoff

Spec: `docs/design/board-redesign-spec.md` (owner defaults in its section 19 accepted).

## State (2026-12-03)

- Built and uncommitted on branch `tickets`, alongside the concurrent auth migration (another session owns `src/app/**`, `src/actions/**`, `src/lib/auth/**`, `src/proxy.ts`, `package.json`).
- Tickets gained `priority` (null, low, medium, high) and `due_date` (calendar date), across schema, API, import, server actions and `mt` (`add`/`edit --priority --due`, `list --priority`).
- The ticket DTO gained `child_count` and `note_count`.
- The `priority` and `due_date` columns and the `tickets_priority_valid` check were applied to Neon `auth-dev` only.
  Production needs the same three additive statements (see `src/db/schema.ts`) with Krish's OK before deploy.
- UI: Board, List and Table views, toolbar with Filters menu and chips, new cards, due date picker, priority and due date in the new ticket dialog and detail sheet, phone layout.
- URL params: `view`, `status` (now the status filter), `priority`, `kind`, `milestone`, `q`, `lane` (phone tab, was `status`), `sort`, `project`, `ticket`.
  All URL writes use the native History API, since the page never reads search params on the server.
- Light theme switched to white to match the references (`src/app/globals.css` background, card and popover tokens, plus the light theme color in the layout and manifest); dark theme unchanged.
  Progress rings are violet under half, amber from half, green when done.

## Local dev

- Sign-in is skipped in local dev when `DEV_AUTH_USER_ID` is set in `.env.development.local` (`src/lib/auth/dev-bypass.ts`, approved by Krish).
  Remove that line to test signed-out behaviour.
- `auth-dev` has a sample project "MT / Mintask" with 12 tickets for Krish's account.

## Checks

- tsc and eslint clean; unit tests 187/187; API tests 256/256 and CLI 18/18 (before the last two UI fix rounds, which touched UI only).
- Reviews: data and UI SHIP WITH FIXES, all fixed; security PASS WITH FIXES, fixed.
- Browser: board, list, table, filters, search, Back/Forward, drag and drop, create with priority and due date, detail sheet edits, note count, phone, dark mode.
- `next build` passes (after the auth session fixed its `/sign-in` prerender).

## Open items

- Phone Table: after switching from Board to Table, the document's scroll width grows to 767px at 375px wide.
  Not scrollable by gesture (html and body are overflow hidden), but focus could shift the page sideways.
  Likely the table's overflow container in `src/components/tickets/ticket-table-view.tsx` on view switch.
- Pressing Return with focus on a dialog chip opens that chip instead of creating the ticket; ⌘Return or the button create.
- Phone lane tabs scroll sideways with no fade hint at the edge.
- Not checked: focus rings in every state, loading and error states per view, `impeccable detect` on the live page.

## Home page redesign (B1), 2026-12-04

- Krish picked direction B1 from the design canvas (https://claude.ai/artifact/XQhbrwcvsmuUTMTmXStEmm); the mockup is saved at `docs/design/home-b1-mockup.html`.
- Built and uncommitted: desktop sidebar, header, summary panel, task cards with Open/Done/All tabs, ideas panel, and the phone layout, all under `src/components/home/` plus `task-app.tsx`, `mobile-app.tsx`, `mobile-tab-bar.tsx`, `week-strip.tsx`, `workspace-sidebar.tsx`.
- Old home components that nothing used any more were deleted (day-progress, task-board, task-item, subtask-list, ideas-list, month-calendar, month-heatmap, workspace-list, progress-meter).
- `src/hooks/use-today.ts` returns "" on the server so date markup never differs between server and client; everything date-based takes `today` from TaskApp.
- Checks: tsc, eslint, 219 unit tests pass; browser checked desktop and phone, light and dark, no console errors, no sideways scroll.
- Reviews: two passes, all findings fixed.

## Commits on `tickets` (2026-12-04)

- 0da3ab2: login rewrite (the auth session's work).
- One combined commit on top of 0da3ab2, "Home redesign, project rename/delete, motion and style polish":
  project rename and delete (server, REST API where DELETE needs `X-Confirm-Project`, `mt project rename|delete`, audit log line, dialogs, tests, docs), the home redesign (desktop and phone, masonry task cards, collapsible sidebar), the motion layer (`docs/design/motion-spec.md`, `src/styles/motion.css`, `src/lib/motion.ts`, `src/hooks/use-motion.ts`), concentric radii and type sizes.
- Checked: tsc and eslint clean, 252 unit tests pass; API 90 and CLI 19 passed against the dev server.
- Not pushed, not deployed.

## Next

- Production database: add the ticket `priority` and `due_date` columns and the `tickets_priority_valid` check before any deploy (needs Krish's OK).
- Finish the tickets motion browser checks that were blocked: new ticket entrance, drag without replay, banners, project switch fade, phone lane pill and swap direction, detail sheet timings, reduced motion.
- Krish to decide: ticket card titles 17px (to match task cards) or both at 16px.
- Krish to decide whether Back should step through board view and filter changes.
- Tickets board findings from the auth session: phone Table scroll width (`ticket-table-view.tsx` wrapper), lane tabs fade, phone tap targets under 44px, Return on a dialog chip, Meta+Enter after picking a date, whether `createTicket` should set `ref`.
- Clock reads during render remain in `ticket-meta.tsx`, `ticket-detail-fields.tsx`, `ticket-due-date-picker.tsx`; move them to `useToday()`.
- Dev-build long tasks of about 100ms delay some animations; re-measure in a production build.
- Optional: API key scopes (so a key cannot delete projects), recommended by the security review.
