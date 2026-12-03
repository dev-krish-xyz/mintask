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
