#!/usr/bin/env node
// mt: a small command line client for the mintask tickets API (docs/tickets-api.md).
// Standalone on purpose: Node 20+ built-ins only, no dependencies.

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import readline from "node:readline"
import { parseArgs } from "node:util"

const VERSION = "0.1.0"
const DEFAULT_URL = "https://mintask.vercel.app"
const TIMEOUT_MS = 30_000

const STATUSES = ["backlog", "todo", "in_progress", "in_review", "done"]
const OPEN_STATUSES = ["todo", "in_progress", "in_review"]
const KINDS = ["milestone", "brief", "task", "bug"]
const PRIORITIES = ["low", "medium", "high"]

const ID_BY_NUMBER = /^[A-Za-z]{2,6}-\d{1,9}$/
const ID_BY_REF = /^[A-Za-z]{2,6}:[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const PROJECT_KEY = /^[A-Za-z]{2,6}$/

class CliError extends Error {}

function fail(message) {
  throw new CliError(message)
}

// The API key is scrubbed from everything mt writes, as a last line of defense.
let secret = ""

function scrub(text) {
  return secret.length >= 4 ? text.split(secret).join("***") : text
}

function print(lines) {
  if (lines.length === 0) return
  process.stdout.write(scrub(lines.join("\n")) + "\n")
}

// ---------------------------------------------------------------- config

function configPath() {
  return path.join(os.homedir(), ".config", "mintask", "config.json")
}

function readConfigFile() {
  const file = configPath()
  let text
  try {
    text = fs.readFileSync(file, "utf8")
  } catch (error) {
    if (error.code === "ENOENT") return {}
    fail(`cannot read ${file} (${error.code ?? "read error"})`)
  }
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === "object" ? parsed : {}
  } catch {
    fail(`${file} is not valid JSON`)
  }
}

function normalizeUrl(raw) {
  const value = String(raw).trim().replace(/\/+$/, "")
  let url
  try {
    url = new URL(value)
  } catch {
    fail(`invalid URL: ${value}`)
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    fail(`invalid URL: ${value} (use http or https)`)
  }
  return value
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

/** True for plain http to anything other than this machine. */
function isPlainHttpRemote(value) {
  const url = new URL(value)
  return url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname)
}

function loadConfig() {
  const env = process.env
  const file = env.MINTASK_URL && env.MINTASK_API_KEY ? {} : readConfigFile()
  const url = normalizeUrl(env.MINTASK_URL || file.url || DEFAULT_URL)
  const key = env.MINTASK_API_KEY || (typeof file.api_key === "string" ? file.api_key : "")
  return { url, key: key.trim() }
}

function writeConfig(url, key) {
  const file = configPath()
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.chmodSync(dir, 0o700)
  fs.writeFileSync(file, JSON.stringify({ url, api_key: key }, null, 2) + "\n", {
    mode: 0o600,
  })
  fs.chmodSync(file, 0o600)
  return file
}

// ---------------------------------------------------------------- http

async function api(cfg, method, apiPath, body, { inLogin = false, headers = {} } = {}) {
  if (!cfg.key) fail("no API key (set MINTASK_API_KEY or run mt login)")
  secret = cfg.key

  const init = {
    method,
    headers: {
      ...headers,
      authorization: `Bearer ${cfg.key}`,
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": `mt/${VERSION}`,
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }
  if (body !== undefined) {
    init.body = typeof body === "string" ? body : JSON.stringify(body)
  }

  let response
  let text
  try {
    response = await fetch(`${cfg.url}/api/v1${apiPath}`, init)
    text = await response.text()
  } catch (error) {
    if (error?.name === "TimeoutError") {
      fail(`cannot reach ${cfg.url} (no answer after ${TIMEOUT_MS / 1000}s)`)
    }
    fail(`cannot reach ${cfg.url}`)
  }

  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }

  if (!response.ok) {
    if (response.status === 401) {
      fail(
        inLogin
          ? `unauthorized (${cfg.url} rejected this key)`
          : "unauthorized (check MINTASK_API_KEY or run mt login)",
      )
    }
    const message = data?.error?.message
    fail(typeof message === "string" && message ? message : `request failed with HTTP ${response.status}`)
  }
  if (!data || typeof data !== "object") {
    fail(`unexpected response from ${cfg.url} (HTTP ${response.status}, not JSON)`)
  }
  return data
}

// ---------------------------------------------------------------- input

function ticketId(raw) {
  const value = String(raw ?? "").trim()
  if (ID_BY_NUMBER.test(value) || ID_BY_REF.test(value)) return value
  fail(`invalid ticket id '${value}' (use KEY-NUMBER like CB-12 or KEY:REF like CB:M0-2)`)
}

function ticketPath(id) {
  return `/tickets/${encodeURIComponent(ticketId(id))}`
}

function normalizeStatus(raw) {
  const value = String(raw).trim().toLowerCase().replace(/[\s-]+/g, "_")
  if (STATUSES.includes(value)) return value
  fail(`unknown status '${String(raw).trim()}' (use one of: ${STATUSES.join(", ")})`)
}

function normalizeKind(raw) {
  const value = String(raw).trim().toLowerCase()
  if (KINDS.includes(value)) return value
  fail(`unknown kind '${String(raw).trim()}' (use one of: ${KINDS.join(", ")})`)
}

function normalizePriority(raw) {
  const value = String(raw).trim().toLowerCase()
  if (PRIORITIES.includes(value)) return value
  fail(`unknown priority '${String(raw).trim()}' (use one of: ${PRIORITIES.join(", ")})`)
}

// A real calendar date written YYYY-MM-DD; the server checks it again.
function dueDate(raw) {
  const value = String(raw).trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (match) {
    const [year, month, day] = match.slice(1).map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) {
      return value
    }
  }
  fail(`invalid due date '${value}' (use a real date as YYYY-MM-DD, like 2026-12-31)`)
}

function splitList(raw) {
  return String(raw)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
}

// Empty strings clear optional fields.
function orNull(value) {
  return value === "" ? null : value
}

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin
    let buffer = ""
    process.stderr.write(prompt)
    stdin.setRawMode(true)
    stdin.setEncoding("utf8")
    stdin.resume()

    const finish = (error) => {
      stdin.removeListener("data", onData)
      stdin.setRawMode(false)
      stdin.pause()
      process.stderr.write("\n")
      if (error) reject(error)
      // Drop terminal escape sequences (bracketed paste) and other control characters.
      else resolve(buffer.replace(/\x1b\[[0-9;]*[~A-Za-z]/g, "").replace(/[\x00-\x1f\x7f]/g, ""))
    }

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") return finish()
        if (ch === "\u0003") return finish(new CliError("cancelled"))
        if (ch === "\u007f" || ch === "\b") {
          buffer = buffer.slice(0, -1)
          continue
        }
        buffer += ch
      }
    }
    stdin.on("data", onData)
  })
}

function readLine() {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, terminal: false })
    let line = null
    rl.once("line", (value) => {
      line = value
      rl.close()
    })
    rl.once("close", () => resolve(line ?? ""))
  })
}

function ask(question) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr })
    let answered = false
    rl.on("SIGINT", () => {
      rl.close()
      reject(new CliError("cancelled"))
    })
    rl.question(question, (answer) => {
      answered = true
      rl.close()
      resolve(answer)
    })
    rl.once("close", () => {
      if (!answered) resolve("")
    })
  })
}

// ---------------------------------------------------------------- output

function dash(value) {
  return value === null || value === undefined || value === "" ? "-" : String(value)
}

function oneLine(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
}

function stamp(iso) {
  return typeof iso === "string" && iso.length >= 16 ? iso.slice(0, 16).replace("T", " ") : dash(iso)
}

// Pads every column but the last to its widest cell.
function table(rows, indent = "") {
  const widths = []
  for (const row of rows) {
    row.forEach((cell, i) => {
      if (i < row.length - 1) widths[i] = Math.max(widths[i] ?? 0, cell.length)
    })
  }
  return rows.map(
    (row) => indent + row.map((cell, i) => (i < row.length - 1 ? cell.padEnd(widths[i]) : cell)).join("  ").trimEnd(),
  )
}

function ticketRow(ticket) {
  return [dash(ticket.key), dash(ticket.status), dash(ticket.milestone), dash(ticket.ref), oneLine(ticket.title)]
}

function ticketLines(tickets, indent = "") {
  return table(tickets.map(ticketRow), indent)
}

// Linked tickets in mt show: key, status and title.
function linkLines(tickets, indent = "") {
  return table(tickets.map((t) => [dash(t.key), dash(t.status), oneLine(t.title)]), indent)
}

// "cli-agent" or, when the note names its model, "cli-agent (claude-opus-5-5)".
function noteAuthor(note) {
  return note.model ? `${dash(note.author)} (${note.model})` : dash(note.author)
}

function noteLines(notes, indent = "") {
  const width = Math.max(0, ...notes.map((note) => noteAuthor(note).length))
  return notes.map((note) => {
    const prefix = `${indent}${stamp(note.created_at)}  ${noteAuthor(note).padEnd(width)}  `
    const text = String(note.text ?? "").replace(/\n/g, `\n${" ".repeat(prefix.length)}`)
    return prefix + text
  })
}

function naturalCompare(a, b) {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" })
}

// ---------------------------------------------------------------- commands

const PROJECT_FLAG = { type: "string", arg: "KEY", desc: "Project key, for example CB" }
const MODEL_FLAG = {
  type: "string",
  arg: "NAME",
  desc: "AI model making this change, for example claude-opus-5-5 (default: MINTASK_MODEL)",
}

// The X-Mintask-Model header for a write: --model wins over MINTASK_MODEL, and
// an empty value means no model. The server checks the format, but a value
// outside printable ASCII cannot travel as a header at all (fetch throws), so
// refuse it here with the server's wording instead of a misleading network error.
function modelHeaders(values) {
  const model = values.model ?? process.env.MINTASK_MODEL ?? ""
  if (/[^\x20-\x7e]/.test(model)) {
    fail(
      "X-Mintask-Model: use 1 to 64 characters: letters, digits and . _ : / @ + -, starting with a letter or digit"
    )
  }
  return model ? { "x-mintask-model": model } : {}
}

const COMMANDS = {
  login: {
    usage: "mt login [--url URL]",
    desc: "Check an API key and save it to ~/.config/mintask/config.json",
    options: {
      url: { type: "string", arg: "URL", desc: `Server URL (default: MINTASK_URL, the config file, or ${DEFAULT_URL})` },
    },
    async run({ values }) {
      const url = normalizeUrl(values.url ?? loadConfig().url)
      if (isPlainHttpRemote(url)) {
        process.stderr.write(`mt: warning: ${url} is not https; your key would be sent in plain text\n`)
      }
      const raw = process.stdin.isTTY ? await readHidden("API key: ") : await readLine()
      const key = raw.trim()
      if (!key) fail("no API key given")
      await api({ url, key }, "GET", "/projects", undefined, { inLogin: true })
      const file = writeConfig(url, key)
      return { json: { logged_in: true, url, config: file }, lines: [`Logged in to ${url}`] }
    },
  },

  projects: {
    usage: "mt projects",
    desc: "List projects",
    options: {},
    async run({ cfg }) {
      const data = await api(cfg(), "GET", "/projects")
      const projects = data.projects ?? []
      const lines = projects.length
        ? table(projects.map((p) => [dash(p.key), oneLine(p.name)]))
        : ["no projects"]
      return { json: data, lines }
    },
  },

  "project add": {
    usage: "mt project add KEY NAME",
    desc: "Create a project; the key (2 to 6 letters) is permanent",
    options: {},
    args: [2, 2, "a project key and a name, for example: mt project add CB \"CitedBy\""],
    async run({ cfg, positionals: [key, name] }) {
      if (!PROJECT_KEY.test(key)) fail(`invalid project key '${key}' (use 2 to 6 letters)`)
      if (!name.trim()) fail("project name cannot be empty")
      const data = await api(cfg(), "POST", "/projects", { key, name })
      const p = data.project ?? {}
      return { json: data, lines: [`${dash(p.key)}  ${oneLine(p.name)}`] }
    },
  },

  "project rename": {
    usage: "mt project rename KEY NAME",
    desc: "Rename a project; its key and ticket ids stay the same",
    options: {},
    args: [2, 2, "a project key and the new name, for example: mt project rename CB \"CitedBy web\""],
    async run({ cfg, positionals: [key, name] }) {
      if (!PROJECT_KEY.test(key)) fail(`invalid project key '${key}' (use 2 to 6 letters)`)
      if (!name.trim()) fail("project name cannot be empty")
      const data = await api(cfg(), "PATCH", `/projects/${key.toUpperCase()}`, { name })
      const p = data.project ?? {}
      return { json: data, lines: [`${dash(p.key)}  ${oneLine(p.name)}`] }
    },
  },

  "project delete": {
    usage: "mt project delete KEY [--yes]",
    desc: "Delete a project with all of its tickets and notes",
    options: {
      yes: { type: "boolean", desc: "Skip the confirmation (required when not on a terminal)" },
    },
    args: [1, 1, "a project key, for example: mt project delete CB --yes"],
    async run({ cfg, values, positionals: [key] }) {
      if (!PROJECT_KEY.test(key)) fail(`invalid project key '${key}' (use 2 to 6 letters)`)
      const upper = key.toUpperCase()
      const config = cfg()
      if (!values.yes) {
        if (!process.stdin.isTTY) fail("refusing to delete without --yes when not on a terminal")
        const answer = await ask(`Delete project ${upper} and all of its tickets and notes? This can't be undone. [y/N] `)
        if (!/^y(es)?$/i.test(answer.trim())) fail("not deleted")
      }
      // The server refuses a project delete unless the key is repeated here.
      const data = await api(config, "DELETE", `/projects/${upper}`, undefined, {
        headers: { "x-confirm-project": upper },
      })
      const count = Number(data.tickets ?? 0)
      return {
        json: data,
        lines: [`deleted ${dash(data.deleted)} and ${count} ${count === 1 ? "ticket" : "tickets"}`],
      }
    },
  },

  list: {
    usage: "mt list [flags]",
    desc: "List tickets, filtered by any flags",
    options: {
      project: { ...PROJECT_FLAG, desc: "Only this project" },
      status: { type: "string", arg: "LIST", desc: "Only these statuses, comma separated (todo,in_progress)" },
      milestone: { type: "string", arg: "M", desc: "Only this milestone, for example M0" },
      kind: { type: "string", arg: "LIST", desc: `Only these kinds, comma separated (${KINDS.join(", ")})` },
      priority: { type: "string", arg: "LIST", desc: `Only these priorities, comma separated (${PRIORITIES.join(", ")})` },
      q:{ type: "string", arg: "TEXT", desc: "Text match on title, body and ref" },
      "mine-open": { type: "boolean", desc: "Only open work: todo, in_progress and in_review" },
    },
    async run({ cfg, values }) {
      if (values["mine-open"] && values.status !== undefined) fail("use --mine-open or --status, not both")
      const params = new URLSearchParams()
      if (values.project) params.set("project", values.project)
      if (values["mine-open"]) params.set("status", OPEN_STATUSES.join(","))
      else if (values.status) params.set("status", splitList(values.status).map(normalizeStatus).join(","))
      if (values.kind) params.set("kind", splitList(values.kind).map(normalizeKind).join(","))
      if (values.priority) params.set("priority", splitList(values.priority).map(normalizePriority).join(","))
      if (values.milestone) params.set("milestone", values.milestone)
      if (values.q) params.set("q", values.q)
      const query = params.toString()
      const data = await api(cfg(), "GET", `/tickets${query ? `?${query}` : ""}`)
      const tickets = data.tickets ?? []
      return { json: data, lines: tickets.length ? ticketLines(tickets) : ["no tickets"] }
    },
  },

  ready: {
    usage: "mt ready --project KEY [--milestone M]",
    desc: "List tickets you can start now: todo, not a milestone, and every blocker in review or done",
    options: {
      project: { ...PROJECT_FLAG, desc: "Project key (required)" },
      milestone: { type: "string", arg: "M", desc: "Only this milestone, for example M0" },
    },
    async run({ cfg, values }) {
      if (!values.project) fail("--project is required")
      const params = new URLSearchParams({ project: values.project, ready: "true" })
      if (values.milestone) params.set("milestone", values.milestone)
      const data = await api(cfg(), "GET", `/tickets?${params}`)
      const tickets = data.tickets ?? []
      const scope = [values.project.toUpperCase(), values.milestone].filter(Boolean).join(" ")
      return { json: data, lines: tickets.length ? ticketLines(tickets) : [`nothing ready in ${scope}`] }
    },
  },

  show: {
    usage: "mt show ID",
    desc: "Show a ticket with its fields, body, blockers, children and notes (ID is CB-12 or CB:M0-2)",
    options: {},
    args: [1, 1, "a ticket id, for example: mt show CB-12"],
    async run({ cfg, positionals: [id] }) {
      const data = await api(cfg(), "GET", ticketPath(id))
      const t = data.ticket ?? {}
      const fields = [
        ["kind", dash(t.kind)],
        ["status", dash(t.status)],
        ["priority", dash(t.priority)],
        ["due", dash(t.due_date)],
        ["milestone", dash(t.milestone)],
        ["parent", data.parent ? `${dash(data.parent.key)}  ${oneLine(data.parent.title)}` : dash(t.parent)],
        ["ref", dash(t.ref)],
        ["brief", dash(t.brief_path)],
        ["pr", dash(t.pr_url)],
        ["done_at", t.done_at ? stamp(t.done_at) : "-"],
        ["model", dash(t.model)],
      ]
      if (t.progress) fields.push(["progress", `${t.progress.done}/${t.progress.total} done`])

      const lines = [...ticketLines([t]), ...table(fields)]
      if (t.body) lines.push("", String(t.body).replace(/\s+$/, ""))
      const blockers = data.blockers ?? []
      if (blockers.length) lines.push("", `blocked by (${blockers.length}):`, ...linkLines(blockers, "  "))
      const blocks = data.blocks ?? []
      if (blocks.length) lines.push("", `blocks (${blocks.length}):`, ...linkLines(blocks, "  "))
      const children = data.children ?? []
      if (children.length) lines.push("", `children (${children.length}):`, ...ticketLines(children, "  "))
      const notes = data.notes ?? []
      if (notes.length) lines.push("", `notes (${notes.length}):`, ...noteLines(notes, "  "))
      return { json: data, lines }
    },
  },

  add: {
    usage: "mt add TITLE --project KEY [flags]",
    desc: "Create a ticket and print its line",
    options: {
      project: { ...PROJECT_FLAG, desc: "Project key (required)" },
      milestone: { type: "string", arg: "M", desc: "Milestone, for example M0" },
      kind: { type: "string", arg: "KIND", desc: `Kind: ${KINDS.join(", ")} (default task)` },
      parent: { type: "string", arg: "ID", desc: "Parent ticket: CB-3, CB:M0 or a bare ref like M0" },
      "blocked-by": { type: "string", arg: "LIST", desc: "Tickets this one waits on, comma separated (CB-3,M0-1)" },
      brief: { type: "string", arg: "PATH", desc: "Path to the brief file, for example briefs/M0-2.md" },
      ref: { type: "string", arg: "REF", desc: "Stable import key, for example M0-2" },
      body: { type: "string", arg: "TEXT", desc: "Markdown body" },
      status: { type: "string", arg: "STATUS", desc: "Starting status (default backlog)" },
      priority: { type: "string", arg: "P", desc: `Priority: ${PRIORITIES.join(", ")} (default none)` },
      due: { type: "string", arg: "DATE", desc: "Due date as YYYY-MM-DD" },
      model: MODEL_FLAG,
    },
    args: [1, 1, "one quoted title, for example: mt add \"db roles and RLS\" --project CB"],
    async run({ cfg, values, positionals: [title] }) {
      if (!values.project) fail("--project is required")
      if (!title.trim()) fail("title cannot be empty")
      const body = { project: values.project, title }
      if (values.kind) body.kind = normalizeKind(values.kind)
      if (values.status) body.status = normalizeStatus(values.status)
      if (values.priority) body.priority = normalizePriority(values.priority)
      if (values.due) body.due_date = dueDate(values.due)
      if (values.milestone) body.milestone = values.milestone
      if (values.parent) body.parent = values.parent
      if (values["blocked-by"] !== undefined) body.blocked_by = splitList(values["blocked-by"])
      if (values.brief) body.brief_path = values.brief
      if (values.ref) body.ref = values.ref
      if (values.body) body.body = values.body
      const data = await api(cfg(), "POST", "/tickets", body, { headers: modelHeaders(values) })
      return { json: data, lines: ticketLines([data.ticket ?? {}]) }
    },
  },

  move: {
    usage: "mt move ID STATUS",
    desc: `Change a ticket's status (${STATUSES.join(", ")}; in-progress and In Progress also work)`,
    options: {
      model: MODEL_FLAG,
    },
    args: [2, 2, "a ticket id and a status, for example: mt move CB-12 in_progress"],
    async run({ cfg, values, positionals: [id, status] }) {
      const target = ticketPath(id)
      const data = await api(cfg(), "PATCH", target, { status: normalizeStatus(status) }, {
        headers: modelHeaders(values),
      })
      return { json: data, lines: ticketLines([data.ticket ?? {}]) }
    },
  },

  edit: {
    usage: "mt edit ID [flags]",
    desc: "Change ticket fields; an empty value (--pr \"\") clears an optional field",
    options: {
      title: { type: "string", arg: "TEXT", desc: "New title" },
      milestone: { type: "string", arg: "M", desc: "Milestone" },
      kind: { type: "string", arg: "KIND", desc: `Kind: ${KINDS.join(", ")}` },
      parent: { type: "string", arg: "ID", desc: "Parent ticket: CB-3, CB:M0 or a bare ref" },
      "blocked-by": {
        type: "string",
        arg: "LIST",
        desc: "Tickets this one waits on, comma separated; replaces the old list, \"\" clears it",
      },
      brief: { type: "string", arg: "PATH", desc: "Path to the brief file" },
      pr: { type: "string", arg: "URL", desc: "Pull request URL" },
      body: { type: "string", arg: "TEXT", desc: "Markdown body (replaces the old one)" },
      ref: { type: "string", arg: "REF", desc: "Stable import key" },
      priority: { type: "string", arg: "P", desc: `Priority: ${PRIORITIES.join(", ")}` },
      due: { type: "string", arg: "DATE", desc: "Due date as YYYY-MM-DD" },
      model: MODEL_FLAG,
    },
    args: [1, 1, "a ticket id, for example: mt edit CB-12 --title \"new title\""],
    async run({ cfg, values, positionals: [id] }) {
      const target = ticketPath(id)
      const fields = {}
      if (values.title !== undefined) {
        if (!values.title.trim()) fail("title cannot be empty")
        fields.title = values.title
      }
      if (values.kind !== undefined) {
        if (!values.kind.trim()) fail("kind cannot be empty")
        fields.kind = normalizeKind(values.kind)
      }
      if (values.milestone !== undefined) fields.milestone = orNull(values.milestone)
      if (values.parent !== undefined) fields.parent = orNull(values.parent)
      if (values["blocked-by"] !== undefined) fields.blocked_by = splitList(values["blocked-by"])
      if (values.brief !== undefined) fields.brief_path = orNull(values.brief)
      if (values.pr !== undefined) fields.pr_url = orNull(values.pr)
      if (values.body !== undefined) fields.body = orNull(values.body)
      if (values.ref !== undefined) fields.ref = orNull(values.ref)
      if (values.priority !== undefined) {
        fields.priority = values.priority.trim() === "" ? null : normalizePriority(values.priority)
      }
      if (values.due !== undefined) fields.due_date = values.due.trim() === "" ? null : dueDate(values.due)
      if (Object.keys(fields).length === 0) fail("nothing to change (see mt edit --help)")
      const data = await api(cfg(), "PATCH", target, fields, { headers: modelHeaders(values) })
      return { json: data, lines: ticketLines([data.ticket ?? {}]) }
    },
  },

  link: {
    usage: "mt link ID --pr URL",
    desc: "Attach a pull request URL to a ticket",
    options: {
      pr: { type: "string", arg: "URL", desc: "Pull request URL (required)" },
      model: MODEL_FLAG,
    },
    args: [1, 1, "a ticket id, for example: mt link CB-12 --pr https://github.com/acme/app/pull/4"],
    async run({ cfg, values, positionals: [id] }) {
      const target = ticketPath(id)
      if (!values.pr) fail("--pr is required")
      const data = await api(cfg(), "PATCH", target, { pr_url: values.pr }, { headers: modelHeaders(values) })
      const t = data.ticket ?? {}
      return { json: data, lines: [...ticketLines([t]), `pr  ${dash(t.pr_url)}`] }
    },
  },

  note: {
    usage: "mt note ID TEXT",
    desc: "Add a note to a ticket",
    options: {
      model: MODEL_FLAG,
    },
    args: [2, Infinity, "a ticket id and the note text, for example: mt note CB-12 \"Opened PR\""],
    async run({ cfg, values, positionals: [id, ...words] }) {
      const target = ticketPath(id)
      const text = words.join(" ")
      if (!text.trim()) fail("note text cannot be empty")
      const data = await api(cfg(), "POST", `${target}/notes`, { text }, { headers: modelHeaders(values) })
      return { json: data, lines: noteLines([data.note ?? {}]) }
    },
  },

  rm: {
    usage: "mt rm ID [--yes]",
    desc: "Delete a ticket and its notes; its children stay, unparented",
    options: {
      yes: { type: "boolean", desc: "Skip the confirmation (required when not on a terminal)" },
    },
    args: [1, 1, "a ticket id, for example: mt rm CB-12 --yes"],
    async run({ cfg, values, positionals: [id] }) {
      const target = ticketPath(id)
      const config = cfg()
      if (!values.yes) {
        if (!process.stdin.isTTY) fail("refusing to delete without --yes when not on a terminal")
        const answer = await ask(`Delete ${id.trim()}? [y/N] `)
        if (!/^y(es)?$/i.test(answer.trim())) fail("not deleted")
      }
      const data = await api(config, "DELETE", target)
      return { json: data, lines: [`deleted ${dash(data.deleted)}`] }
    },
  },

  import: {
    usage: "mt import FILE [--dry-run]",
    desc: "Create or update tickets from a JSON plan file ({ project, tickets })",
    options: {
      "dry-run": { type: "boolean", desc: "Show what would change without writing anything" },
      model: MODEL_FLAG,
    },
    args: [1, 1, "a plan file, for example: mt import plan.json --dry-run"],
    async run({ cfg, values, positionals: [file] }) {
      let text
      try {
        text = fs.readFileSync(file, "utf8")
      } catch (error) {
        fail(`cannot read ${file} (${error.code ?? "read error"})`)
      }
      let plan
      try {
        plan = JSON.parse(text)
      } catch {
        fail(`${file} is not valid JSON`)
      }
      if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
        fail(`${file} must be a JSON object like { "project": "CB", "tickets": [...] }`)
      }
      const dry = Boolean(values["dry-run"])
      const data = await api(cfg(), "POST", `/tickets/import${dry ? "?dry_run=1" : ""}`, text, {
        headers: modelHeaders(values),
      })
      const results = data.results ?? []
      const lines = [
        `${data.dry_run ? "dry run: " : ""}created ${data.created ?? 0}, updated ${data.updated ?? 0}, unchanged ${data.unchanged ?? 0}`,
        ...table(results.map((r) => [dash(r.ref), dash(r.key), dash(r.action)])),
      ]
      return { json: data, lines }
    },
  },

  board: {
    usage: "mt board [--project KEY]",
    desc: "Count tickets per status, then list open tickets by milestone",
    options: {
      project: { ...PROJECT_FLAG, desc: "Only this project" },
    },
    async run({ cfg, values }) {
      const query = values.project ? `?${new URLSearchParams({ project: values.project })}` : ""
      const data = await api(cfg(), "GET", `/tickets${query}`)
      const tickets = data.tickets ?? []

      const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]))
      const groups = new Map()
      for (const t of tickets) {
        if (t.status in counts) counts[t.status] += 1
        if (t.status === "done") continue
        const milestone = t.milestone || null
        if (!groups.has(milestone)) groups.set(milestone, [])
        groups.get(milestone).push(t)
      }

      const lines = [STATUSES.map((s) => `${s} ${counts[s]}`).join("  ")]
      for (const milestone of [...groups.keys()].sort(naturalCompare)) {
        const open = groups.get(milestone)
        lines.push("", `${milestone ?? "no milestone"}  (${open.length} open)`, ...ticketLines(open, "  "))
      }
      return { json: data, lines }
    },
  },
}

// ---------------------------------------------------------------- help

const GLOBAL_FLAGS = {
  json: { type: "boolean", desc: "Print the raw API response JSON and nothing else" },
  help: { type: "boolean", short: "h", desc: "Show help" },
}

function flagLines(options, indent) {
  return table(
    Object.entries(options).map(([name, opt]) => [
      `${opt.short ? `-${opt.short}, ` : ""}--${name}${opt.type === "string" ? ` ${opt.arg}` : ""}`,
      opt.desc,
    ]),
    indent,
  )
}

function commandHelp(name) {
  const command = COMMANDS[name]
  const lines = [`usage: ${command.usage}`, "", command.desc]
  if (Object.keys(command.options).length) lines.push("", "flags:", ...flagLines(command.options, "  "))
  lines.push("", "global flags:", ...flagLines(GLOBAL_FLAGS, "  "))
  return lines
}

function globalHelp() {
  const lines = [
    `mt ${VERSION}: work with mintask tickets from the command line`,
    "",
    "usage: mt <command> [args] [flags]",
    "",
    "commands:",
  ]
  for (const command of Object.values(COMMANDS)) {
    lines.push(`  ${command.usage}`, `      ${command.desc}`)
    if (Object.keys(command.options).length) lines.push(...flagLines(command.options, "      "))
  }
  lines.push(
    "  mt help [COMMAND]",
    "      Show help for every command, or for one",
    "",
    "global flags (every command):",
    ...flagLines({ ...GLOBAL_FLAGS, version: { type: "boolean", desc: "Print the mt version (mt --version)" } }, "  "),
    "",
    "ticket ids: CB-12 (by number) or CB:M0-2 (by ref)",
    `statuses: ${STATUSES.join(", ")}`,
    `priorities: ${PRIORITIES.join(", ")}`,
    "",
    "config: MINTASK_URL and MINTASK_API_KEY from the environment win over",
    `~/.config/mintask/config.json ({ "url", "api_key" }); the URL defaults to ${DEFAULT_URL}`,
    "model: MINTASK_MODEL names the AI model making changes, like --model on writes;",
    "--model wins over it, and an empty value means no model",
    "exit codes: 0 on success, 1 on any error (one line on stderr)",
  )
  return lines
}

// ---------------------------------------------------------------- main

function resolveCommand(argv) {
  const [first, second] = argv
  if (first === "project") {
    if (second === "add" || second === "rename" || second === "delete") {
      return [`project ${second}`, argv.slice(2)]
    }
    if (second === undefined || second === "--help" || second === "-h") return ["project add", ["--help"]]
    fail(`unknown command 'project ${second}' (use mt project add, rename or delete)`)
  }
  if (!Object.hasOwn(COMMANDS, first)) fail(`unknown command '${first}' (run mt --help)`)
  return [first, argv.slice(1)]
}

function parse(name, args) {
  const command = COMMANDS[name]
  const options = {}
  for (const [flag, opt] of Object.entries({ ...command.options, ...GLOBAL_FLAGS })) {
    options[flag] = opt.short ? { type: opt.type, short: opt.short } : { type: opt.type }
  }
  try {
    return parseArgs({ args, options, allowPositionals: true, strict: true })
  } catch (error) {
    const flag = /--?[A-Za-z][\w-]*/.exec(error.message)?.[0] ?? "flag"
    if (error.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION") fail(`unknown flag ${flag} for mt ${name} (see mt ${name} --help)`)
    if (/argument missing/.test(error.message)) fail(`${flag} needs a value`)
    if (/ambiguous/.test(error.message)) fail(`${flag} value starts with '-'; write it as ${flag}=VALUE`)
    if (/does not take an argument/.test(error.message)) fail(`${flag} does not take a value`)
    fail(oneLine(error.message.split(". ")[0]))
  }
}

async function main(argv) {
  const first = argv[0]
  if (first === undefined || first === "--help" || first === "-h") return print(globalHelp())
  if (first === "--version" || first === "-v") return print([VERSION])
  if (first === "help") {
    if (argv.length === 1) return print(globalHelp())
    const [name] = resolveCommand(argv.slice(1))
    return print(commandHelp(name))
  }

  const [name, args] = resolveCommand(argv)
  const command = COMMANDS[name]
  const { values, positionals } = parse(name, args)
  if (values.help) return print(commandHelp(name))

  const [min, max, hint] = command.args ?? [0, 0, ""]
  if (positionals.length < min || positionals.length > max) {
    if (positionals.length > max && max === 0) fail(`mt ${name} takes no arguments (got '${positionals[0]}')`)
    fail(`mt ${name} needs ${hint}`)
  }

  let config
  const cfg = () => (config ??= loadConfig())
  const result = await command.run({ cfg, values, positionals })
  if (values.json) process.stdout.write(scrub(JSON.stringify(result.json, null, 2)) + "\n")
  else print(result.lines)
}

process.stdout.on("error", (error) => {
  if (error.code === "EPIPE") process.exit(0)
})

try {
  await main(process.argv.slice(2))
} catch (error) {
  const message = error instanceof CliError ? error.message : `unexpected error: ${error?.message ?? error}`
  process.stderr.write(`mt: ${scrub(oneLine(message))}\n`)
  process.exitCode = 1
}
