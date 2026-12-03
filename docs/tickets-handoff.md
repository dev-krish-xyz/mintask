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

Phase 3 complete. Fix re-review: SHIP. Security re-check: PASS (no blockers). Full run on Next 16.4.6: build, tsc, lint, test, test:cli all pass, zero warnings.
Orchestrator hardening after that: 500 log shows route pattern not ticket id; body read as a stream and stopped at the limit; import limit 4 MB (others 1 MB); board resets drag flag on unmount; 2 new tests. Now 139 API tests + 18 CLI tests pass.
Next: Phase 4 Playwright walkthrough on port 3100 (Clerk sign-in via `+clerk_test` email and code 424242), screenshots 1440/390 light/dark, ui-designer audit against `docs/design/tickets-ui-spec.md`.

## Open items

- Fixed (Krish approved): `src/components/sync-unfinished.tsx` lint errors; behaviour unchanged; browser check of the Sync dialog pending in Phase 4.
- Dev server: `npx next dev -p 3100` (uses tickets-dev branch).
- Follow-up for Krish (not done): `npm audit` still lists old issues in tooling deps (shadcn as a runtime dep, MCP SDK, undici, cross-spawn and others); not used by tickets code. Suggest moving shadcn to devDependencies and running `npm audit fix` as a separate task.
