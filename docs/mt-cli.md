# mt, the mintask tickets CLI

`mt` lets you and AI coding agents work with mintask tickets from a terminal.
It talks to the tickets API described in `docs/tickets-api.md`.
It is a single file, `bin/mt.mjs`, and needs only Node 20 or newer, with no dependencies.

## Install

From the repo root, run:

```sh
npm link
```

This puts `mt` on your `PATH`.
You can also run it without linking as `node bin/mt.mjs`.

## Log in

A server is one running copy of mintask, named by its URL, such as the live site `https://mintask.vercel.app` or a local copy at `http://localhost:3002`.
Each server has its own accounts, projects and API keys, and a key from one never works on another.

`mt` logs in with a browser login, so you never type or paste an API key:

```sh
mt login
```

`mt` prints a link and a short login code, and opens the link in your browser:

```
Open https://mintask.vercel.app/device and type this code: ABCD-EFGH
```

Sign in to mintask in that browser if you are not already.
Type the code from your terminal on that page.
The link never carries the code, so a login link someone else sends you cannot sign them in with one click.
The page then shows the code and the name of the computer asking to sign in.
Check that both match, then click **Approve**.
Click **Deny** if you did not start this login.
`mt` waits until you decide, then saves a new API key named `mt on <machine>`, for example `mt on studio`, with a long machine name shortened.
Set `MINTASK_MACHINE_NAME` to use another machine name than this computer's host name, for example in CI.
On success it prints `Logged in to <server> as <email> (<key name>)`.
The login code works for 10 minutes and only once; if it expires or you deny it, `mt login` fails, and you can run it again for a new code.
If the server says it is busy (HTTP 429) while `mt` waits, `mt` checks less often (as often as the server asks, and at least once a minute) and keeps waiting until the code expires.
If the connection drops just as the key is sent, the key may never reach `mt`.
Then `mt login` fails and names the key, like `mt on studio`; if that key shows "Never used" in the API keys dialog, revoke it and log in again.

Logging in again to the same server replaces that server's key.
`mt` first checks that the new key works, then saves it and revokes the old key.
If the new key cannot be checked, `mt` keeps the old key, exits with 1, and the new key may show as never used in the API keys dialog, where you can revoke it.
If the old key cannot be revoked, `mt` keeps the new key and warns that the old one is still active; revoke it in the API keys dialog.
The new key shows in the app's API keys dialog, where you can revoke it at any time.
You can hold at most 20 active API keys; at the limit, the page asks you to revoke one first.

Flags:

- `--server URL` logs in to that server, for example `mt login --server http://localhost:3002`; `--url` is an older name for the same flag.
- `--default` makes that server the default server.
- `--no-browser` only prints the link, for when the browser is on another machine; `mt` also skips the browser over SSH and on Linux without a display.
- `--with-key` reads an existing API key from standard input instead, checks it with the server, and saves it, for headless setups such as CI: `mt login --with-key < key.txt`.
  Create that key in the app, from the **API keys** item in the menu on the Projects page.

If the server URL is plain `http` and not this machine (`localhost`, `127.0.0.1` or `[::1]`), `mt login` prints a warning, because the key would travel unencrypted.
`mt` never prints an API key.

## Config

The config file is `~/.config/mintask/config.json`, written by `mt login`, `mt use` and `mt logout`.
It keeps one API key per server, so logging in to your local server never logs you out of the live site.
It also names a default server: the server `mt` talks to when a command names no server.
Its folder has mode 700 and the file has mode 600, so only you can read it.

The first server you log in to becomes the default server.
After that the default server changes only when you ask, with `mt login --default` or `mt use`.
An older config file with a single `url` and `api_key` keeps working: that server becomes the default, and the file is rewritten in the new shape on the next change.

Each command picks its server in this order:

1. `--server URL`, which every command accepts.
2. The `MINTASK_URL` env var.
3. The default server in the config file.
4. `https://mintask.vercel.app`.

Each command then uses the API key saved for that server.
The `MINTASK_API_KEY` env var overrides it, but only for its own server: the one `MINTASK_URL` names, or the default server when `MINTASK_URL` is unset.
So `mt projects --server <other URL>` never sends `MINTASK_API_KEY` to another server.
Server URLs are compared without case in the scheme and host, and without a trailing slash or path.

## Servers

### mt status

Checks a server and prints its URL, whether it is the default server, its health, the signed-in user and the API key name.

```sh
$ mt status
server   https://mintask.vercel.app
default  yes
health   ok
user     Ada <ada@example.com>
key      mt on studio
```

`--server URL` checks another server, and `--all` checks every saved server.
`mt status` exits with 1 when any checked server is unhealthy, rate limited or cannot be reached, has no saved key, or rejects its key, and adds a `problem` line saying why.
Health comes from `GET /api/health`, which needs no key and answers `{ "ok": true }` when the server and its database work.
The server checks its database at most once every 10 seconds and repeats the last answer in between.
When the server answers 429 (too many requests), health shows `rate limited, try again shortly`, which is not the same as unhealthy; wait a little and run `mt status` again.

### mt use

`mt use URL` makes a saved server the default server, for example `mt use http://localhost:3002`.
It fails for a server you have not logged in to.

### mt logout

`mt logout` revokes the API key on the server and removes the server from the config file.
`--server URL` logs out of another server.
Logging out of the default server leaves no default server, so later commands use `MINTASK_URL` or the live site until you run `mt use` or log in again.
If the server cannot be reached, `mt logout` still removes the key from the file and prints a warning; revoke the key in the app's API keys dialog then.

## AI model

`add`, `move`, `edit`, `link`, `note` and `import` take `--model NAME`, the AI model making the change, for example `--model claude-opus-5-5`.
Without the flag, `mt` uses the `MINTASK_MODEL` env var, so an agent can set it once per session.
The flag wins over the env var, and an empty value (`--model ""` or `MINTASK_MODEL=`) means no model.
`mt` sends the model as the `X-Mintask-Model` header, and only on those writes.
The server checks it: 1 to 64 characters of letters, digits and `. _ : / @ + -`, starting with a letter or digit.
A bad value fails with the server's message, for example `mt: X-Mintask-Model: use 1 to 64 characters: ...`.
A note keeps its model, and a ticket shows the model of its latest change that named one.

## Ticket ids and statuses

A ticket id is either `KEY-NUMBER`, like `CB-12`, or `KEY:REF`, like `CB:M0-2`.
The statuses are `backlog`, `todo`, `in_progress`, `in_review` and `done`.
Spellings like `in-progress` and `In Progress` also work.
The kinds are `milestone`, `brief`, `task` and `bug`.
The priorities are `low`, `medium` and `high`; a ticket can also have no priority.
Due dates are written `YYYY-MM-DD`, like `2026-12-31`, and must be real dates.

Commands that print tickets use one line per ticket, with padded columns: id, status, milestone, ref and title.
An empty milestone or ref shows as `-`.

```
CB-12  in_progress  M0  M0-2  db roles and RLS
```

## Commands

Run `mt --help` for every command and flag, or `mt <command> --help` for one command.

### mt projects

Lists your projects.

```sh
$ mt projects
CB  CitedBy
```

### mt project add KEY NAME

Creates a project.
The key is 2 to 6 letters, is upper-cased, and can never change.

```sh
$ mt project add CB "CitedBy"
CB  CitedBy
```

### mt project rename KEY NAME

Renames a project.
Only the name changes: the key, and so every ticket id, stays the same.

```sh
$ mt project rename CB "CitedBy web"
CB  CitedBy web
```

### mt project delete KEY

Deletes a project with all of its tickets and their notes.
This can't be undone.
On a terminal, `mt` asks for confirmation first.
Pass `--yes` to skip the question.
When not on a terminal, `--yes` is required.
`mt` also sends the `X-Confirm-Project` header that the API requires for a project delete.

```sh
$ mt project delete CB --yes
deleted CB and 12 tickets
```

### mt list

Lists tickets, in milestone order.
Flags, all optional and combinable:

- `--project KEY` limits to one project.
- `--status LIST` limits to these statuses, comma separated, like `todo,in_progress`.
- `--milestone M` limits to one milestone, like `M0`.
- `--kind LIST` limits to these kinds, comma separated.
- `--priority LIST` limits to these priorities, comma separated, like `high,medium`.
- `--q TEXT` matches text in the title, body and ref.
- `--mine-open` limits to open work: `todo`, `in_progress` and `in_review`. It cannot be used with `--status`.

```sh
$ mt list --project CB --mine-open
CB-1   todo         M0  M0    Foundation
CB-12  in_progress  M0  M0-2  db roles and RLS
```

### mt ready --project KEY

Lists the tickets you can start now, in board order.
A ticket is ready when its status is `todo`, it is not a milestone, and every ticket it is blocked by is in `in_review` or `done`.
`--project KEY` is required.
`--milestone M` limits it to one milestone.
The output and the `--json` shape are the same as `mt list`.

```sh
$ mt ready --project CB --milestone M0
CB-14  todo  M0  M0-3  policies
```

When nothing is ready, it prints `nothing ready in CB M0`.

### mt show ID

Shows one ticket: its line, its fields, its body, what it is blocked by, what it blocks, its children and its notes.
Each linked ticket shows its key, status and title.
A section with nothing in it is left out.

```sh
$ mt show CB-12
CB-12  in_progress  M0  M0-2  db roles and RLS
kind       brief
status     in_progress
priority   high
due        2026-12-31
milestone  M0
parent     CB-1  Foundation
ref        M0-2
brief      briefs/M0-2.md
pr         -
done_at    -
model      claude-opus-5-5

Short markdown.

blocked by (1):
  CB-11  done  db schema

blocks (1):
  CB-15  todo  api routes

children (1):
  CB-14  backlog  M0  M0-3  policies

notes (1):
  2026-12-02 10:31  claude-dev (claude-opus-5-5)  Opened PR, waiting on review.
```

Note times are in UTC.
A note written with a model shows it in brackets after the author.

### mt add TITLE --project KEY

Creates a ticket and prints its line.
New tickets default to kind `task` and status `backlog`.
Optional flags: `--milestone`, `--kind`, `--parent` (`CB-3`, `CB:M0` or a bare ref like `M0`), `--blocked-by LIST`, `--brief PATH`, `--ref REF`, `--body TEXT`, `--status`, `--priority P`, `--due YYYY-MM-DD` and `--model NAME` (see [AI model](#ai-model)).

`--blocked-by` lists the tickets this one waits on, comma separated, each written like `--parent`.
Blockers must be in the same project.
A ticket cannot block itself, and blockers that would form a loop are refused.

```sh
$ mt add "db roles and RLS" --project CB --milestone M0 --kind brief --ref M0-2 --parent M0 --blocked-by CB-11
CB-12  backlog  M0  M0-2  db roles and RLS
```

### mt move ID STATUS

Changes a ticket's status.
An unknown status is rejected before anything is sent.

```sh
$ mt move CB-12 in-progress
CB-12  in_progress  M0  M0-2  db roles and RLS
```

### mt edit ID

Changes one or more fields: `--title`, `--milestone`, `--kind`, `--parent`, `--blocked-by`, `--brief`, `--pr`, `--body`, `--ref`, `--priority` and `--due`.
An empty value clears an optional field, for example `--pr ""` or `--due ""`.
`--blocked-by LIST` replaces the whole list of blockers, and `--blocked-by ""` clears it.
An unknown priority or a date that is not on the calendar is rejected before anything is sent.
At least one flag is required.
Use `mt move` to change the status.

```sh
$ mt edit CB-12 --title "db roles, RLS and grants" --pr ""
CB-12  in_progress  M0  M0-2  db roles, RLS and grants
```

### mt link ID --pr URL

Attaches a pull request URL to a ticket.

```sh
$ mt link CB-12 --pr https://github.com/acme/citedby/pull/4
CB-12  in_progress  M0  M0-2  db roles and RLS
pr  https://github.com/acme/citedby/pull/4
```

### mt note ID TEXT

Adds a note to a ticket.
The note's author is the name of your API key.
`--model NAME` records the AI model that wrote it.

```sh
$ mt note CB-12 "Opened PR, waiting on review." --model claude-opus-5-5
2026-12-02 10:31  claude-dev (claude-opus-5-5)  Opened PR, waiting on review.
```

### mt rm ID

Deletes a ticket and its notes.
Its children stay, with their parent cleared.
On a terminal, `mt` asks `Delete CB-12? [y/N]` first.
Pass `--yes` to skip the question.
When not on a terminal, `--yes` is required.

```sh
$ mt rm CB-12 --yes
deleted CB-12
```

### mt import FILE

Creates or updates tickets from a JSON plan file shaped like `{ "project": "CB", "tickets": [...] }`.
See `docs/tickets-api.md` for the item fields and the matching rules.
Pass `--dry-run` to see what would change without writing anything.

```sh
$ mt import plan.json --dry-run
dry run: created 1, updated 1, unchanged 0
M0     CB-1  updated
M0-10  -     created
```

In a dry run, a ticket that would be created has no id yet, shown as `-`.

### mt board

Shows a count per status, then the open (not done) tickets under each milestone.
Milestones come in natural order (`M2` before `M10`), with tickets that have no milestone last.
`--project KEY` limits it to one project.

```sh
$ mt board --project CB
backlog 4  todo 6  in_progress 3  in_review 2  done 11

M0  (2 open)
  CB-1   todo         M0  M0    Foundation
  CB-12  in_progress  M0  M0-2  db roles and RLS

no milestone  (1 open)
  CB-15  in_review  -  -  loose
```

## --json

Every command accepts `--json`.
It prints the raw API response as JSON and nothing else.
`mt board --json` prints the ticket list it counted.
`mt status --json` prints `{ "ok": ..., "servers": [ { "server", "default", "health", "ok", "user", "key", "error" } ] }`.
`health` is `ok`, `unhealthy`, `rate_limited` or `unreachable`.

`mt login --json` prints one JSON line as soon as the login code exists, then one final line with the outcome, and never the API key:

```
{"event":"code","login_code":"ABCD-EFGH","verification_url":"https://mintask.vercel.app/device","expires_in":600}
{"event":"logged_in","server":"https://mintask.vercel.app","user":{"name":"Ada","email":"ada@example.com"},"key_name":"mt on studio","default":true,"replaced_old_key":false}
```

`replaced_old_key` is `true` when this login revoked the key it replaced, and `false` when there was none or revoking it failed (then stderr has a warning).
When the login fails, the final line is `{ "event": "error", "code", "message" }` and `mt` exits with 1.
The codes are `access_denied` (denied in the browser), `expired_token` (the login code expired), `invalid_grant` (the login is no longer valid), `key_check_failed` (the new key did not work, so the old one was kept) and `login_failed`.
If the login cannot even start, for example because the server cannot be reached, there is no code line, only the error on stderr.
`mt login --with-key --json` prints `{ "logged_in": true, "server", "default", "user", "key_name", "config" }`.

## Errors and exit codes

`mt` exits with 0 on success and 1 on any error.
An error is one line on stderr, starting with `mt: `, for example `mt: Ticket CB-99 not found`.
A command with no API key for its server prints `mt: no API key for <url> (run mt login --server <url>, or set MINTASK_API_KEY)`.
A rejected key prints `mt: unauthorized (check MINTASK_API_KEY or run mt login)`.
The usual cause is a key from another server; check which server and key `mt` uses with `mt status`, or every saved server with `mt status --all`.
A server that cannot be reached prints `mt: cannot reach <url>`.
Requests time out after 30 seconds.
Unknown flags are errors.

## For AI agents

- To log in, run `mt login --json --no-browser` in the background, read its first line, and give the human both the `verification_url` link and the `login_code` to type on that page.
  Wait for the final line: `logged_in` means you are connected.
  Logging in again replaces the old key only after the new one works.
  The API key goes straight into the config file, so it never passes through the chat.
- Check the connection with `mt status`: exit code 0 means the server is healthy and the key works.
- To read another server without changing the default server, pass `--server URL`; log in to it with `mt login --server URL`, without `--default`.
- In CI, set `MINTASK_API_KEY` (and `MINTASK_URL` if needed) in the environment, or pipe a key to `mt login --with-key`.
- Name your model on every write with `--model claude-opus-5-5`, or set `MINTASK_MODEL` once per session.
- Use `--json` whenever you parse output.
- Always pass `--yes` to `mt rm`, because there is no terminal to confirm on.
- Check the exit code: 0 means it worked, 1 means it did not, and stderr says why.
- Find your work with `mt list --mine-open --project CB`, then `mt show CB-12`.
- Pick the next ticket with `mt ready --project CB`: it lists only work whose blockers are in review or done.
- Record the order of work with `--blocked-by` on `mt add` or `mt edit`, and check it with `mt show`.
- Move tickets as you go: `mt move CB-12 in_progress`, then `mt link CB-12 --pr <url>` and `mt move CB-12 in_review`.
- Leave a short `mt note` when you stop, so the next agent knows where things stand.
- Quote text arguments, and write values that start with a dash as `--body=-text`.
