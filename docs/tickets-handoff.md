# Tickets build handoff

Plan: `~/.claude/plans/pasted-content-id-7f90-build-greedy-pizza.md` (approved 2026-12-02).

## State

- Git branch `tickets` (local only, never pushed).
- Phase 1 contract done: four tables appended to `src/db/schema.ts` with check constraints; `src/lib/tickets/` (status, ids, sort, types, validation); `docs/tickets-api.md`; Zod 4 and Vitest 4 installed; `vitest.config.ts`, `vitest.cli.config.ts`; scripts `test`, `test:cli`, `db:push:dev`.
- Neon branch `tickets-dev` (host `ep-rough-lake-...`) created from `main`; URLs in `.env.development.local` (git-ignored, mode 600).
  Next dev loads it over `.env.local`, so the dev server never touches production.
- Schema pushed to `tickets-dev` only; schema diff against `main` shows additions only.
- Production (`ep-gentle-frog-...`) untouched.

## Decisions

- No design was supplied; `ui-designer` wrote `docs/design/tickets-ui-spec.md` (designer guard only allows docs/design) and Krish approves it.
- API keys dialog lives in the `/tickets` header menu.
- `--mine-open` means status todo, in_progress or in_review (no assignee field).
- Import `kind` and `status` apply on create only.
- Wire format is snake_case, shared by API, actions and UI (`src/lib/tickets/types.ts`).

## Next step

Phase 1 gate: Krish reviews schema diff, API reference and UI spec.
Then checkpoint commit and Phase 2a (data layer, CLI, tests in parallel worktrees).
