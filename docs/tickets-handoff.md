# Tickets build handoff

Plan: `~/.claude/plans/pasted-content-id-7f90-build-greedy-pizza.md` (approved 2026-12-02).

## State

- Git branch `tickets` (local only, never pushed).
- Phase 1 contract done: four tables appended to `src/db/schema.ts` with check constraints; `src/lib/tickets/` (status, ids, sort, types, validation); `docs/tickets-api.md`; Zod 4 and Vitest 4 installed; `vitest.config.mts`, `vitest.cli.config.mts`; scripts `test`, `test:cli`, `db:push:dev`.
- Neon branch `tickets-dev` (host `ep-rough-lake-...`) created from `main`; URLs in `.env.development.local` (git-ignored, mode 600).
  Next dev loads it over `.env.local`, so the dev server never touches production.
- Schema pushed to `tickets-dev` only; schema diff against `main` shows additions only.
- Production (`ep-gentle-frog-...`) untouched.

## Decisions

- No design was supplied; `ui-designer` wrote `docs/design/tickets-ui-spec.md` (designer guard only allows docs/design) and Krish approves it.
- API keys dialog lives in the `/tickets` header menu.
- `--mine-open` means status todo, in_progress or in_review (no assignee field).
- Import `kind` and `status` apply on create only.
- Gate approved 2026-12-02. Owner decisions: body renders Markdown with `react-markdown` (approved new dependency); tickets deletable in UI and API (`DELETE /tickets/:id`, `mt rm`); project key permanent.
- Dev server and browser tests use port 3100 (port 3000 is taken by another local app).
- Wire format is snake_case, shared by API, actions and UI (`src/lib/tickets/types.ts`).

## Next step

Tickets build is complete except Phase 4 (browser walkthrough + screenshots + design audit), which is PAUSED.
Last checkpoint `2ce670e`. All checks pass on Next 16.4.6: build, tsc, lint, 139 API tests, 18 CLI tests. Reviews: SHIP; security PASS.
Phase 4 was blocked by Clerk sign-in in the test browser (Turnstile bot check on sign-up). A Clerk dev test user `mintask-e2e+clerk_test@example.com` was created during the attempt; delete it in the Clerk dashboard if Clerk stays around.
A Codex session was running `next dev` on port 3001 in this folder at the time; only one dev server per folder is allowed.

### New milestone requested by Krish (2026-12-03): replace Clerk with our own auth

Plan written: `docs/auth-migration-plan.md` (decisions: Better Auth, all 9 accounts, Resend with Krish's domain, Mac app email+password only). Awaiting Krish's approval and Phase 0 inputs.

Krish's words: "remove the clerk authentication. we'll just use our normal auth. along with google. my current data for my registered email should be there. dont erase the data."
Confirmed scope: replace Clerk in the app with our own login (email and password, plus Google), as its own milestone.
Facts gathered:
- Clerk is used in 10 files: `src/proxy.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/sign-in/**`, `src/app/sign-up/**`, `src/app/tickets/page.tsx`, `src/actions/store.ts`, `src/actions/tickets.ts`, `src/components/workspace-sidebar.tsx` (UserButton), `src/components/mobile-app.tsx` (UserButton).
- Every data table keys rows by a text `user_id` holding the Clerk user id (`workspaces`, `ideas`, `projects`, `tickets`, `api_keys`; tasks/subtasks/notes hang off those).
- Plan idea to keep all data with zero rewrites: create each existing user in the new auth tables with `id` = their current Clerk user id, matched by email; Google sign-in with the same email links to that user.
- Open questions for the planning session: auth library (self-hosted on our Postgres, e.g. Better Auth, vs managed); password reset needs an email sender (external service: load the `marketplace` skill first); Google OAuth inside the Tauri Mac app webview and the iPhone home-screen app (Google blocks OAuth in embedded webviews); how to export Krish's Clerk user(s) (dashboard export vs backend API); cut-over order for production (migration first, deploy, then remove Clerk keys); the API keys feature is unaffected (it uses our own keys, only `user_id`).
- Production DB rule still holds: any schema push or data migration on production needs Krish's explicit OK; develop on the `tickets-dev` Neon branch (or a new `auth-dev` branch).
After the auth milestone, run tickets Phase 4 with a test user in our own auth.

## Open items

- Fixed (Krish approved): `src/components/sync-unfinished.tsx` lint errors; behaviour unchanged; browser check of the Sync dialog pending in Phase 4.
- Dev server: `npx next dev -p 3100` (uses tickets-dev branch).
- Follow-up for Krish (not done): `npm audit` still lists old issues in tooling deps (shadcn as a runtime dep, MCP SDK, undici, cross-spawn and others); not used by tickets code. Suggest moving shadcn to devDependencies and running `npm audit fix` as a separate task.
