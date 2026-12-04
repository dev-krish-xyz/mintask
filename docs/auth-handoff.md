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

## Phase 2 and 3 progress (2026-12-03, second session)

- Krish chose to build before Phase 0 inputs and approved `bcryptjs`.
  Google stays off until `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` exist; without Resend, emails print to the dev server console (local only, never on Vercel).
- Built: `src/lib/auth/**` (lazy `getAuth()`, session helpers, emails, helpers), `src/app/api/auth/[...all]`, `src/proxy.ts` cookie check, actions and pages on `requireUserId`/`requirePageUserId`, five pages in `src/app/(auth)/`, `src/components/auth/**`, user menu in sidebar and phone header, Clerk packages and pages removed, `.env.example` updated.
- Import script: `scripts/import-clerk-users.mjs` (dry run by default; `--apply` needs `--confirm-host=<db host>`).
- Reviews: code review SHIP WITH FIXES, security PASS WITH FIXES; two fix rounds done, all findings fixed (lazy auth for builds, email send after response, unverified squatter replaced by one conditional delete, server actions skip the cookie cache, hashed reset tokens, reset token kept per tab after URL cleanup, `BETTER_AUTH_URL` required outside local dev).
- Pre-account-takeover via Google linking is blocked (`requireLocalEmailVerified: true`, pinned).
- Accepted: an attacker can cancel someone's pending unverified sign-up (only the owner can verify); sign-up with a known email answers slightly faster (library behavior); no per-email cap on resend.
- Checks: tsc and eslint clean; auth and import unit tests 29/29; conditional delete checked live on `auth-dev`.
  `next build` passes with no env at all (checked in an isolated copy, so the shared `.next` was not touched).
  Not run: full API/CLI suites, any browser test.
- Another session (`mintask-55`) is redesigning the tickets board in this folder and owns `src/components/tickets/**`, `src/lib/tickets/**`, `src/hooks/use-tickets.ts`, `tests/**`, `bin/mt.mjs`, the tickets block of `src/db/schema.ts`.
  It added a dev-only sign-in skip (`src/lib/auth/dev-bypass.ts`, `DEV_AUTH_USER_ID` in `.env.development.local`), said to be approved by Krish (unconfirmed); it runs only under `next dev` off Vercel.
  It runs the dev server on 3001; port 3100 is taken by another project, so ours moves to 3300 (pending Krish).

## Browser testing (2026-12-04)

- Krish approved swapping the dev server; tests ran on our own server on port 3300 with the sign-in skip off (secret passed in the process env, never written), then 3001 was handed back to `mintask-55`.
- All login flows pass in a real browser: signed-out redirects, sign up and verify link, sign in and out (Back shows no data), wrong password, unsafe `?redirect=` blocked, unverified account replaced on re-sign-up, unverified sign-in sends a new link, forgot and reset password including a reload after the token leaves the URL, used and missing reset links, `/verify-email?error=`, revoked session cannot save.
- `mt` CLI tests 18/18 against the new login; full suite earlier: build, tsc, lint, 265 unit and API tests.
- Five auth screens match the spec at 1280 and 375, light and dark (sizes, copy, focus order, validation, contrast).
- Fixed during testing: the day view "Overall progress" text was invisible in light mode (blend had no backdrop; `day-progress.tsx`), a signed-out save failed silently (now redirects to `/sign-in`; `store.ts`), focus rings were about 2:1 app-wide (`--ring` token in `globals.css`, now 3.15:1 light and 3.33:1 dark).
- Not tested: Google (no keys), real email delivery (no Resend), Mac app user agent, iPhone home-screen app, 200% zoom, offline and 429 banners.
- Accepted: footer text links on phone are 17 to 20px tall (spec allows it).
- Board findings (phone Table width, lane fade, phone tap targets, Return/⌘Return in the dialog, possible NULL `ref`) were sent to `mintask-55`, which owns that code.

## Production cleanup (2026-12-04, Krish's request)

- Krish keeps only his own account (`user_3Ih9...`, 20 workspaces, 63 tasks, 117 subtasks, 30 ideas) and wants Clerk removed.
- Backup Neon branch `backup-before-user-cleanup-2026-12-04` (`br-fragrant-hat-...`) made from production `main` first.
- Deleted on production: the other 7 users' 11 workspaces (with 8 tasks) and 7 ideas, in one transaction. Krish's rows unchanged.
- Their Clerk accounts still exist until the Clerk app is closed; only Krish will be imported, so `scripts/import-clerk-users.mjs` is no longer needed for production (one row is created by hand).
- Branch `tickets` was pushed to origin by `mintask-55` at Krish's request.

- Production schema pushed (rehearsed on a throwaway copy first; existing tables and data identical before and after): auth tables plus projects, tickets, ticket_notes, api_keys. Krish's data unchanged (20 workspaces, 63 tasks, 117 subtasks, 30 ideas).
- Vercel production env: `BETTER_AUTH_SECRET` (generated, never printed) and `BETTER_AUTH_URL=https://mintask.vercel.app` added. Clerk env vars still there.
- Krish chose to wait for Resend before deploying (the build refuses to run on Vercel without it).

## Open-source auth (2026-12-04)

- Email is optional: Resend on when `RESEND_API_KEY` and `EMAIL_FROM` are both set.
  Without them (outside local dev) `getAuth()` no longer throws: no verification, no password reset (Better Auth answers 400 `RESET_PASSWORD_DISABLED`), and the UI hides "Forgot password?".
  Local dev without Resend still prints links to the console with verification on.
- `SIGNUP_ENABLED=false` closes sign-up: `emailAndPassword.disableSignUp` and Google `disableSignUp` (server side; `disableImplicitSignUp` is bypassable by the client's `requestSignUp`).
- Pages read `authFeatures()` from `src/lib/auth/session.ts`.
- `scripts/set-password.mjs` creates a login or sets a password (hidden prompt, `--confirm-host` required to write, signs out the user's sessions).
  It replaces step 2 and the Forgot password step below if production runs without Resend.
- Clerk import script and the bcrypt verify/rehash path are removed (no bcrypt hashes were ever imported); `bcryptjs` is uninstalled.

## Next step

1. Krish installs Resend from the Vercel Marketplace and verifies a sending domain; set `RESEND_API_KEY` and `EMAIL_FROM` for production.
2. Krish gives the email of his Clerk account; create one `auth_users` row on production with id = his full Clerk id (`user_3Ih9...`), that email, `email_verified = true` (no credential row; he sets a password via Forgot password).
3. Deploy the `tickets` branch to production (merge to `main` or deploy the branch; Krish decides), each step with his OK.
4. Krish uses Forgot password, signs in, sees his data on web, Mac app and iPhone.
5. Then remove the Clerk env vars on Vercel and close the Clerk app. Backup branch `backup-before-user-cleanup-2026-12-04` can be deleted once all is fine.
6. Optional later: Google client; permanent `BETTER_AUTH_SECRET`/`BETTER_AUTH_URL` in `.env.development.local` for local dev.
7. Phase 5 warning (now handled: production schema is pushed): the board redesign (commit 2f0dcc2) reads `tickets.priority` and `tickets.due_date`, which exist only on `auth-dev`.
   The production schema push (Phase 5 step 1) adds them with the auth tables; it must run before any deploy of this branch, or the Tickets page breaks for everyone.
