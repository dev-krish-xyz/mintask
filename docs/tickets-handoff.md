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

Phase 3 reviews done.
Security: PASS WITH FIXES. Code review: SHIP WITH FIXES (stale board drag 422; failed sheet save silently lost).
CLI tests written: 18/18 pass against dev server.
Fix round running (one developer): log scrubbing, stale drag, sheet rollback, 1 MB body cap (413), 20-key cap, mt https warning, docs note on Clerk deletion.
Orchestrator did: Next 16.3.3 -> 16.4.6 (Krish approved upgrade; 16.4.6 chosen over day-old 16.5.0, clears all next advisories), eslint-config-next 16.4.6, exact pins, Vitest configs renamed to .mts (ESM warning gone).
Then: re-review fix diff, full checks (build, tsc, lint, test, test:cli), Phase 4 browser walkthrough.

## Open items

- Fixed (Krish approved): `src/components/sync-unfinished.tsx` lint errors; behaviour unchanged; browser check of the Sync dialog pending in Phase 4.
- Dev server: `npx next dev -p 3100` (uses tickets-dev branch).
- Test files use `any` (lint); test-automator cleans up once routes pass.
