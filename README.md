# mintask

A minimal task tracker for getting things done.
No dashboards, no noise.

mintask is open source under the MIT License and you can run your own copy.

## Features

- Day-based workspaces on a calendar, with tasks, nested sub-tasks and progress.
- Quick notes with `⌘I`, saved to Ideas.
- A Tickets board for projects: Board, List and Table views, priorities, due dates, filters and search.
- `mt`, a command-line tool, and a small HTTP API so you and AI coding agents can work with tickets.
- Sign-in with email and password, plus optional Google.
  All login data stays in your own database.
- Light and dark themes, a phone layout, a macOS app and an iPhone home-screen app.

## Tech stack

- [Next.js](https://nextjs.org) 16 (App Router) and React 19
- [Better Auth](https://www.better-auth.com) for sign-in
- [Neon](https://neon.tech) Postgres with [Drizzle ORM](https://orm.drizzle.team)
- Tailwind CSS and Radix UI
- [Tauri](https://tauri.app) for the macOS app
- Optional: [Resend](https://resend.com) for email

## Quick start

You need Node.js 20 or newer and a free [Neon](https://neon.tech) database.
mintask uses Neon's serverless driver, so the database must be on Neon for now.

```bash
git clone https://github.com/dev-krish-xyz/mintask.git
cd mintask
npm install
cp .env.example .env.local
```

Fill in `.env.local` (see Configuration below), then create the tables and start the app:

```bash
npm run db:push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
Press `n` for a new task and `⌘I` for a note.

## Configuration

All settings are environment variables.
`.env.example` lists them with short comments.

| Variable | Required | What it does |
|---|---|---|
| `DATABASE_URL` | Yes | Neon Postgres connection string. |
| `BETTER_AUTH_SECRET` | Yes | Random secret that signs sessions. Generate one with `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | Yes, outside local dev | Public address of your server, for example `https://mintask.example.com`. |
| `SIGNUP_ENABLED` | No | Set to `false` to stop new accounts, including through Google. Open when unset. Any value other than `true` or `false` also closes sign-up. |
| `RESEND_API_KEY`, `EMAIL_FROM` | No | Set both to turn on email verification and password reset. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | No | Turn on "Continue with Google". |

About email:

- Without Resend, new accounts need no email verification and "Forgot password" is hidden.
- Under `npm run dev` without Resend, verification and reset links print to the terminal instead.
  This only happens when `NODE_ENV` is not `production`, so production must run with `NODE_ENV=production` (Vercel does this for you).
- Without a verified domain, Resend's `onboarding@resend.dev` sender only delivers to the Resend account owner.

About Google:

- In the Google Cloud Console, add `<BETTER_AUTH_URL>/api/auth/callback/google` as an authorized redirect URI.
- Google sign-in links to an existing account only when Google reports the email as verified.

## First account and passwords

To create the first account, or to set anyone's password without email, run:

```bash
npx dotenv -e .env.local -- node scripts/set-password.mjs --email you@example.com --name "Your Name"
```

It prints the database host and what it will do.
Re-run it with `--confirm-host=<that host>` to write, then type the new password twice.
The password is never shown or logged.

- Setting a password signs that account out everywhere.
  Sessions open in other browsers can keep working for up to 5 minutes, because sessions are cached for that long.
- `--user-id <id>` gives a new login an existing user id, so it owns data that already belongs to that id.

A good setup for a personal server is `SIGNUP_ENABLED=false` plus one account made with this command.

## Deploying

mintask runs anywhere Next.js runs.
On [Vercel](https://vercel.com):

1. Import the repository.
2. Add the environment variables from the table above, with `BETTER_AUTH_URL` set to your site address.
3. Create the tables once by running `npm run db:push` locally with `.env.local` pointing at the production database.
4. Deploy, then create your account with `scripts/set-password.mjs`.

If you run mintask behind your own reverse proxy, make the proxy overwrite the `X-Forwarded-For` header with the real client address.
Sign-in rate limits count requests per client IP from that header, so a proxy that passes a client-supplied value through lets anyone get around them.

## Tickets CLI and API

- [`docs/mt-cli.md`](docs/mt-cli.md): install and use `mt`, the tickets command-line tool.
- [`docs/tickets-api.md`](docs/tickets-api.md): the HTTP API it uses, for scripts and AI agents.

Create an API key from the menu in the Tickets page header, then run `mt login --url <your server>`.

## macOS app (Tauri)

The Mac app is a thin window around a running mintask server.
It loads the address set in `src-tauri/tauri.conf.json` (`build.devUrl` and `build.frontendDist`), which points at the hosted instance.
Change both to your own server's address before building.
The Mac app uses email and password, because Google blocks sign-in inside embedded app windows.

1. Install Rust (once):

   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
   source "$HOME/.cargo/env"
   ```

2. Generate the icons from `src-tauri/icons/icon.png`:

   ```bash
   npx tauri icon src-tauri/icons/icon.png
   ```

3. Run it with `npm run tauri:dev`, or build a `.app` and `.dmg` with `npm run tauri:build`.

The build lands in `src-tauri/target/release/bundle/`.
To share it with other people, join the [Apple Developer Program](https://developer.apple.com/programs/) and notarize the app, because `tauri build` does not notarize by itself.

## iPhone (Add to Home Screen)

There is no App Store build.
On iPhone, install your mintask site as a standalone app:

1. Open your mintask address in **Safari** (Chrome cannot add home-screen web apps on iOS).
2. Tap Share, then **Add to Home Screen**.
3. Open the mintask icon and sign in there, even if Safari is already signed in.
   The home-screen app has its own session.

## Development

- `npm run dev`: start the dev server.
- `npm run lint`: run ESLint.
- `npm test`: run unit and API tests.
- `npm run test:cli`: run the `mt` CLI tests against a running dev server (`http://localhost:3100` by default, or set `MT_TEST_SERVER`).

The test scripts and `npm run db:push:dev` read `.env.development.local`, so tests can use a separate development database.
Point it at a Neon branch, never at production.

In local development only, `DEV_AUTH_USER_ID` in `.env.development.local` skips sign-in and acts as that user.
It never works on Vercel or in a production build.

## Contributing

Issues and pull requests are welcome.
Please run `npm run lint`, `npx tsc --noEmit` and `npm test` before opening a pull request.

## License

mintask is released under the [MIT License](LICENSE).
