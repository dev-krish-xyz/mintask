---
name: make-tickets
description: Break a plan, spec, or the current conversation into tracer-bullet tickets with blocking edges, then publish them to the user's mintask board with `mt import`, as one milestone with its slices underneath.
allowed-tools: Bash(date:*), Bash(mt projects:*), Bash(mt list:*), Bash(mt show:*), Bash(mt board:*), Bash(mt help:*)
---

> This skill is Matt Pocock's `to-tickets` skill, copied in full below (MIT licence, see `LICENSE-to-tickets`), with a mintask section added at the end.
>
> **The tracker is always mintask.**
> Do not ask the user to run `/setup-matt-pocock-skills`, and do not use triage labels, `.scratch/` files or GitHub issues.
> Do steps 1 to 4 below exactly as written.
> Replace step 5 with **"Publish to mintask"** at the end of this file.
> Where the two disagree, the mintask section wins.
> Use the `mintask-setup` skill for `mt` commands, connection errors and project lookup.
>
> **When a `make-spec` spec exists** (in `notes/plans/`), read it first in step 1.
> Build the tickets from its Pieces and file ownership, its Acceptance checks and the blockers each piece names.
> Publish each ticket's blockers as real `blocked_by` links in the import (step 5d), not as text in the body.

# To Tickets

Break a plan, spec, or conversation into a set of **tickets**: tracer-bullet vertical slices, each declaring the tickets that **block** it.

The issue tracker and triage label vocabulary should have been provided to you. If not, tell the user to run `/setup-matt-pocock-skills`.

## Process

### 1. Gather context

Work from whatever is already in the conversation context. If the user passes a reference (a spec path, an issue number or URL) as an argument, fetch it and read its full body and comments.

### 2. Explore the codebase (optional)

If you have not already explored the codebase, do so to understand the current state of the code. Ticket titles and descriptions should use the project's domain glossary vocabulary, and respect ADRs in the area you're touching.

Look for opportunities to prefactor the code to make the implementation easier. "Make the change easy, then make the easy change."

### 3. Draft vertical slices

Break the work into **tracer bullet** tickets.

<vertical-slice-rules>

- Each slice cuts a narrow but COMPLETE path through every layer (schema, API, UI, tests): vertical, NOT a horizontal slice of one layer
- A completed slice is demoable or verifiable on its own
- Each slice is sized to fit in a single fresh context window
- Any prefactoring should be done first

</vertical-slice-rules>

Give each ticket its **blocking edges**: the other tickets that must complete before it can start. A ticket with no blockers can start immediately.

**Wide refactors are the exception to vertical slicing.** A **wide refactor** is one mechanical change (rename a column, retype a shared symbol) whose **blast radius** fans across the whole codebase, so a single edit breaks thousands of call sites at once and no vertical slice can land green. Don't force it into a tracer bullet; sequence it as **expand–contract**. First expand: add the new form beside the old so nothing breaks. Then migrate the call sites over in batches sized by blast radius (per package, per directory), each batch its own ticket blocked by the expand, keeping CI green batch to batch because the old form still exists. Finally contract: delete the old form once no caller remains, in a ticket blocked by every migrate batch. When even the batches can't stay green alone, keep the sequence but let them share an integration branch that all block a final integrate-and-verify ticket; green is promised only there.

### 4. Quiz the user

Present the proposed breakdown as a numbered list. For each ticket, show:

- **Title**: short descriptive name
- **Blocked by**: which other tickets (if any) must complete first
- **What it delivers**: the end-to-end behaviour this ticket makes work

Ask the user:

- Does the granularity feel right? (too coarse / too fine)
- Are the blocking edges correct: does each ticket only depend on tickets that genuinely gate it?
- Should any tickets be merged or split further?

Iterate until the user approves the breakdown.

### 5. Publish the tickets to the configured tracker

Publish the approved tickets. **How** depends on the tracker `/setup-matt-pocock-skills` configured; the tickets are the same either way, only the shape of the blocking edges changes:

- **Local files** → write one file per ticket under `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01` in dependency order (blockers first). Each file's "Blocked by" lists the numbers/titles it depends on. Use the per-ticket file template below: one ticket per file, never a single combined file.
- **A real issue tracker (GitHub, Linear, …)** → publish one issue per ticket in dependency order (blockers first) so each ticket's blocking edges can reference real identifiers. Use the platform's native blocking relationship where it has one; otherwise set each ticket's "Blocked by" to the blocking issues. If the source was an existing issue, make each ticket its sub-issue (tracker doc's operation). Apply the `ready-for-agent` triage label unless instructed otherwise; the tickets are agent-grabbable by construction.

Work the **frontier**: any ticket whose blockers are all cleared (in review or done). With mintask, `mt ready` lists it. For a purely linear chain that means top to bottom.

Do NOT close or modify any parent issue.

<local-ticket-template>

# <NN>: <Ticket title>

**What to build:** the end-to-end behaviour this ticket makes work, from the user's perspective, not a layer-by-layer implementation list.

**Blocked by:** the numbers/titles of the tickets that gate this one, or "None (can start immediately)".

**Status:** ready-for-agent

- [ ] Acceptance criterion 1
- [ ] Acceptance criterion 2

</local-ticket-template>

<issue-template>

## Parent

A reference to the parent issue on the tracker (if the source was an existing issue, otherwise omit this section).

## What to build

The end-to-end behaviour this ticket makes work, from the user's perspective, not layer-by-layer implementation.

## Acceptance criteria

- [ ] Criterion 1
- [ ] Criterion 2

## Blocked by

- A reference to each blocking ticket, or "None (can start immediately)". Omit this section when blockers were set as native edges.

</issue-template>

In either form, avoid specific file paths or code snippets: they go stale fast. Exception: if a prototype produced a snippet that encodes a decision more precisely than prose can (state machine, reducer, schema, type shape), inline it and note briefly that it came from a prototype. Trim to the decision-rich parts, not a working demo, just the important bits.

---

## Publish to mintask (replaces step 5)

Publish only after the user has approved the breakdown in step 4.

### 5a. Connect and pick the project

1. Run `mt projects --json`.
   If it fails, follow section 1 of the `mintask-setup` skill and stop until it works.
2. Use the project named by a `mintask project: KEY` line in the repo's `CLAUDE.md` or `AGENTS.md`.
   Otherwise ask the user which project to use.
3. Create a new project with `mt project add KEY "Name"` only after the user confirms the key and the name, because a key can never change.

### 5b. Pick an unused milestone id

1. Run `mt list --project KEY --kind milestone --json` and collect milestone values shaped like `M<number>`.
2. Use the next number up, for example `M3` when `M2` is the highest.
   If the plan already names its milestone and that id is not taken, use it.
3. Every `ref` in the import must be new to the project.
   An existing ref is updated instead of created, which would overwrite someone's ticket.

### 5c. Ask for the deadline

Ask the user one question: when should this work be finished?

1. Get today's real date with `date +%F`. Never guess the date.
2. Offer these options, each showing its actual date:
   - **Today** (`YYYY-MM-DD`)
   - **In 1 week** (today plus 7 days)
   - **In 2 weeks** (today plus 14 days)
   - **No deadline**
   - Any other date the user types.
   If the plan already states an overall deadline, offer that date first and mark it as recommended.
3. Ask with the `AskUserQuestion` tool when it is available, as a single-choice question; its "Other" answer covers a typed date.
   Without that tool, ask in chat as a numbered list and wait for the answer.
4. Turn a typed answer like "Dec 20" or "next Monday" into `YYYY-MM-DD`.
   If it is not a real calendar date, or is before today, ask again.

Apply the answer:

- The milestone ticket and every `todo` slice get the deadline as their `due_date`.
- `backlog` slices get no due date, because they are not part of this round.
- A date the plan gives for a specific ticket wins over the deadline for that ticket.
  If such a date falls after the deadline, point it out to the user in the preview.
- **No deadline** means no ticket gets a due date, unless the plan gives one.

### 5d. Map each ticket to mintask fields

Create one **milestone ticket** for the whole plan, then one ticket per approved slice under it.

| Field | Milestone ticket | Slice ticket |
| --- | --- | --- |
| `ref` | `M3` | `M3-1`, `M3-2`, ... numbered in dependency order, blockers first |
| `kind` | `milestone` | `task`, or `bug` when the slice fixes broken behaviour |
| `title` | The plan's name | The approved ticket title |
| `milestone` | `M3` | `M3` |
| `parent` | none | `M3` |
| `sort_order` | `0`, so it lists before its slices | Same as the slice number |
| `status` | `todo` | `todo` for work in this plan, `backlog` for work the plan defers, marks optional, or puts out of scope |
| `priority` | none | `high` if other tickets are blocked by it or it sits on the critical path, `medium` by default, `low` for nice-to-haves |
| `due_date` | The deadline from 5c | The deadline from 5c for `todo` slices, none for `backlog` slices, or the plan's own date for that ticket |
| `brief_path` | Path of the plan or spec file, if there is one | Same path |
| `blocked_by` | none | Refs of the slices that gate it, like `["M3-1", "M3-2"]`; leave it out when nothing blocks it |
| `pr_url` | none | none |

Deferred work still becomes tickets, in `backlog`, so nothing from the plan is lost.

**Slice ticket body** (Markdown):

```markdown
The end-to-end behaviour this ticket makes work, from the user's perspective, in one or two sentences.

**Done when:**
- [ ] A check someone can prove with a test, a command or a demo step
- [ ] Another check

**Verify:** how to prove it works, such as the test command or the demo steps.

**Out of scope:** only when there is a real risk of the work creeping; otherwise leave this line out.
```

Rules for the body:

- Start with the "what to build" sentence itself, with no label, because the board shows the first lines of the body as the card preview.
- Put blockers only in `blocked_by`, never as a "Blocked by" line in the body. The board shows them, and `mt ready` lists what can start.
- Every "Done when" item must be observable and testable. Rewrite vague items like "works well" into checks.
- Drop the `Status: ready-for-agent` line and the "Parent" section from the original templates. mintask's status and parent fields replace them.
- Keep the original rule about file paths and code snippets.

**Milestone ticket body**: when a `make-spec` spec exists, the spec's file path and a one-paragraph summary of it; otherwise the plan's goal in two or three sentences.
Then a Markdown list with one item per slice in build order, like `- M3-1: Cache tickets locally`.
Use list items, because plain lines separated by single newlines run together into one paragraph on the board.

### 5e. Preview, then import

1. Write the import as JSON to a temporary file outside the repo.
   Build it with a JSON tool (for example `node -e` with `JSON.stringify`) so newlines and quotes in bodies are escaped correctly.

   ```json
   {
     "project": "MT",
     "tickets": [
       { "ref": "M3", "kind": "milestone", "title": "Offline mode", "milestone": "M3", "sort_order": 0, "status": "todo", "due_date": "2026-12-19", "brief_path": "plans/offline.md", "body": "Goal: ..." },
       { "ref": "M3-1", "kind": "task", "title": "Cache tickets locally", "milestone": "M3", "parent": "M3", "sort_order": 1, "status": "todo", "priority": "high", "due_date": "2026-12-19", "brief_path": "plans/offline.md", "body": "Tickets load from a local cache when offline. ..." },
       { "ref": "M3-2", "kind": "task", "title": "Sync queue", "milestone": "M3", "parent": "M3", "sort_order": 2, "status": "todo", "priority": "medium", "due_date": "2026-12-19", "brief_path": "plans/offline.md", "blocked_by": ["M3-1"], "body": "Edits made offline sync when the connection returns. ..." }
     ]
   }
   ```

2. Run `mt import FILE --dry-run`.
   Every line must say `created`.
   If any line says `updated` or `unchanged`, a ref is already taken: go back to 5b and pick a new milestone id.
3. Show the user the dry run: the milestone id, the deadline, how many tickets go to `todo` and how many to `backlog`, and the list.
4. Run `mt import FILE` only after the user says yes.
5. Run `mt board --project KEY` and tell the user the milestone ticket's id (like `MT-23`).
   The tickets are on their board now, and the milestone's progress ring fills as slices reach `done`.

### 5f. Keep the board updated from now on

Follow section 8 of the `mintask-setup` skill: offer to add the ticket tracking rules and this project's key to the user's instruction file (`CLAUDE.md`, `AGENTS.md` or `GEMINI.md`, at project or global level), and write only after the user agrees.
Skip this step if the repo's instruction file already has a `mintask project:` line for this project.

This is what makes later sessions update the board without being asked, because agents read those files at the start of every session.
