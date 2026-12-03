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
  "progress": null,
  "child_count": 0,
  "note_count": 1
}
```

`body` is Markdown; the app renders it, the API stores and returns it as written.
`progress` is set on milestone tickets only, as `{ "done": 3, "total": 7 }` counting their children.
`child_count` is the number of direct children of any status, on every kind of ticket.
`note_count` is the number of notes on the ticket.
`done_at` is set when the status becomes `done` and cleared when it leaves `done`.

## Projects

### `GET /api/v1/projects`

Returns `{ "projects": [ { "id", "key", "name", "created_at" } ] }`, sorted by key.

### `POST /api/v1/projects`

Body: `{ "key": "CB", "name": "CitedBy" }`.
The key is upper-cased.
A key is permanent once created, because ticket ids are built from it.
Returns `201` with `{ "project": { ... } }`, or `409` if the key is taken.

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

Returns `{ "tickets": [ ... ] }`.
Order: milestone in natural order (`M2` before `M10`, no milestone last), then `sort_order`, then number.

### `GET /api/v1/tickets/:id`

Returns `{ "ticket", "parent", "children", "notes" }`.
`parent` is a ticket or `null`, `children` is a list of tickets in list order, and `notes` is a list of `{ "id", "author", "text", "created_at" }` oldest first.

### `POST /api/v1/tickets`

Body: `project` and `title` are required.
Optional: `kind`, `status`, `priority`, `due_date`, `ref`, `milestone`, `parent`, `brief_path`, `pr_url`, `body`.
`parent` is a ticket address in the same project (`CB-3`, `CB:M0`) or a bare ref (`M0`).
`pr_url` must be an `http` or `https` URL.
The new ticket goes to the end of its status column.
Returns `201` with `{ "ticket": { ... } }`.

### `PATCH /api/v1/tickets/:id`

Body: any of `title`, `kind`, `status`, `priority`, `due_date`, `ref`, `milestone`, `parent`, `brief_path`, `pr_url`, `body`, `sort_order`.
At least one field is required.
`"priority": null` and `"due_date": null` clear them.
A ticket cannot be its own parent, and a parent must be in the same project.
Returns `{ "ticket": { ... } }`.

### `DELETE /api/v1/tickets/:id`

Deletes the ticket and its notes.
Its children stay, with their parent cleared.
Returns `{ "deleted": "CB-12" }`.
Ticket numbers are never reused, so `CB-12` stays unused after a delete.

### `POST /api/v1/tickets/:id/notes`

Body: `{ "text": "Opened PR, waiting on review." }`.
The note's author is the API key's name (notes written in the app use `me`).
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
    { "ref": "M0-1", "kind": "brief", "title": "workspace, tsconfig, oxlint, CI", "milestone": "M0", "parent": "M0", "sort_order": 1 }
  ]
}
```

Each item needs `ref` and `title`.
Optional: `kind`, `status`, `priority`, `due_date`, `milestone`, `parent` (the parent's ref), `brief_path`, `pr_url`, `body`, `sort_order`.
Up to 1,000 items and 4 MB per request; refs must be unique within the payload.
Split a bigger plan into several imports; each one is safe to re-run.

Rules:

- A ticket is matched by `ref` within the project.
- A new ref creates a ticket; `status` applies only then (default `backlog`).
- An existing ref updates its other fields if they differ, and never changes its status.
- A field left out of an item is not changed on an existing ticket.
- A parent ref must exist in the payload or already in the project.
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
