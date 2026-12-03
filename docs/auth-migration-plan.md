# Plan: replace Clerk with our own login

## Goal

Remove Clerk from mintask and sign people in with our own login: email and password, plus Google.
All login data lives in our own Postgres database.
Every existing account keeps all of its data.
Nothing is erased.

## Decisions (Krish, 2026-12-03)

- Library: Better Auth (runs inside the app, stores users, sessions and accounts in our database, no hosted vendor).
- Krish signs in today with both Google and email and password.
- All 9 existing accounts move over.
- Email: Resend from the Vercel Marketplace, sending from a domain Krish owns.
- Mac app (Tauri): email and password only, because Google blocks its sign-in page inside embedded app windows.
  Google sign-in shows on the web and on iPhone.

## How data is kept

Every table keys rows by a text `user_id` holding the person's Clerk user id (`workspaces`, `ideas`, `projects`, `tickets`, `api_keys`; tasks, subtasks and notes hang off those).
Each existing person is created in the new login tables with the same id they have in Clerk, matched by email.
So no data row changes at all, and nothing is copied or rewritten.

- Google: on first Google sign-in with the same verified email, Better Auth links the Google login to the existing account (account linking with Google as a trusted provider).
- Email and password: if Clerk's user export includes password hashes (bcrypt), we import them and verify old passwords once, then re-hash them in Better Auth's own format.
  If the export has no hashes, those people use "Forgot password" once.
- Sessions: everyone is signed out at the switch and signs in again.
- API keys for `mt` keep working, because they use our own keys and only the `user_id`.

## Phases

### Phase 0, inputs Krish provides

1. Clerk production user export: Clerk dashboard, Users, Export (CSV).
   Saved outside the repo; it is never committed.
2. Google OAuth client in Google Cloud Console, with redirect URIs `https://mintask.vercel.app/api/auth/callback/google` and `http://localhost:3100/api/auth/callback/google`.
3. Resend: install from the Vercel Marketplace (`vercel integration add resend`), add the sending domain and its DNS records.
4. The domain name to send from, for example `mail.yourdomain.com`.

### Phase 1, contract and design (main session plus designer)

- New Neon branch `auth-dev` from production `main`, used by the dev server and tests.
- Better Auth tables in `src/db/schema.ts`, additive only, with prefixed table names (`auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`) so they cannot clash with anything.
- Check Better Auth with our Drizzle and Neon setup: our client is `neon-http`, which has no interactive transactions, so Better Auth may get its own pooled client.
- `ui-designer` writes `docs/design/auth-ui-spec.md`: sign in, sign up, forgot and reset password, email verification notice, the user menu that replaces Clerk's avatar button, the Mac app variant without Google, light and dark, phone width.
- Gate: Krish approves the schema and the design.

### Phase 2, build

- Developer A (server): `src/lib/auth/**` (Better Auth config, Google, email and password, account linking, Resend emails, session cookie cache), the auth route `src/app/api/auth/[...all]/route.ts`, one `requireUserId()` used by `src/actions/store.ts`, `src/actions/tickets.ts` and every page, and `src/proxy.ts` switched from Clerk to a session cookie check (keeping `/api/v1` excluded).
- Developer B (UI): sign in, sign up, forgot and reset password pages, the user menu in the day view sidebar and phone header, removing `ClerkProvider`, and hiding Google inside the Mac app.
- Developer C (migration): `scripts/import-clerk-users.mjs` reads the Clerk export and creates each person with their Clerk id, email, name, verified email and, when present, password hash.
  Dry run by default, safe to re-run, refuses to touch a user id that has no data rows unless asked, and prints counts only (never emails or hashes in full).
- Remove `@clerk/nextjs` and `@clerk/themes` and every Clerk import.
- Tester: sign up, sign in, sign out, Google linking (mocked at the provider boundary where a real Google login cannot run), reset password, sessions expiring, every action and page refusing a signed-out request, user A cannot see user B's data, `mt` API keys unaffected.

### Phase 3, review

- `security-reviewer` (auth is a trigger): cookies, CSRF, session handling, password hashing and the bcrypt import path, account linking rules, reset tokens, email enumeration, rate limits, secrets.
- `surgeon-reviewer`: the combined diff and no day view regressions.
- One fix round.

### Phase 4, end-to-end on localhost (dev branch)

- Run the import against `auth-dev`.
- In a real browser: sign in as Krish with email and password and with Google, and see the existing days, ideas and tickets.
- Run the paused tickets walkthrough and screenshot set with a test user in our own login, then the design audit.

### Phase 5, production switch (each step needs Krish's OK)

1. Push the additive schema to production (`npm run db:push`).
2. Run the import against production (dry run first, then real).
3. Set the new environment variables on Vercel (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, Google client id and secret, Resend).
4. Krish deploys.
5. Krish signs in on the web, the Mac app and iPhone.
6. Only after that works: remove the Clerk environment variables and close the Clerk app.

Rollback: until step 6, redeploying the previous build brings Clerk back with all data intact, because no data row changed.

## Risks

- iPhone home-screen app: Google sign-in can leave the app window and land in Safari, losing the session.
  Tested in Phase 4; if it fails there, the iPhone app uses email and password like the Mac app.
- Mac app detection: the Mac app is a plain WebKit window, so it is detected from its browser signature; a small Tauri config change (a custom browser signature) is the fallback if detection is unreliable, and needs an app rebuild.
- Clerk export format: unknown until Krish exports it; the import script adapts to the columns it finds.
- New dependencies: `better-auth`, Resend's SDK (from the Marketplace install), and `bcryptjs` only if the export has bcrypt hashes.
  Each is named here so Krish can approve them up front.

## Out of scope

Two-factor login, passkeys, teams, Sign in with Apple, and changes to the tickets feature itself.
