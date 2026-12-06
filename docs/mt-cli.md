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

Create an API key in the app, from the menu on the Tickets page header.
Then run:

```sh
mt login
```

`mt` asks for the key without echoing it, checks it against the server, and saves it.
On success it prints `Logged in to https://mintask.vercel.app`.
To use another server, pass `--url`, for example `mt login --url http://localhost:3100`.
If the URL is plain `http` and not this machine (`localhost`, `127.0.0.1` or `[::1]`), `mt login` prints a warning, because the key would travel unencrypted.
When stdin is not a terminal, `mt login` reads the key from the first line of stdin, for example `printf '%s\n' "$KEY" | mt login`.
`mt` never prints the key.

## Config

`mt` reads two settings:

| Setting | Env var | Config file field | Default |
| --- | --- | --- | --- |
| Server URL | `MINTASK_URL` | `url` | `https://mintask.vercel.app` |
| API key | `MINTASK_API_KEY` | `api_key` | none |

The config file is `~/.config/mintask/config.json`, written by `mt login`.
Its folder has mode 700 and the file has mode 600, so only you can read it.
An env var wins over the config file, one setting at a time.
A trailing slash on the URL is ignored.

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
`mt login --json` prints `{ "logged_in": true, "url": ..., "config": ... }`, never the key.
`mt board --json` prints the ticket list it counted.

## Errors and exit codes

`mt` exits with 0 on success and 1 on any error.
An error is one line on stderr, starting with `mt: `, for example `mt: Ticket CB-99 not found`.
A rejected key prints `mt: unauthorized (check MINTASK_API_KEY or run mt login)`.
A server that cannot be reached prints `mt: cannot reach <url>`.
Requests time out after 30 seconds.
Unknown flags are errors.

## For AI agents

- Set `MINTASK_API_KEY` (and `MINTASK_URL` if needed) in the environment, or have a human run `mt login` once.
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
