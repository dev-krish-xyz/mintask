# mintask

A minimal task tracker for execution. No dashboards, no noise.

## What it does

- Email and password sign-in (Better Auth), with optional Google; data is stored in Neon Postgres
- Day-based workspaces on a calendar
- Nested sub-tasks with progress
- Quick notes via ⌘I, saved to Ideas

## Self-hosting

Copy `.env.example` to `.env.local` and fill it in.

Required:

- `DATABASE_URL`: a Neon Postgres connection string.
- `BETTER_AUTH_SECRET`: a random secret that signs sessions. Generate one with `openssl rand -base64 32`.
- `BETTER_AUTH_URL`: the public address of your server, for example `https://mintask.example.com`.

Optional:

- `RESEND_API_KEY` and `EMAIL_FROM`: set both to turn on email verification and password reset.
  Without a verified domain, Resend's `onboarding@resend.dev` sender only delivers to the Resend account owner.
  Without them, new accounts need no verification and "Forgot password" is hidden.
  Under `npm run dev` without Resend, verification and reset links print to the terminal instead.
  That local-dev behavior applies whenever `NODE_ENV` is not `production`, so a production deployment must run with `NODE_ENV=production` (Vercel does this for you).
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: turn on "Continue with Google".
- `SIGNUP_ENABLED`: set to `false` to stop new accounts, including through Google. Sign-ups are open when unset.

Create the tables, then run the app:

```bash
npm install
npm run db:push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Press `n` for a task, `⌘I` for a note.

To create the first account, or to set anyone's password without email, run:

```bash
npx dotenv -e .env.local -- node scripts/set-password.mjs --email you@example.com --name "Your Name"
```

It prints the database host and what it will do.
Re-run it with `--confirm-host=<that host>` to write, then type the new password twice.
Setting a password signs that account out everywhere.
Sessions already open in other browsers can keep working for up to 5 minutes before they end, because sessions are cached for that long.

If you run mintask behind your own reverse proxy, make the proxy overwrite the `X-Forwarded-For` header with the real client address.
Sign-in rate limits are counted per client IP, read from that header, so a proxy that passes through a client-supplied value lets anyone dodge them.

## macOS app (Tauri)

The Mac app is a thin window around the live site at [mintask.vercel.app](https://mintask.vercel.app). Sign-in and the Neon database stay in the cloud.

1. Install Rust (once):

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"
```

2. Install JS deps and generate icons from `src-tauri/icons/icon.png`:

```bash
npm install
npx tauri icon src-tauri/icons/icon.png
```

3. Run it:

```bash
npm run tauri:dev
```

4. Ship a `.app` / `.dmg`:

```bash
npm run tauri:build
```

The build lands in `src-tauri/target/release/bundle/macos/` and `.../bundle/dmg/`. To give it to other people, join the [Apple Developer Program](https://developer.apple.com/programs/) and notarize the app (`npx tauri build` does not notarize by itself).

## iPhone (Add to Home Screen)

There is no App Store build. On iPhone, install the live site as a standalone app:

1. Open [mintask.vercel.app](https://mintask.vercel.app) in **Safari** (Chrome cannot add home-screen web apps on iOS).
2. Tap Share → **Add to Home Screen**.
3. Open the mintask icon. Sign in there even if Safari was already signed in.
   The home-screen app has its own session.

## License

mintask is released under the [MIT License](LICENSE).
