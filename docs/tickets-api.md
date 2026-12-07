# Tickets API (v1)

The mintask tickets API lets AI coding agents and the `mt` CLI list, read, create and move tickets.
It speaks JSON over HTTPS under `/api/v1`.

## Authentication

Every request sends a personal API key:

```
Authorization: Bearer mt_<random>
```

Create and revoke keys in the app, from the menu on the Tickets page header.
A key is shown once when it is created, then only its first 8 characters (its prefix).
Only a SHA-256 hash of the key is stored.
A missing, unknown or revoked key gets `401`.
You can have at most 20 active keys; creating a 21st gets `409` until you revoke one.
Deleting your mintask account does not revoke your API keys, so revoke them first.

Every request sees only the data of the user who owns the key.
Asking for another user's project or ticket returns `404`, exactly as if it did not exist.

## Conventions

- Request and response fields use `snake_case`.
- Timestamps are ISO 8601 strings in UTC.
- In a `PATCH` body, an absent field is left alone and `null` clears an optional field.
- An empty string on an optional text field counts as `null`.
- Status values are `backlog`, `todo`, `in_progress`, `in_review` and `done`.
  Inputs also accept `in-progress` and other spellings with dashes, spaces or capitals.
- Kind values are `milestone`, `brief`, `task` and `bug`.
  New tickets default to `task` and `backlog`.
- Priority values are `low`, `medium` and `high`, or `null` for no priority.
  Inputs also accept capitals, like `High`.
- `due_date` is a calendar date written `YYYY-MM-DD`, with no time or time zone, or `null`.
  It must be a real date, so `2026-02-30` is rejected.

## AI model header

Writes can name the AI model that made them with the request header `X-Mintask-Model`, for example `X-Mintask-Model: claude-opus-5-5`.
It works on `POST /api/v1/tickets`, `PATCH /api/v1/tickets/:id`, `POST /api/v1/tickets/:id/notes` and `POST /api/v1/tickets/import`.
The value is 1 to 64 characters of letters, digits and `. _ : / @ + -`, starting with a letter or digit.
Any other value fails with `422 validation_failed` and the message `X-Mintask-Model: use 1 to 64 characters: letters, digits and . _ : / @ + -, starting with a letter or digit`.
Without the header, the write names no model.

A note stores the model of its writer.
A ticket's `model` is the model of its latest change that named one: a create, a patch, an import that created or updated it, or a note with a model.
A write without a model, including any edit in the app, leaves the ticket's `model` as it was.
A ticket's `models` lists every model that ever made such a change to it, each once, in the order they first appeared.
A write with a model already in the list leaves the list as it was, and so does a write without a model.

## Addressing tickets

A ticket is addressed in a path in one of two ways:

- `KEY-NUMBER`, for example `CB-12`.
- `KEY:ref`, for example `CB:M0-2`.

Project keys are 2 to 6 letters and are matched without regard to case.
A ref is a stable import key: letters, digits, dot, dash or underscore, up to 64 characters, starting with a letter or digit (for example `M0`, `M1a`, `M3b-2`).
Refs are unique within a project.
Ticket numbers start at 1 in each project and never repeat; a failed create can leave a gap.

## Errors

Every error has this shape:

```json
{ "error": { "code": "not_found", "message": "Ticket CB-99 not found" } }
```

| Status | Code | When |
| --- | --- | --- |
| 400 | `bad_request` | The body is not JSON, or a path id cannot be parsed. |
| 401 | `unauthorized` | The key is missing, unknown or revoked. |
| 404 | `not_found` | The project or ticket does not exist for this key's owner. |
| 409 | `conflict` | A project key or ticket ref is already taken, or you already have 20 active keys. |
| 413 | `payload_too_large` | The request body is larger than 1 MB (4 MB for import). |
| 422 | `validation_failed` | The input breaks a rule; the message names the field. |
| 428 | `confirmation_required` | A project delete without a matching `X-Confirm-Project` header. |
| 500 | `internal` | Something went wrong on the server. |

## Ticket object

```json
{
  "id": "6f1c0e8e-...",
  "key": "CB-12",
  "project": "CB",
  "number": 12,
  "ref": "M0-2",
  "kind": "brief",
  "title": "db roles and RLS",
  "body": "Short markdown.",
  "status": "in_progress",
  "priority": "high",
  "due_date": "2026-12-31",
  "milestone": "M0",
  "parent_id": "0b7d...",
  "parent": "CB-1",
  "brief_path": "briefs/M0-2.md",
  "pr_url": "https://github.com/acme/citedby/pull/4",
  "sort_order": 2,
  "created_at": "2026-12-02T10:00:00.000Z",
  "updated_at": "2026-12-02T11:30:00.000Z",
  "done_at": null,
  "model": "claude-opus-5-5",
  "models": ["gpt-5.1", "claude-opus-5-5"],
  "progress": null,
  "child_count": 0,
  "note_count": 1,
  "blocked_by": ["CB-9", "CB-11"],
  "blocked": true
}
```

`body` is Markdown; the app renders it, the API stores and returns it as written.
`progress` is set on milestone tickets only, as `{ "done": 3, "total": 7 }` counting their children.
`child_count` is the number of direct children of any status, on every kind of ticket.
`note_count` is the number of notes on the ticket.
`done_at` is set when the status becomes `done` and cleared when it leaves `done`.
`model` is the AI model of the ticket's latest change that named one, or `null` (see [AI model header](#ai-model-header)).
`models` is every AI model that ever changed the ticket or wrote a note on it, first seen first, without duplicates; it is `[]` when none has.
`blocked_by` lists the keys of the tickets this one waits on, by number; it is `[]` when there are none.
`blocked` is `true` while at least one of those blockers is not yet cleared.

### Milestone label and parent

A ticket belongs to a milestone when that milestone is its parent, and its `milestone` label always names the same milestone.
A milestone's name is its `ref`, or its own `milestone` value when it has no ref.
No two milestones in a project share a name.
Creating, updating or importing a milestone whose name another milestone in the project already has is a `422 validation_failed` that names the clash.
That covers a new milestone, a rename, and a ticket turned into a milestone.
Every write (create, update and import) keeps the label and the parent in sync for tickets that are not milestones themselves:

- Setting `parent` to a milestone sets `milestone` to that milestone, also when the same write sends `milestone` as `null` or empty; a different, non-empty `milestone` in the same write is a `422 validation_failed`.
- Setting `milestone` to a milestone's name, without a `parent`, makes that milestone the parent, unless the current parent is not a milestone (such as a brief).
- Setting `milestone` to a name no milestone has, or to `null`, takes the ticket out of its milestone parent.
- Clearing `parent` clears a `milestone` that named the old milestone parent.
- Clearing a parent that is not a milestone (such as a brief) makes the milestone the label names the new parent: the stored label when the write leaves out `milestone`, or the sent `milestone` when it names a milestone.
- Sending `parent: null` with a `milestone` naming a milestone is a `422 validation_failed` when the ticket has no parent or its parent is a milestone, including on create.
- Sending `parent: null` with a `milestone` no milestone has is always fine.
- Setting `parent` to a ticket that is not a milestone leaves `milestone` as it is.

Changes to a milestone itself carry over, in the same write, to every ticket in the project (other than milestones) that is its child or carries its name as label, such as a ticket under one of its briefs:

- Renaming it (a new `ref`, or a new `milestone` value when it has no ref) gives those tickets the new name.
- Changing its `kind` away from `milestone`, by update or import, clears their labels; its children keep it as their parent.
- Deleting it clears their labels, and its children lose their `parent`.
- A ticket whose label names another milestone is left alone.

### Blockers

A ticket can wait on other tickets in the same project, of any kind and any milestone.
A blocker is **cleared** once its status is `in_review` or `done`; a ticket is blocked while any blocker is not cleared.
A ticket is **ready** when its status is `todo`, it is not a milestone, and it is not blocked.
Only direct blockers count: a blocker's own blockers do not matter.
Deleting either ticket removes the link.

Every write refuses, with `422`, a ticket that blocks itself, a blocker in another project, and a list that would form a loop.
A loop message names the loop, for example `blocked_by: would create a loop: CB-2 → CB-1 → CB-2`.

## Projects

### `GET /api/v1/projects`

Returns `{ "projects": [ … ] }`, most recent activity first (ties by key).
Each project has its `id`, `key`, `name` and `created_at`, plus a summary of its tickets:

| Field | Meaning |
|---|---|
| `counts` | Tickets per status: `{ "backlog", "todo", "in_progress", "in_review", "done" }`. Milestones count as tickets. |
| `total` | All tickets in the project. |
| `done` | Tickets with status `done`. |
| `current_milestone` | The earliest milestone that is not done, or `null` when every milestone is done or there are none. Milestones are ordered by the number in their ref, so `M2` comes before `M10`. Shape: `{ "key", "ref", "title", "progress": { "done", "total" } }`, where `progress` counts the milestone's direct children. |
| `milestones` | Every milestone in the project, done ones included, in the same order as `current_milestone` uses: by the number in the ref (`M2` before `M10`), then refs without a number, then milestones without a ref. Each is `{ "key", "ref", "name", "title", "status", "progress": { "done", "total" } }`, where `name` is the milestone's ref, else its label (the value the board's `?milestone=` filter takes), with `progress` as in `current_milestone`. An empty list when the project has no milestones. |
| `last_activity_at` | When a ticket in the project last changed; the project's `created_at` when it has no tickets. |
| `models` | Every AI model seen on the project's tickets, without duplicates, sorted. |

```json
{
  "projects": [
    {
      "id": "6f1c…",
      "key": "CB",
      "name": "Checkout",
      "created_at": "2026-11-02T09:15:00.000Z",
      "counts": { "backlog": 1, "todo": 6, "in_progress": 2, "in_review": 1, "done": 31 },
      "total": 41,
      "done": 31,
      "current_milestone": {
        "key": "CB-40",
        "ref": "M4",
        "title": "Saved carts",
        "progress": { "done": 3, "total": 9 }
      },
      "milestones": [
        { "key": "CB-31", "ref": "M3", "name": "M3", "title": "Guest checkout", "status": "done", "progress": { "done": 7, "total": 7 } },
        { "key": "CB-40", "ref": "M4", "name": "M4", "title": "Saved carts", "status": "in_progress", "progress": { "done": 3, "total": 9 } }
      ],
      "last_activity_at": "2026-12-06T14:25:00.000Z",
      "models": ["claude-opus-5-5", "claude-sonnet-5"]
    }
  ]
}
```

### `POST /api/v1/projects`

Body: `{ "key": "CB", "name": "CitedBy" }`.
The key is upper-cased.
A key is permanent once created, because ticket ids are built from it.
Returns `201` with `{ "project": { ... } }`, or `409` if the key is taken.

### `PATCH /api/v1/projects/:key`

Renames a project.
`:key` is the project key, matched without regard to case.
Body: `{ "name": "CitedBy web" }`, with the same name rules as create (1 to 80 characters after trimming).
Only the name changes.
The key is permanent, so a body that includes `key` (or any other field) is refused with `422`.
Returns `{ "project": { ... } }`.

### `DELETE /api/v1/projects/:key`

Deletes a project together with all of its tickets and their notes.
This can't be undone.
The request must repeat the key in the header `X-Confirm-Project: CB` (matched without regard to case).
Without it, or with a different key, the server answers `428` with code `confirmation_required` and deletes nothing.
This keeps a stray or guessed request, for example from an agent, from wiping a project.

```sh
curl -X DELETE https://<host>/api/v1/projects/CB \
  -H "Authorization: Bearer $MINTASK_API_KEY" \
  -H "X-Confirm-Project: CB"
```

Returns `{ "deleted": "CB", "tickets": 12 }`, where `tickets` is how many tickets went with it.
After a delete, the key is free again, and a new project with that key starts numbering at 1.

Both return `422` when `:key` is not a valid key (2 to 6 letters), and `404` when you have no project with that key, including when another user owns one with the same key.

## Tickets

### `GET /api/v1/tickets`

Query parameters, all optional:

| Parameter | Example | Meaning |
| --- | --- | --- |
| `project` | `CB` | One project only. |
| `status` | `todo,in_progress` | Any of these statuses. |
| `kind` | `brief` or `brief,task` | Any of these kinds. |
| `priority` | `high` or `high,medium` | Any of these priorities. |
| `milestone` | `M0` | Exact milestone. |
| `q` | `rls` | Case-insensitive text match on title, body and ref. |
| `ready` | `true` | Only [ready](#blockers) tickets. Combines with `project` and `milestone`; `false` means no filter. |

Returns `{ "tickets": [ ... ] }`.
Order: milestone in natural order (`M2` before `M10`, no milestone last), then `sort_order`, then number.

### `GET /api/v1/tickets/:id`

Returns `{ "ticket", "parent", "children", "blockers", "blocks", "notes" }`.
`parent` is a ticket or `null`, `children` is a list of tickets in list order, and `notes` is a list of `{ "id", "author", "model", "text", "created_at" }` oldest first.
`blockers` is the tickets this one waits on, and `blocks` is the tickets that wait on this one; both are full ticket objects in list order, and `[]` when there are none.
A note's `model` is the AI model that wrote it, or `null`.

### `POST /api/v1/tickets`

Body: `project` and `title` are required.
Optional: `kind`, `status`, `priority`, `due_date`, `ref`, `milestone`, `parent`, `blocked_by`, `brief_path`, `pr_url`, `body`.
`parent` is a ticket address in the same project (`CB-3`, `CB:M0`) or a bare ref (`M0`).
`blocked_by` is a list of blockers in the same forms as `parent`, for example `["CB-3", "CB:M0-1", "M0-2"]`.
Entries naming the same ticket count once, and a list can hold at most 50 entries.
An entry that is not found, or is in another project, is refused with `422` (see [Blockers](#blockers)).
`pr_url` must be an `http` or `https` URL.
The new ticket goes to the end of its status column.
Returns `201` with `{ "ticket": { ... } }`.

### `PATCH /api/v1/tickets/:id`

Body: any of `title`, `kind`, `status`, `priority`, `due_date`, `ref`, `milestone`, `parent`, `blocked_by`, `brief_path`, `pr_url`, `body`, `sort_order`.
At least one field is required.
`"priority": null` and `"due_date": null` clear them.
A ticket cannot be its own parent, and a parent must be in the same project.
`blocked_by` takes the same forms and limits as on create and replaces the whole list; `[]` clears it, and leaving it out keeps it.
A ticket cannot block itself, and a list that would form a loop is refused with `422` naming the loop.
Returns `{ "ticket": { ... } }`.

### `DELETE /api/v1/tickets/:id`

Deletes the ticket and its notes.
Its children stay, with their parent cleared.
Returns `{ "deleted": "CB-12" }`.
Ticket numbers are never reused, so `CB-12` stays unused after a delete.

### `POST /api/v1/tickets/:id/notes`

Body: `{ "text": "Opened PR, waiting on review." }`.
The note's author is the API key's name (notes written in the app use `me`).
With an `X-Mintask-Model` header, the note stores that model, the ticket's `model` becomes it too, and it joins the ticket's `models` if it is not there yet.
Returns `201` with `{ "note": { ... } }`.

## Import

### `POST /api/v1/tickets/import`

Add `?dry_run=1` to see what would change without writing anything.

Body:

```json
{
  "project": "CB",
  "tickets": [
    { "ref": "M0", "kind": "milestone", "title": "Foundation and contracts", "milestone": "M0", "body": "Goal: ..." },
    { "ref": "M0-1", "kind": "brief", "title": "workspace, tsconfig, oxlint, CI", "milestone": "M0", "parent": "M0", "sort_order": 1 },
    { "ref": "M0-2", "kind": "brief", "title": "db roles and RLS", "milestone": "M0", "parent": "M0", "blocked_by": ["M0-1"], "sort_order": 2 }
  ]
}
```

Each item needs `ref` and `title`.
Optional: `kind`, `status`, `priority`, `due_date`, `milestone`, `parent` (the parent's ref), `blocked_by` (a list of blocker refs), `brief_path`, `pr_url`, `body`, `sort_order`.
Up to 1,000 items and 4 MB per request; refs must be unique within the payload.
Split a bigger plan into several imports; each one is safe to re-run.

Rules:

- A ticket is matched by `ref` within the project.
- A new ref creates a ticket; `status` applies only then (default `backlog`).
- An existing ref updates its other fields if they differ, and never changes its status.
- A field left out of an item is not changed on an existing ticket.
- A parent ref must exist in the payload or already in the project.
- Each `blocked_by` entry is a ref, never a key, and must exist in the payload or already in the project; an unknown ref or a ticket blocking itself is refused with `422`.
- `blocked_by` replaces the ticket's whole list, up to 50 entries; `[]` clears it, and leaving it out keeps the current list.
- Loops are checked over the project's links as they would be after the import, before anything is written; a loop is refused with `422` naming it by ref (or by key for a ticket without a ref), for example `tickets[0].blocked_by: would create a loop: M0-2 → M0-1 → M0-2`.
- A different `blocked_by` list counts as `updated`; the same list in any order counts as `unchanged`.
- The whole import is written in one transaction: all of it lands or none of it does.
- Running the same import twice reports every ticket as unchanged the second time.

Response:

```json
{
  "dry_run": false,
  "created": 2,
  "updated": 0,
  "unchanged": 0,
  "results": [
    { "ref": "M0", "key": "CB-1", "action": "created" },
    { "ref": "M0-1", "key": "CB-2", "action": "created" }
  ]
}
```

In a dry run, `key` is `null` for tickets that would be created.
