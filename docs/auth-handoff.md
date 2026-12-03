# Auth replacement handoff

Plan: `docs/auth-migration-plan.md` (approved by Krish 2026-12-03, including new dependencies `better-auth`, Resend's SDK via the Marketplace install, and `bcryptjs` only if Clerk's export has bcrypt hashes).

## State

- Git branch `tickets` (local only, never pushed), last commit `e42568a`.
  Krish chose to keep the tickets WIP checkpoints as they are; he squashes on review.
- Tickets feature: complete and passing (build, tsc, lint, 139 API tests, 18 CLI tests; reviews SHIP, security PASS).
  Only its Phase 4 browser walkthrough is pending; it runs in auth Phase 4 with a test user in our own login.
  See `docs/tickets-handoff.md`.
- Next.js is 16.4.6 (upgraded for security advisories).
- Neon: production branch `main` (host `ep-gentle-frog-...`, untouched); dev branch `tickets-dev` (`ep-rough-lake-...`) holds a Dec 2 copy of production plus tickets tables.
  `.env.development.local` points the dev server and tests at `tickets-dev`.
  Neon CLI is logged in (`npx -y neonctl@latest`); `NEON_PROJECT_ID` is in `.env.local`.
- Clerk: dev instance keys in `.env.local` (`pk_test`/`sk_test`); production keys live on Vercel.
  A dev-instance test user `mintask-e2e+clerk_test@example.com` exists (can be deleted).
- Data: 9 accounts in the production copy, keyed by Clerk user id in `user_id` columns; the largest (`user_3Ih9...`, 20 workspaces, 30 ideas) is most likely Krish.

## Decisions

- Better Auth, all login data in our Postgres; new tables prefixed `auth_` (additive only).
- Keep each person's Clerk id as their new user id, matched by email, so no data row changes.
- Google links to the existing account by verified email.
- Passwords: import Clerk bcrypt hashes if the export has them, otherwise "Forgot password" once.
- All 9 accounts move over.
- Email via Resend from Krish's own domain.
- Mac app (Tauri, loads `https://mintask.vercel.app` in a WebKit window): email and password only; Google on web and iPhone.
- Dev server and browser tests on port 3100 (port 3000 is another app; a Codex session may run `next dev` on 3001 in this folder, and only one dev server per folder is allowed).

## Rules carried over

- Production database changes (schema push, user import) need Krish's explicit OK each time.
- Never print, log or commit secrets, keys, `.env*` files or the Clerk export.
- Do not commit, push or deploy unless Krish asks; local checkpoint commits on the working branch are approved.
- The orchestrator's security guard refused to call Clerk's backend API with the secret key; ask Krish to run such steps himself with `!`.
- Docs: plain words, one sentence per line, no em-dashes.

## Next step

Start Phase 1 of `docs/auth-migration-plan.md`:
1. Create Neon branch `auth-dev` from `main` and point `.env.development.local` at it (verify the host is not `ep-gentle-frog`).
2. Read Better Auth docs for the installed version (start at better-auth.com/llms.txt) and check the Drizzle adapter with `neon-http` (no interactive transactions).
3. Add the `auth_` tables to `src/db/schema.ts` and push to `auth-dev` only.
4. In parallel, `ui-designer` writes `docs/design/auth-ui-spec.md`.
5. Ask Krish for Phase 0 inputs: Clerk production user export (saved outside the repo), Google OAuth client, Resend install and domain.
6. Gate: Krish approves schema and design.
