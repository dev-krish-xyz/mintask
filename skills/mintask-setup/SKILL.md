---
name: mintask-setup
description: Set up and track work in mintask tickets with the `mt` CLI. Use when the user mentions mintask, tickets, the board, a ticket id like MT-12 or CB:M0-2, asks to set up mintask or ticket tracking for a repo, or asks to find, pick up, create, move, note, link a PR to, plan or import tickets, or when a project's CLAUDE.md, AGENTS.md or GEMINI.md says work is tracked in mintask.
allowed-tools: Bash(grep:*), Bash(mt projects:*), Bash(mt list:*), Bash(mt show:*), Bash(mt board:*), Bash(mt add:*), Bash(mt move:*), Bash(mt edit:*), Bash(mt link:*), Bash(mt note:*), Bash(mt help:*), Bash(mt --help), Bash(mt --version)
---

# mintask tickets

mintask is a ticket board the user and their AI agents share.
You work with it through `mt`, a command-line tool that calls the mintask tickets API with the user's API key.
Everything you do shows up on the user's board right away, with your notes signed by the API key's name.

## 1. Check the connection first

Run this once at the start of a session:

```sh
mt projects --json
```

| Result | Meaning | What to do |
| --- | --- | --- |
| A `projects` list | Connected. | Carry on. |
| `command not found: mt` | `mt` is not installed. | Ask the user to run `npm link` in their mintask repo, or use `node <mintask repo>/bin/mt.mjs` in place of `mt`. |
| `mt: no API key ...` | Not logged in. | Ask the user to create an API key in the app (Tickets page header menu, then **API keys**) and run `mt login` in their own terminal. |
| `mt: unauthorized ...` | The key is wrong, revoked, or belongs to another server. | Ask the user to check which server they made the key on. A key made on the live site does not work on `localhost`, and the other way round. |
| `mt: cannot reach <url>` | The server is down or the URL is wrong. | For a local server, ask the user to start it. Otherwise report the URL you tried. |

Never ask the user to paste an API key into the chat, and never print, log, echo or commit one.
`mt login` is interactive and is for the user to run, not you.
Settings come from `MINTASK_URL` and `MINTASK_API_KEY` in the environment first, then `~/.config/mintask/config.json`.
The default server is `https://mintask.vercel.app`.

## 2. Find the right project

Every ticket belongs to a project with a short permanent key, like `MT` or `CB`.
Pick the project in this order:

1. A line in the repo's instruction file (`CLAUDE.md`, `AGENTS.md` or `GEMINI.md`), such as `mintask project: MT`.
2. A project key the user names, or the prefix of a ticket id they mention.
3. `mt projects`: if there is exactly one project, use it.
4. Otherwise ask the user which project.

If the repo has no `mintask project:` line yet, offer to add one with section 8.

Pass `--project KEY` on `list` and `board` so you never act on another project's tickets.

## 3. Concepts

- **Ticket id**: `KEY-NUMBER` like `MT-12`, or `KEY:REF` like `MT:M1-2`. Both work everywhere an id is asked for.
- **Status**: `backlog`, `todo`, `in_progress`, `in_review`, `done`. Spellings like `in-progress` also work.
- **Kind**: `milestone`, `brief`, `task` (default), `bug`.
- **Priority**: `low`, `medium`, `high`, or none.
- **Due date**: `YYYY-MM-DD`, and it must be a real calendar date.
- **Milestone**: a free text label like `M1`, used for grouping.
- **Parent**: tickets can nest, usually tasks under a milestone ticket. A milestone ticket shows progress counted from its children.
- **Ref**: an optional stable key like `M1-2`, unique in a project, used by imports and `KEY:REF` ids.
- **Body**: Markdown. The app renders it.
- **Notes**: an append-only log on each ticket. This is how you and the user talk about a ticket.
- There is no assignee. "Open work" means `todo`, `in_progress` and `in_review`. A ticket in `in_progress` is usually being worked on by someone already.

## 4. Commands

Add `--json` to any command whenever you need to read the output in code.
It prints only the raw API JSON.
Exit code 0 means success, and 1 means failure with one line on stderr starting with `mt: `.

### Read

```sh
mt projects                                   # list projects
mt board --project MT                         # count per status, then open tickets by milestone
mt list --project MT --mine-open              # open work: todo, in_progress, in_review
mt list --project MT --status todo,backlog --priority high
mt list --project MT --milestone M1 --kind bug
mt list --project MT --q "login"              # text search in title, body and ref
mt show MT-12                                 # fields, body, children and notes
```

JSON shapes:

- `mt list --json` gives `{ "tickets": [ ticket, ... ] }`.
- `mt show --json` gives `{ "ticket", "parent", "children", "notes" }`.
- `mt projects --json` gives `{ "projects": [ { "key", "name", ... } ] }`.
- A ticket has `key`, `project`, `number`, `ref`, `kind`, `title`, `body`, `status`, `priority`, `due_date`, `milestone`, `parent`, `brief_path`, `pr_url`, `created_at`, `updated_at`, `done_at`, `progress`, `child_count` and `note_count`.

### Write

```sh
mt add "Fix login redirect" --project MT --kind bug --priority high \
  --milestone M2 --parent MT-2 --due 2026-12-20 --body "Steps to reproduce: ..."
mt move MT-12 in_progress
mt note MT-12 "Started. Plan: fix the redirect in proxy, then add a test."
mt edit MT-12 --priority medium --due 2026-12-24
mt edit MT-12 --body "$(cat notes/MT-12.md)"  # replaces the whole body
mt edit MT-12 --pr ""                         # an empty value clears an optional field
mt link MT-12 --pr https://github.com/org/repo/pull/42
```

- New tickets start as `task` in `backlog` unless you pass `--kind` or `--status`.
- `--parent` takes `MT-3`, `MT:M1` or a bare ref like `M1`.
- `mt edit` needs at least one flag and cannot change status. Use `mt move` for status.
- Quote every text value. Write a value that starts with a dash as `--body=-text`.

### Plan many tickets at once

For a plan with more than a few tickets, write a JSON file and import it:

```json
{
  "project": "MT",
  "tickets": [
    { "ref": "M3", "kind": "milestone", "title": "Offline mode", "milestone": "M3", "body": "Goal: ..." },
    { "ref": "M3-1", "kind": "task", "title": "Cache tickets locally", "milestone": "M3", "parent": "M3", "priority": "high", "sort_order": 1 },
    { "ref": "M3-2", "kind": "task", "title": "Sync queue", "milestone": "M3", "parent": "M3", "sort_order": 2 }
  ]
}
```

```sh
mt import plan.json --dry-run   # always first; show the user the result
mt import plan.json             # only after the user agrees
```

- Each item needs `ref` and `title`. Optional: `kind`, `status`, `priority`, `due_date`, `milestone`, `parent` (a ref), `brief_path`, `pr_url`, `body`, `sort_order`.
- Tickets are matched by `ref`. A new ref creates a ticket. An existing ref is updated, but its status never changes.
- The import is all or nothing, and re-running it is safe.
- Up to 1,000 items per file.

### Destructive commands

```sh
mt rm MT-12 --yes                 # deletes the ticket and its notes; children stay, unparented
mt project delete MT --yes        # deletes the project and every ticket in it
```

Only run these when the user has asked for that exact deletion in this conversation.
Show what will be deleted first (`mt show`, or `mt board --project` for a project), and get a clear yes.
There is no undo.
Never run `mt project add`, `mt project rename` or `mt project delete` unless the user asked.

## 5. How to work a ticket

Follow this loop so the user can follow your progress from the board.

1. **Find work.** `mt list --project MT --mine-open --json`, or the ticket the user named.
   Prefer `todo` over `backlog`, and higher priority and earlier due dates first.
   Skip tickets already `in_progress` unless the user pointed you at one.
2. **Read it.** `mt show MT-12`. Read the body, the parent, the children and every note before you start.
   If the ticket has a `brief` path, read that file in the repo too.
3. **Claim it.** `mt move MT-12 in_progress`, then a note saying what you plan to do.
4. **Work.** Add a note at real milestones only, like a decision, a blocker, or a finished part.
   Do not flood the ticket with notes.
5. **Hand off.** When a pull request exists, `mt link MT-12 --pr <url>`.
   Then `mt move MT-12 in_review` and add a note on what changed, how it was tested, and anything left.
6. **Done.** Move to `done` only when the user says so or the pull request is merged.
7. **Stop cleanly.** If you stop before finishing, leave a note on where things stand and what comes next, and leave the status as it is.

If you find a separate problem while working, file it instead of fixing it silently:
`mt add "<short title>" --project MT --kind bug --body "<what, where, how to reproduce>"`, then mention its id to the user.

## 6. Writing good tickets and notes

- Titles are short and start with a verb or a noun phrase: "Fix login redirect", "Table view sorting".
- Bodies say the goal, the acceptance checks, and any links. Use Markdown lists.
- Notes are one to three sentences in plain words, written for the next person, who may be another agent.
- Never put secrets, keys, passwords or personal data in tickets or notes.

## 7. Troubleshooting

| Error on stderr | Fix |
| --- | --- |
| `mt: Ticket MT-99 not found` | Wrong id or wrong project. Run `mt list --project MT --q <words>`. |
| `mt: unknown status ...`, `mt: unknown priority ...` or `mt: invalid due date ...` | Use one of the values in section 3. |
| `mt: unknown flag --x for mt <command>` | That command does not take that flag. Run `mt help <command>`. |
| `mt: refusing to delete without --yes ...` | You tried a destructive command. See section 4 before adding `--yes`. |
| A `409` conflict message | The project key or ref is taken. Pick another, or update the existing ticket. |
| A `422` validation message | The message names the bad field. Fix that field and retry once. |
| `mt: cannot reach <url>` | See section 1. Do not retry in a loop. |

For anything not covered here, run `mt help <command>`.

## 8. Connect the agent's instruction files

Agents read an instruction file at the start of every session.
Adding the tracking rules there is what makes every later session keep the board updated without being asked.
Offer this whenever the user sets up mintask for a repo, after `make-tickets` publishes a plan, or when a repo has no `mintask project:` line yet.
Always ask first, and never write to these files without a yes.

### 8a. Find the files in use

| Level | Claude Code | Codex and most other agents | Gemini CLI |
| --- | --- | --- | --- |
| Project (repo root) | `CLAUDE.md` | `AGENTS.md` | `GEMINI.md` |
| Global (all repos) | `~/.claude/CLAUDE.md` | `~/.codex/AGENTS.md` | `~/.gemini/GEMINI.md` |

- Use only files that already exist, plus the one your own agent reads.
  Do not create files for agents the user does not use.
- If a file only imports another one (for example `CLAUDE.md` containing `@AGENTS.md`), write to the imported file, so every agent that reads it gets the rules.
- If a block with the `mintask:tracking` marker already exists in a file, update it in place instead of adding a second one.
- Check for the marker in the file on disk (for example `grep -n "mintask:tracking" AGENTS.md`), not in the copy loaded into your context.
  Agents can strip HTML comments when they load instruction files, so the loaded copy may hide markers that are really there.

### 8b. Ask where to add it

Ask one question, with the `AskUserQuestion` tool when it is available:

- **This repo only (recommended for one repo)**: the full project block below goes in the repo's file.
- **Global rules plus this repo's key**: the global block goes in the global file once, and the repo's file gets only the short project line.
  Best when several repos use mintask, because the rules live in one place.
- **Skip**.

Never put a project key in a global file, because every repo would then report into that one project.

### 8c. The blocks

Replace `KEY` with the project key.
Show the user the exact text and the file path before writing.
Change nothing else in the file.

**Project block** (repo file, for "This repo only"):

```markdown
<!-- mintask:tracking -->
## Ticket tracking

This repo tracks work in mintask project KEY (mintask project: KEY).
Keep the board updated while you work, using the mintask-setup skill if you have it, or the `mt` CLI with `--json` otherwise.
- When you start a ticket, move it to in_progress with a short note on your plan.
- Add a short note at real milestones only, like a decision, a blocker or a finished part.
- When the work is ready for the user to check, move it to in_review with a note on what changed and how it was tested.
- Move a ticket to done only after the user approves it.
- Move work that gets put off to backlog with a note saying why.
- Add new work you find as a new ticket, and tell the user its id.
- If you stop mid-way, leave a note on where things stand and what comes next.
<!-- /mintask:tracking -->
```

**Global block** (global file, for "Global rules plus this repo's key"):

```markdown
<!-- mintask:tracking -->
## Ticket tracking (mintask)

When a repo's instruction file has a `mintask project: KEY` line, track work in that mintask project.
Keep the board updated while you work, using the mintask-setup skill if you have it, or the `mt` CLI with `--json` otherwise.
- When you start a ticket, move it to in_progress with a short note on your plan.
- Add a short note at real milestones only, like a decision, a blocker or a finished part.
- When the work is ready for the user to check, move it to in_review with a note on what changed and how it was tested.
- Move a ticket to done only after the user approves it.
- Move work that gets put off to backlog with a note saying why.
- Add new work you find as a new ticket, and tell the user its id.
- If you stop mid-way, leave a note on where things stand and what comes next.
Repos without that line are not tracked in mintask.
<!-- /mintask:tracking -->
```

**Project line** (repo file, with the global block):

```markdown
mintask project: KEY
```

### 8d. Confirm

After writing, tell the user which files changed.
Instructions are guidance, not a guarantee: in a long task an agent can still forget, so a quick look at the board after big pieces of work is still worthwhile.
