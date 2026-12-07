#!/usr/bin/env node
// mt: a small command line client for the mintask tickets API (docs/tickets-api.md).
// Standalone on purpose: Node 20+ built-ins only, no dependencies.

import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import readline from "node:readline"
import { parseArgs } from "node:util"

const VERSION = "0.1.0"
// Tests set MT_TEST_DEFAULT_URL to an unreachable address, so a test that
// forgets --server fails loudly instead of sending keys to production.
const DEFAULT_URL = process.env.MT_TEST_DEFAULT_URL || "https://mintask.vercel.app"
const TIMEOUT_MS = 30_000

const STATUSES = ["backlog", "todo", "in_progress", "in_review", "done"]
const OPEN_STATUSES = ["todo", "in_progress", "in_review"]
const KINDS = ["milestone", "brief", "task", "bug"]
const PRIORITIES = ["low", "medium", "high"]

const ID_BY_NUMBER = /^[A-Za-z]{2,6}-\d{1,9}$/
const ID_BY_REF = /^[A-Za-z]{2,6}:[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
const PROJECT_KEY = /^[A-Za-z]{2,6}$/

class CliError extends Error {
  constructor(message, status) {
    super(message)
    // The HTTP status when the server refused the request.
    this.status = status
  }
}

function fail(message, status) {
  throw new CliError(message, status)
}

// API keys are scrubbed from everything mt writes, as a last line of defense.
const secrets = new Set()

function scrub(text) {
  let out = text
  for (const secret of secrets) {
    if (secret.length >= 4) out = out.split(secret).join("***")
  }
  return out
}

function print(lines) {
  if (lines.length === 0) return
  process.stdout.write(scrub(lines.join("\n")) + "\n")
}

// ---------------------------------------------------------------- config
//
// ~/.config/mintask/config.json keeps one key per server and a default server:
//   { "default": URL or null, "servers": { URL: { "api_key", "key_name" } } }
// Server URLs are stored tidied (serverUrl). The old one-server file
// { "url", "api_key" } is read as one server that is also the default; the
// next write saves it in the new shape.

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
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}
  } catch {
    fail(`${file} is not valid JSON`)
  }
}

/** A server URL tidied for saving and comparing: lowercase scheme and host, no path, no trailing slash. */
function serverUrl(raw) {
  const value = String(raw).trim()
  let url
  try {
    url = new URL(value)
  } catch {
    fail(`invalid URL: ${value}`)
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    fail(`invalid URL: ${value} (use http or https)`)
  }
  return url.origin
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

/** True for plain http to anything other than this machine. */
function isPlainHttpRemote(value) {
  const url = new URL(value)
  return url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname)
}

/** The saved servers and default, from either file shape. */
function loadSavedConfig() {
  const file = configPath()
  const raw = readConfigFile()
  const config = { default: null, servers: {} }
  const tidy = (url) => {
    try {
      return serverUrl(url)
    } catch {
      fail(`${file} names an invalid server URL: ${oneLine(url)}`)
    }
  }
  const savedKey = (value) => (typeof value === "string" ? value.trim() : "")

  if (raw.servers && typeof raw.servers === "object" && !Array.isArray(raw.servers)) {
    for (const [url, entry] of Object.entries(raw.servers)) {
      const key = savedKey(entry?.api_key)
      if (!key) continue
      config.servers[tidy(url)] = { api_key: key, key_name: typeof entry.key_name === "string" ? entry.key_name : null }
    }
    if (typeof raw.default === "string" && raw.default) config.default = tidy(raw.default)
  } else if (typeof raw.url === "string" || typeof raw.api_key === "string") {
    const url = tidy(typeof raw.url === "string" && raw.url.trim() ? raw.url : DEFAULT_URL)
    const key = savedKey(raw.api_key)
    if (key) config.servers[url] = { api_key: key, key_name: null }
    config.default = url
  }
  return config
}

/** Writes the config atomically (temp file, then rename): file 600, folder 700. */
function saveConfig(config) {
  const file = configPath()
  const dir = path.dirname(file)
  const temp = `${file}.${process.pid}.tmp`
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    fs.chmodSync(dir, 0o700)
    const text = JSON.stringify({ default: config.default, servers: config.servers }, null, 2) + "\n"
    fs.writeFileSync(temp, text, { mode: 0o600 })
    fs.chmodSync(temp, 0o600)
    fs.renameSync(temp, file)
  } catch (error) {
    fs.rmSync(temp, { force: true })
    fail(`cannot write ${file} (${error.code ?? "write error"})`)
  }
  return file
}

function envAccess() {
  const env = process.env
  return {
    envUrl: env.MINTASK_URL ? serverUrl(env.MINTASK_URL) : null,
    envKey: (env.MINTASK_API_KEY ?? "").trim(),
  }
}

/** The server for a command: --server, then MINTASK_URL, then the config default, then DEFAULT_URL. */
function chooseServer(flag, config) {
  if (flag !== undefined) return serverUrl(flag)
  return envAccess().envUrl ?? config.default ?? DEFAULT_URL
}

/**
 * The key to send to a server. MINTASK_API_KEY belongs only to the server
 * MINTASK_URL names (or to the default when MINTASK_URL is unset); every other
 * server gets its own saved key, so a key is never sent to another server.
 */
function keyFor(url, config) {
  const { envUrl, envKey } = envAccess()
  const envHome = envUrl ?? config.default ?? DEFAULT_URL
  return envKey && url === envHome ? envKey : (config.servers[url]?.api_key ?? "")
}

/** Server and key for an API command. */
function loadConfig(flag) {
  const { envUrl, envKey } = envAccess()
  // The environment alone is enough: skip the file, so a broken one cannot get in the way.
  const chosen = flag !== undefined ? serverUrl(flag) : envUrl
  if (envUrl && envKey && chosen === envUrl) return { url: envUrl, key: envKey }
  const config = loadSavedConfig()
  const url = chooseServer(flag, config)
  return { url, key: keyFor(url, config) }
}

// ---------------------------------------------------------------- http

const STATUS_TIMEOUT_MS = 10_000

async function api(cfg, method, apiPath, body, { inLogin = false, headers = {}, timeoutMs = TIMEOUT_MS } = {}) {
  if (!cfg.key) fail(`no API key for ${cfg.url} (run mt login --server ${cfg.url}, or set MINTASK_API_KEY)`)
  secrets.add(cfg.key)

  const init = {
    method,
    headers: {
      ...headers,
      authorization: `Bearer ${cfg.key}`,
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": `mt/${VERSION}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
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
      fail(`cannot reach ${cfg.url} (no answer after ${timeoutMs / 1000}s)`)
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
        401,
      )
    }
    const message = data?.error?.message
    fail(
      typeof message === "string" && message ? message : `request failed with HTTP ${response.status}`,
      response.status,
    )
  }
  if (response.status === 204) return {}
  if (!data || typeof data !== "object") {
    fail(`unexpected response from ${cfg.url} (HTTP ${response.status}, not JSON)`)
  }
  return data
}

const RATE_LIMITED = "rate limited, try again shortly"

/**
 * GET /api/health, which needs no key: "ok", "rate_limited" (a 429),
 * "unhealthy" (with the HTTP status) or "unreachable".
 */
async function checkHealth(url) {
  try {
    const response = await fetch(`${url}/api/health`, {
      headers: { accept: "application/json", "user-agent": `mt/${VERSION}` },
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    })
    await response.text()
    if (response.status === 429) return { health: "rate_limited" }
    return response.ok ? { health: "ok" } : { health: "unhealthy", detail: `HTTP ${response.status}` }
  } catch {
    return { health: "unreachable" }
  }
}

/** One server's report for mt status; ok only when it is healthy and accepts its key. */
async function checkServer(url, key, isDefault) {
  const report = { server: url, default: isDefault, health: "unreachable", ok: false, user: null, key: null, error: null }
  const checked = await checkHealth(url)
  const detail = checked.detail
  // A 429 from GET /me below also makes this rate_limited.
  let health = checked.health
  let keyState = "-"
  if (health === "unreachable") {
    report.error = `cannot reach ${url}`
  } else if (health === "rate_limited") {
    report.error = `${url} is ${RATE_LIMITED}`
  } else if (!key) {
    keyState = "none saved (run mt login)"
    report.error = `no API key for ${url}`
  } else {
    try {
      const me = await api({ url, key }, "GET", "/me", undefined, { timeoutMs: STATUS_TIMEOUT_MS })
      report.user = { name: me.user?.name ?? null, email: me.user?.email ?? null }
      report.key = { name: me.key?.name ?? null }
      keyState = dash(report.key.name)
    } catch (error) {
      if (!(error instanceof CliError)) throw error
      keyState = error.status === 401 ? "rejected (revoked or unknown key)" : "-"
      report.error = error.status === 401 ? `${url} rejected the key` : error.message
      if (error.status === 429) {
        health = "rate_limited"
        report.error = `${url} is ${RATE_LIMITED}`
      }
    }
  }
  report.health = health
  report.ok = health === "ok" && report.key !== null
  if (!report.ok && !report.error) report.error = `${url} is unhealthy (${detail})`

  // "Name <email>", or whichever part exists; a key without an account row
  // (the local dev sign-in skip) has neither.
  const { name, email } = report.user ?? {}
  const user = name && email ? `${name} <${email}>` : name || email || "-"
  const fields = [
    ["server", url],
    ["default", isDefault ? "yes" : "no"],
    ["health", health === "unhealthy" ? `unhealthy (${detail})` : health === "rate_limited" ? RATE_LIMITED : health],
    ["user", user],
    ["key", keyState],
  ]
  if (!report.ok) fields.push(["problem", report.error])
  return { report, lines: table(fields) }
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

// The key for mt login --with-key comes from standard input only, never from a
// prompt or an argument, so it never shows on screen or in shell history.
async function readKeyFromStdin() {
  if (process.stdin.isTTY) fail("--with-key reads the key from standard input: mt login --with-key < key.txt")
  const key = (await readLine()).trim()
  if (!key) fail("no API key given")
  return key
}

// ---------------------------------------------------------------- browser login
//
// mt starts a login on the server, shows the code and link, opens the browser,
// and polls until the login is approved (the server issues a key), denied or
// expired. The server's errors use the app's envelope: { error: { code, message, interval? } }.

/**
 * This machine's name for the key name: MINTASK_MACHINE_NAME when set (so tests
 * and CI can name their keys), else the host name without .local; printable, at
 * most 40 characters (the server shortens it further for the key name).
 */
function machineName() {
  const raw = process.env.MINTASK_MACHINE_NAME?.trim() || os.hostname().replace(/\.local$/i, "")
  const name = Array.from(raw.replace(/[^\x20-\x7e]/g, ""))
    .slice(0, 40)
    .join("")
    .trim()
  return name || "unknown"
}

/** False over SSH and on Linux without a display, where a browser cannot open for the person. */
function canOpenBrowser() {
  const env = process.env
  if (env.SSH_CONNECTION) return false
  if (process.platform === "linux" && !env.DISPLAY && !env.WAYLAND_DISPLAY) return false
  return true
}

/** The link as a URL when it is on the server mt talks to (same origin), else null. */
function sameOriginLink(link, url) {
  try {
    const parsed = new URL(link)
    return parsed.origin === new URL(url).origin ? parsed : null
  } catch {
    return null
  }
}

/**
 * Opens a link in the default browser, with an argument array and no shell; a
 * failure is ignored, since the link is printed anyway. Test-only: with
 * MT_TEST_PRINT_BROWSER=1 it prints "mt: test: would open <link>" on stderr
 * instead, so tests can see what would open without launching a browser.
 */
function openBrowser(href) {
  if (process.env.MT_TEST_PRINT_BROWSER === "1") {
    process.stderr.write(`mt: test: would open ${href}\n`)
    return
  }
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [href]]
      : process.platform === "win32"
        ? ["rundll32", ["url.dll,FileProtocolHandler", href]]
        : ["xdg-open", [href]]
  try {
    const child = spawn(command, args, { stdio: "ignore", detached: true })
    child.on("error", () => {})
    child.unref()
  } catch {
    // No browser opener here; the printed link still works.
  }
}

/** POSTs JSON without a key; returns the status and parsed body (null when not JSON). */
async function postJson(url, apiPath, body) {
  let response
  let text
  try {
    response = await fetch(`${url}/api/v1${apiPath}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "user-agent": `mt/${VERSION}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    text = await response.text()
  } catch (error) {
    if (error?.name === "TimeoutError") fail(`cannot reach ${url} (no answer after ${TIMEOUT_MS / 1000}s)`)
    fail(`cannot reach ${url}`)
  }
  const retryAfter = response.headers.get("retry-after")
  try {
    return { status: response.status, retryAfter, data: text ? JSON.parse(text) : null }
  } catch {
    return { status: response.status, retryAfter, data: null }
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Writes one line to stdout and waits until it has gone out, so a reader sees it at once. */
function emit(line) {
  return new Promise((resolve) => process.stdout.write(scrub(line) + "\n", () => resolve()))
}

class LoginError extends CliError {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

const LOGIN_ERRORS = {
  access_denied: "the login was denied in the browser",
  expired_token: "the login code expired before it was approved (run mt login again)",
  invalid_grant: "this login is no longer valid (run mt login again)",
}

/** The longest wait between polls, whatever the server asks for. */
const MAX_POLL_INTERVAL = 60

/** The key name the server gives this login: "mt on <machine>", the machine name cut to 34 characters. */
function loginKeyName() {
  return `mt on ${Array.from(machineName()).slice(0, 34).join("").trimEnd()}`
}

/** Polls until the server issues a key; throws a LoginError when it is denied or expires. */
async function pollForKey(url, start) {
  const deadline = Date.now() + start.expires_in * 1000
  let interval = start.interval
  let unreachable = 0
  // A poll that got no answer may have reached the server, which then issued
  // the key in a reply that never arrived.
  let lostReply = false
  for (;;) {
    const wait = Math.min(interval * 1000, deadline - Date.now())
    if (wait <= 0) throw new LoginError("expired_token", LOGIN_ERRORS.expired_token)
    await sleep(wait)
    if (Date.now() >= deadline) throw new LoginError("expired_token", LOGIN_ERRORS.expired_token)

    let reply
    try {
      reply = await postJson(url, "/cli-login/token", { device_secret: start.device_secret })
    } catch (error) {
      // A network blip should not end a login the person may be approving right now.
      if (++unreachable >= 3) throw error
      lostReply = true
      continue
    }
    unreachable = 0
    const { status, data } = reply
    if (status === 200 && typeof data?.api_key === "string" && data.api_key) return data

    const code = data?.error?.code
    if (code === "authorization_pending") continue
    // A 429 (from a firewall, whose body may not be JSON) slows down like
    // slow_down, waiting its Retry-After seconds when given, else 5 more.
    if (status === 429) {
      const retryAfter = /^\d+$/.test(reply.retryAfter?.trim() ?? "") ? Number(reply.retryAfter) : null
      interval = Math.min(retryAfter === null ? interval + 5 : Math.max(retryAfter, interval), MAX_POLL_INTERVAL)
      continue
    }
    if (code === "slow_down") {
      const next = Number(data.error.interval)
      // The server caps this at 60s; cap it here too so a bad answer cannot stall the login.
      interval = Math.min(Number.isFinite(next) && next > interval ? next : interval + 5, MAX_POLL_INTERVAL)
      continue
    }
    if (status >= 500) continue
    if (code === "invalid_grant" && lostReply) {
      throw new LoginError(
        code,
        `the reply with the new key was lost; if a key named "${loginKeyName()}" shows "Never used" in the API keys dialog, revoke it, then run mt login again`,
      )
    }
    if (Object.hasOwn(LOGIN_ERRORS, code)) throw new LoginError(code, LOGIN_ERRORS[code])
    const message = data?.error?.message
    throw new LoginError(
      typeof code === "string" ? code : "login_failed",
      typeof message === "string" && message ? message : `login failed with HTTP ${status}`,
    )
  }
}

async function browserLogin({ url, config, values }) {
  const json = Boolean(values.json)
  const replaces = config.servers[url]?.api_key ?? null
  if (replaces) secrets.add(replaces)

  const { status, data } = await postJson(url, "/cli-login", { machine_name: machineName(), replaces_key: replaces })
  if (status !== 200) {
    const message = data?.error?.message
    fail(typeof message === "string" && message ? message : `cannot start a login on ${url} (HTTP ${status})`, status)
  }
  const start = data
  const valid =
    typeof start?.device_secret === "string" &&
    typeof start.login_code === "string" &&
    typeof start.verification_url === "string" &&
    Number(start.expires_in) > 0
  if (!valid) fail(`unexpected response from ${url} (not a login start)`)
  secrets.add(start.device_secret)
  start.expires_in = Number(start.expires_in)
  start.interval = Number(start.interval) > 0 ? Number(start.interval) : 5

  // The link never carries the code: the person types it, so a login link sent
  // by someone else cannot be approved with one click.
  const link = start.verification_url
  if (json) {
    await emit(
      JSON.stringify({ event: "code", login_code: start.login_code, verification_url: link, expires_in: start.expires_in }),
    )
  } else {
    await emit(`Open ${oneLine(link)} and type this code: ${oneLine(start.login_code)}`)
  }
  // Only a link on this server is opened: a server must not make mt open other sites.
  const safe = sameOriginLink(link, url)
  if (!safe) {
    process.stderr.write(`mt: warning: the login link is not on ${url}; not opening it\n`)
  } else if (!values["no-browser"] && canOpenBrowser()) {
    openBrowser(safe.href)
  }

  let issued
  try {
    issued = await pollForKey(url, start)
  } catch (error) {
    if (json) {
      const code = error instanceof LoginError ? error.code : "login_failed"
      const message = error instanceof CliError ? error.message : String(error?.message ?? error)
      await emit(JSON.stringify({ event: "error", code, message }))
    }
    throw error
  }

  const key = issued.api_key
  secrets.add(key)
  const keyName = typeof issued.key_name === "string" ? issued.key_name : null
  const user = issued.user && typeof issued.user === "object" ? issued.user : null

  // Confirm the new key before switching to it, so a key lost on the way never
  // replaces one that works. The server does not revoke the old key; mt does
  // that below, only once the new one is saved and confirmed.
  try {
    await api({ url, key }, "GET", "/me", undefined, { inLogin: true, timeoutMs: STATUS_TIMEOUT_MS })
  } catch (error) {
    if (!(error instanceof CliError)) throw error
    const kept = replaces ? "kept the old key" : "saved nothing"
    const message =
      `could not confirm the new key on ${url} (${error.message}); ${kept}. ` +
      "The new key may show as never used in the app's API keys dialog; revoke it there"
    if (json) await emit(JSON.stringify({ event: "error", code: "key_check_failed", message }))
    fail(message)
  }

  // Read the config again: another mt may have changed it during the wait.
  const latest = loadSavedConfig()
  saveLogin(latest, url, key, keyName, values.default)
  const isDefault = latest.default === url

  let replacedOldKey = false
  // The server says whether the old key belongs to the account that approved.
  // A key of another account (say one pasted in for CI) is left active.
  if (replaces && replaces !== key && issued.replaces_key !== true) {
    process.stderr.write(
      `mt: note: the old key saved for ${url} belongs to another account, so it was left active\n`
    )
  } else if (replaces && replaces !== key) {
    try {
      await api({ url, key: replaces }, "DELETE", "/me/key", undefined, { timeoutMs: STATUS_TIMEOUT_MS })
      replacedOldKey = true
    } catch (error) {
      if (!(error instanceof CliError)) throw error
      // A 401 means the old key is already revoked or unknown: nothing is left to revoke.
      if (error.status === 401) {
        replacedOldKey = true
      } else {
        const warning =
          `the old key on ${url} is still active (${error.message}); revoke it in the app's API keys dialog`
        process.stderr.write(`mt: warning: ${scrub(oneLine(warning))}\n`)
      }
    }
  }

  const who = user?.email ? ` as ${user.email}` : ""
  return {
    compactJson: true,
    json: {
      event: "logged_in",
      server: url,
      user,
      key_name: keyName,
      default: isDefault,
      replaced_old_key: replacedOldKey,
    },
    lines: [`Logged in to ${url}${who} (${dash(keyName)})`],
  }
}

/** Saves a checked key for a server; it becomes the default only when asked or when there is none. */
function saveLogin(config, url, key, keyName, makeDefault) {
  config.servers[url] = { api_key: key, key_name: keyName }
  if (makeDefault || !config.default) config.default = url
  return saveConfig(config)
}

const COMMANDS = {
  login: {
    usage: "mt login [--server URL] [--default] [--no-browser] [--with-key]",
    desc:
      "Log in to a server in the browser: shows a link and a code, opens the link, and waits while you type the " +
      "code there and approve; saves the key in ~/.config/mintask/config.json, one key per server. " +
      "A new key is checked first, then replaces the old one, which mt revokes. " +
      "With --json, the first line holds the code and link and the last line the outcome. " +
      "The key is named mt on <machine>; MINTASK_MACHINE_NAME replaces this machine's host name",
    options: {
      "no-browser": { type: "boolean", desc: "Only print the link (also skipped over SSH or without a display)" },
      "with-key": { type: "boolean", desc: "Read an API key from standard input: mt login --with-key < key.txt" },
      default: { type: "boolean", desc: "Make this server the default (it is anyway when there is none)" },
      url: { type: "string", arg: "URL", desc: "Same as --server" },
    },
    async run({ values }) {
      if (values.url !== undefined && values.server !== undefined) fail("use --server or --url, not both")
      const config = loadSavedConfig()
      const url = chooseServer(values.server ?? values.url, config)
      if (isPlainHttpRemote(url)) {
        process.stderr.write(`mt: warning: ${url} is not https; your key would be sent in plain text\n`)
      }
      if (!values["with-key"]) return browserLogin({ url, config, values })

      const key = await readKeyFromStdin()
      const me = await api({ url, key }, "GET", "/me", undefined, { inLogin: true })
      const keyName = typeof me.key?.name === "string" ? me.key.name : null
      const file = saveLogin(config, url, key, keyName, values.default)
      return {
        json: {
          logged_in: true,
          server: url,
          default: config.default === url,
          user: me.user ?? null,
          key_name: keyName,
          config: file,
        },
        lines: [`Logged in to ${url} as ${dash(me.user?.email)} (${dash(keyName)})`],
      }
    },
  },

  use: {
    usage: "mt use URL",
    desc: "Make a saved server the default",
    options: {},
    args: [1, 1, `a saved server URL, for example: mt use ${DEFAULT_URL}`],
    async run({ values, positionals: [raw] }) {
      if (values.server !== undefined) fail("mt use takes the server as its argument, not --server")
      const config = loadSavedConfig()
      const url = serverUrl(raw)
      if (!config.servers[url]) fail(`${url} is not a saved server (log in first: mt login --server ${url})`)
      config.default = url
      const file = saveConfig(config)
      return { json: { default: url, config: file }, lines: [`Default server is now ${url}`] }
    },
  },

  logout: {
    usage: "mt logout [--server URL]",
    desc: "Revoke the saved key on a server and remove the server from the config file",
    options: {},
    async run({ values }) {
      const config = loadSavedConfig()
      const url = chooseServer(values.server, config)
      const entry = config.servers[url]
      if (!entry) fail(`not logged in to ${url}`)
      let warning = null
      try {
        await api({ url, key: entry.api_key }, "DELETE", "/me/key", undefined, { timeoutMs: STATUS_TIMEOUT_MS })
      } catch (error) {
        if (!(error instanceof CliError)) throw error
        // A 401 means the key is already revoked or unknown: nothing is left to revoke.
        if (error.status !== 401) {
          warning = `could not revoke the key on ${url} (${error.message}); revoke it in the app's API keys dialog`
        }
      }
      delete config.servers[url]
      if (config.default === url) config.default = null
      const file = saveConfig(config)
      if (warning) process.stderr.write(`mt: warning: ${scrub(oneLine(warning))}\n`)
      return {
        json: { logged_out: true, server: url, revoked: warning === null, config: file },
        lines: [`Logged out of ${url}`],
      }
    },
  },

  status: {
    usage: "mt status [--server URL] [--all]",
    desc: "Check a server's health, signed-in user and key name; exits 1 if anything is wrong",
    options: {
      all: { type: "boolean", desc: "Check every saved server" },
    },
    async run({ values }) {
      if (values.all && values.server !== undefined) fail("use --server or --all, not both")
      const config = loadSavedConfig()
      const urls = values.all ? Object.keys(config.servers) : [chooseServer(values.server, config)]
      if (urls.length === 0) fail("no saved servers (run mt login)")
      const checks = await Promise.all(urls.map((url) => checkServer(url, keyFor(url, config), url === config.default)))
      const reports = checks.map((check) => check.report)
      const failed = reports.filter((report) => !report.ok)
      return {
        json: { ok: failed.length === 0, servers: reports },
        lines: checks.flatMap((check, i) => (i === 0 ? check.lines : ["", ...check.lines])),
        failure: failed.length
          ? `status check failed for ${failed.map((report) => report.server).join(", ")}`
          : null,
      }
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
  server: {
    type: "string",
    arg: "URL",
    desc: `Server to use (default: MINTASK_URL, the config default, or ${DEFAULT_URL})`,
  },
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
    `server: --server, then MINTASK_URL, then the config default, then ${DEFAULT_URL}`,
    "config: ~/.config/mintask/config.json keeps one key per server and a default server;",
    "mt login adds a server, mt use changes the default, mt logout removes a server",
    "keys: MINTASK_API_KEY goes only to the server MINTASK_URL names (or to the default",
    "when MINTASK_URL is unset); every other server gets its own saved key",
    "model: MINTASK_MODEL names the AI model making changes, like --model on writes;",
    "--model wins over it, and an empty value means no model",
    "exit codes: 0 on success, 1 on any error or failed mt status check (one line on stderr)",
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
  const cfg = () => (config ??= loadConfig(values.server))
  const result = await command.run({ cfg, values, positionals })
  // A command that streams events (browser login) prints one compact JSON line per event.
  if (values.json) process.stdout.write(scrub(JSON.stringify(result.json, null, result.compactJson ? 0 : 2)) + "\n")
  else print(result.lines)
  // A command that printed its report but still failed (mt status).
  if (result.failure) {
    process.stderr.write(`mt: ${scrub(oneLine(result.failure))}\n`)
    process.exitCode = 1
  }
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
