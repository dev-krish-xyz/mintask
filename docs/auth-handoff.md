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

## Phase 1 progress (2026-12-03)

- Neon branch `auth-dev` (`br-young-butterfly-...`, host `ep-wild-sea-...`) made from production `main`.
  `.env.development.local` now points at it; the old `tickets-dev` branch is untouched.
  `auth-dev` started as a production copy, so the push also created the tickets tables there (empty).
- `better-auth` 1.7.29 installed.
  `npm audit fix` also cleared older advisories from `shadcn` and eslint; one left in `drizzle-kit`'s `esbuild` (dev tool only, its fix is a downgrade, skipped).
- Login tables added to `src/db/schema.ts` and pushed to `auth-dev` only: `auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `auth_rate_limits`.
  TypeScript keys use Better Auth's field names, database columns are snake_case, ids are text so Clerk ids fit.
  `auth_rate_limits` is a fifth table, because in-memory rate limits do not work across serverless instances.
  `auth_accounts` has a unique pair (provider, account id).
- Checked in the installed adapter source: with Postgres, Better Auth's Drizzle adapter never opens a transaction (only its MySQL paths do), so our `neon-http` client works with the default `transaction: false`.
  Wire the adapter with `schema: { user: authUsers, session: authSessions, account: authAccounts, verification: authVerifications, rateLimit: authRateLimits }`.
- Design spec written: `docs/design/auth-ui-spec.md` (34 acceptance checks; owner questions in its section 17).
  Server notes from it: same reply for "email already exists" on sign-up, `revokeSessionsOnPasswordReset`, `autoSignInAfterVerification`, decide what "Forgot password" does for a Google-only account.
- Checks: tsc and eslint clean; API tests 139/139 on `auth-dev` (the first two runs right after branch creation had Neon connect timeouts, then three clean runs).
  CLI tests not run: they need a dev server on port 3100, and a dev server for this folder was already running on 3001.
- Unrelated bug seen by the designer, not yet reproduced: in light mode at 1280px the day view progress card text ("Overall progress") is almost invisible (white text in a `mix-blend-difference` wrapper).
  Reproduce and fix during Phase 4.

## Next step

1. Done 2026-12-03: Krish approved the schema and the design spec, with the section 17 defaults.
2. Krish provides Phase 0 inputs: Clerk production user export (saved outside the repo), Google OAuth client, Resend install and sending domain.
3. Then Phase 2 of `docs/auth-migration-plan.md`.
