import { execFile } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { getDb } from "@/db"
import { apiKeys } from "@/db/schema"

import { sweepStale } from "../api/global-cleanup"
import { cleanupUsers, createTestUser, type TestUser } from "../api/helpers"

// Override with MT_TEST_SERVER when a dev server already runs on another port.
const SERVER = process.env.MT_TEST_SERVER ?? "http://localhost:3100"
const BIN = path.resolve(__dirname, "../../bin/mt.mjs")
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "mt-cli-home-"))

let user: TestUser
let projectKey = ""

type Result = { code: number; stdout: string; stderr: string }
type Opts = { key?: string | null; url?: string; stdin?: string; home?: string; model?: string }

function mt(args: string[], opts: Opts = {}) {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    PATH: process.env.PATH ?? "",
    HOME: opts.home ?? HOME,
    MINTASK_URL: opts.url ?? SERVER,
  }
  if (opts.model !== undefined) env.MINTASK_MODEL = opts.model
  const key = opts.key === undefined ? user.key : opts.key
  if (key) env.MINTASK_API_KEY = key
  return new Promise<Result>((resolve) => {
    const child = execFile("node", [BIN, ...args], { env, timeout: 30_000 }, (error, stdout, stderr) => {
      const code = error ? ((error as { code?: number }).code ?? 1) : 0
      resolve({ code: typeof code === "number" ? code : 1, stdout, stderr })
    })
    child.stdin?.end(opts.stdin ?? "")
  })
}

async function ok(args: string[], opts?: Opts) {
  const r = await mt(args, opts)
  if (r.code !== 0) throw new Error(`mt ${args.join(" ")} exited ${r.code}: ${r.stderr}`)
  return r.stdout
}

function expectFail(r: Result, pattern: RegExp) {
  expect(r.code).toBe(1)
  expect(r.stdout).toBe("")
  expect(r.stderr.trim().split("\n")).toHaveLength(1)
  expect(r.stderr).toMatch(/^mt: /)
  expect(r.stderr).toMatch(pattern)
}

const ids = (out: string) =>
  out
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split(/\s+/)[0])

function tempHome(prefix: string) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

beforeAll(async () => {
  try {
    await fetch(`${SERVER}/api/v1/projects`, { signal: AbortSignal.timeout(10_000) })
  } catch {
    throw new Error(`CLI tests need a running dev server at ${SERVER} (start it with: npm run dev -- -p 3100)`)
  }
  // The CLI config has no globalSetup: sweep rows left by crashed runs here.
  await sweepStale()
  user = await createTestUser("cli-agent")
  const letters = Array.from({ length: 4 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26)))
  projectKey = `T${letters.join("")}`
})

afterAll(async () => {
  await cleanupUsers()
  fs.rmSync(HOME, { recursive: true, force: true })
})

describe("mt cli", () => {
  it("login saves a 600 config from a key on stdin and then works with no env key", async () => {
    const home = tempHome("mt-cli-login-")
    try {
      const r = await mt(["login"], { key: null, stdin: `${user.key}\n`, home })
      expect(r.code, r.stderr).toBe(0)
      expect(r.stdout).toBe(`Logged in to ${SERVER}\n`)
      expect(r.stdout + r.stderr).not.toContain(user.key)
      const file = path.join(home, ".config/mintask/config.json")
      expect(fs.statSync(file).mode & 0o777).toBe(0o600)
      expect(fs.statSync(path.dirname(file)).mode & 0o777).toBe(0o700)
      expect(JSON.parse(fs.readFileSync(file, "utf8"))).toMatchObject({ url: SERVER, api_key: user.key })
      expect((await mt(["projects"], { key: null, home })).code).toBe(0)
    } finally {
      fs.rmSync(home, { recursive: true, force: true })
    }
  })

  it("login with a bad key exits 1 and writes no config", async () => {
    const home = tempHome("mt-cli-badlogin-")
    try {
      const r = await mt(["login"], { key: null, stdin: "mt_notarealkey\n", home })
      expectFail(r, /unauthorized/)
      expect(fs.existsSync(path.join(home, ".config/mintask/config.json"))).toBe(false)
    } finally {
      fs.rmSync(home, { recursive: true, force: true })
    }
  })

  it("projects is empty, then project add creates and lists a project", async () => {
    expect(await ok(["projects"])).toBe("no projects\n")
    expect(await ok(["project", "add", projectKey.toLowerCase(), "CLI Test"])).toBe(`${projectKey}  CLI Test\n`)
    expect(await ok(["projects"])).toBe(`${projectKey}  CLI Test\n`)
    expectFail(await mt(["project", "add", projectKey, "Dup"]), /.+/)
    expectFail(await mt(["project", "add", "x", "Bad"]), /.+/)
  })

  it("add creates tickets with flags and prints their line", async () => {
    const a = await ok(["add", "Foundation", "--project", projectKey, "--milestone", "M0", "--kind", "milestone", "--ref", "M0"])
    expect(a).toMatch(new RegExp(`^${projectKey}-1 +backlog +M0 +M0 +Foundation\\n$`))
    const b = await ok([
      "add", "db roles", "--project", projectKey, "--milestone", "M0", "--kind", "brief", "--ref", "M0-2",
      "--parent", "M0", "--brief", "briefs/M0-2.md", "--body", "Short markdown.", "--status", "todo",
    ])
    expect(b).toMatch(new RegExp(`^${projectKey}-2 +todo +M0 +M0-2 +db roles\\n$`))
    const c = await ok(["add", "plain task", "--project", projectKey, "--priority", "Low", "--due", "2026-06-01"])
    expect(c).toMatch(new RegExp(`^${projectKey}-3 +backlog +- +- +plain task\\n$`))
    expectFail(await mt(["add", "no project"]), /.+/)
    expectFail(await mt(["add", "x", "--project", projectKey, "--priority", "urgent"]), /unknown priority/)
    expectFail(await mt(["add", "x", "--project", projectKey, "--due", "2026-02-30"]), /invalid due date/)
  })

  it("show works by number and by KEY:ref", async () => {
    const byNum = await ok(["show", `${projectKey}-2`])
    const byRef = await ok(["show", `${projectKey}:M0-2`])
    expect(byRef).toBe(byNum)
    expect(byNum).toMatch(/^\S+ +todo +M0 +M0-2 +db roles\n/)
    expect(byNum).toMatch(/^kind +brief$/m)
    expect(byNum).toMatch(new RegExp(`^parent +${projectKey}-1 +Foundation$`, "m"))
    expect(byNum).toMatch(/^brief +briefs\/M0-2\.md$/m)
    expect(byNum).toContain("Short markdown.")
    expect(byNum).toMatch(/^priority +-$/m)
    expect(byNum).toMatch(/^due +-$/m)
    const dated = await ok(["show", `${projectKey}-3`])
    expect(dated).toMatch(/^priority +low$/m)
    expect(dated).toMatch(/^due +2026-06-01$/m)
    const parent = await ok(["show", `${projectKey}-1`])
    expect(parent).toContain("children (1):")
    expect(parent).toMatch(new RegExp(`${projectKey}-2 +todo +M0 +M0-2 +db roles`))
    expectFail(await mt(["show", `${projectKey}-999`]), /.+/)
  })

  it("list filters by project, status, milestone, kind, q and --mine-open", async () => {
    const p = ["list", "--project", projectKey]
    expect(ids(await ok(p)).sort()).toEqual([`${projectKey}-1`, `${projectKey}-2`, `${projectKey}-3`])
    expect(ids(await ok([...p, "--status", "todo"]))).toEqual([`${projectKey}-2`])
    expect(ids(await ok([...p, "--status", "todo,backlog"]))).toHaveLength(3)
    expect(ids(await ok([...p, "--milestone", "M0"])).sort()).toEqual([`${projectKey}-1`, `${projectKey}-2`])
    expect(ids(await ok([...p, "--kind", "task"]))).toEqual([`${projectKey}-3`])
    expect(ids(await ok([...p, "--q", "roles"]))).toEqual([`${projectKey}-2`])
    expect(ids(await ok([...p, "--priority", "low,high"]))).toEqual([`${projectKey}-3`])
    expect(ids(await ok([...p, "--mine-open"]))).toEqual([`${projectKey}-2`])
    expect(await ok([...p, "--q", "zzz-no-match"])).toBe("no tickets\n")
    expectFail(await mt(["list", "--mine-open", "--status", "todo"]), /mine-open/)
  })

  it("move changes status, accepts in-progress, rejects unknown status", async () => {
    const out = await ok(["move", `${projectKey}-2`, "in-progress"])
    expect(out).toMatch(new RegExp(`^${projectKey}-2 +in_progress +M0 +M0-2 +db roles\\n$`))
    expectFail(await mt(["move", `${projectKey}-2`, "bogus"]), /.+/)
    expect(await ok(["list", "--project", projectKey, "--mine-open"])).toContain("in_progress")
  })

  it("edit changes fields and clears them with an empty string", async () => {
    const t = `${projectKey}-2`
    const e1 = await ok(["edit", t, "--title", "db roles and RLS", "--pr", "https://github.com/acme/x/pull/4"])
    expect(e1).toMatch(/db roles and RLS\n$/)
    expect(await ok(["show", t])).toMatch(/^pr +https:\/\/github\.com\/acme\/x\/pull\/4$/m)
    await ok(["edit", t, "--pr", "", "--brief", "", "--milestone", ""])
    const shown = await ok(["show", t])
    expect(shown).toMatch(/^pr +-$/m)
    expect(shown).toMatch(/^brief +-$/m)
    expect(shown).toMatch(/^milestone +-$/m)
    await ok(["edit", t, "--priority", "high", "--due", "2026-12-31"])
    const dated = await ok(["show", t])
    expect(dated).toMatch(/^priority +high$/m)
    expect(dated).toMatch(/^due +2026-12-31$/m)
    await ok(["edit", t, "--priority", "", "--due", ""])
    const cleared = await ok(["show", t])
    expect(cleared).toMatch(/^priority +-$/m)
    expect(cleared).toMatch(/^due +-$/m)
    expectFail(await mt(["edit", t, "--due", "2026-13-01"]), /invalid due date/)
    expectFail(await mt(["edit", t]), /nothing to change/)
  })

  it("link --pr attaches a pull request", async () => {
    const url = "https://github.com/acme/x/pull/9"
    const out = await ok(["link", `${projectKey}-3`, "--pr", url])
    expect(out).toMatch(new RegExp(`^${projectKey}-3 .*plain task\\npr +${url.replaceAll(".", "\\.")}\\n$`))
    expectFail(await mt(["link", `${projectKey}-3`]), /.+/)
  })

  it("note records the key name as author and show lists it", async () => {
    const out = await ok(["note", `${projectKey}-2`, "Opened PR, waiting on review."])
    expect(out).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d +cli-agent +Opened PR, waiting on review\.\n$/)
    const shown = await ok(["show", `${projectKey}-2`])
    expect(shown).toContain("notes (1):")
    expect(shown).toMatch(/cli-agent +Opened PR, waiting on review\./)
  })

  it("board prints status counts and open tickets by milestone", async () => {
    const out = await ok(["board", "--project", projectKey])
    expect(out.split("\n")[0]).toBe("backlog 2  todo 0  in_progress 1  in_review 0  done 0")
    expect(out).toMatch(/^M0 +\(1 open\)$/m)
    expect(out).toMatch(/^no milestone +\(2 open\)$/m)
    expect(out.indexOf("M0  (")).toBeLessThan(out.indexOf("no milestone"))
    expect(out).toMatch(new RegExp(`^  ${projectKey}-2 +in_progress`, "m"))
  })

  it("import dry-run writes nothing, import creates, and a re-run is a no-op", async () => {
    const plan = {
      project: projectKey,
      tickets: [
        { ref: "I0", kind: "milestone", title: "Imported milestone", milestone: "I0" },
        { ref: "I0-1", kind: "brief", title: "Imported brief", milestone: "I0", parent: "I0", sort_order: 1 },
      ],
    }
    const file = path.join(HOME, "plan.json")
    fs.writeFileSync(file, JSON.stringify(plan))

    const dry = await ok(["import", file, "--dry-run"])
    expect(dry.split("\n")[0]).toBe("dry run: created 2, updated 0, unchanged 0")
    expect(dry).toMatch(/^I0 +- +created$/m)
    expect(await ok(["list", "--project", projectKey, "--milestone", "I0"])).toBe("no tickets\n")

    const real = await ok(["import", file])
    expect(real.split("\n")[0]).toBe("created 2, updated 0, unchanged 0")
    expect(real).toMatch(new RegExp(`^I0-1 +${projectKey}-\\d+ +created$`, "m"))

    const again = await ok(["import", file])
    expect(again.split("\n")[0]).toBe("created 0, updated 0, unchanged 2")
    expect(again).not.toMatch(/created$/m)

    const bad = path.join(HOME, "bad.json")
    fs.writeFileSync(bad, "{nope")
    expectFail(await mt(["import", bad]), /not valid JSON/)
    expectFail(await mt(["import", path.join(HOME, "missing.json")]), /.+/)
  })

  it("--json prints only parseable API JSON", async () => {
    const list = JSON.parse(await ok(["list", "--project", projectKey, "--json"]))
    expect(list.tickets.length).toBeGreaterThanOrEqual(3)
    const projects = JSON.parse(await ok(["projects", "--json"]))
    expect(projects.projects[0].key).toBe(projectKey)
    const show = JSON.parse(await ok(["show", `${projectKey}-2`, "--json"]))
    expect(show.notes.length).toBe(1)
  })

  it("--help works for the global command and every subcommand without a key", async () => {
    const g = await mt(["--help"], { key: null })
    expect(g.code).toBe(0)
    expect(g.stdout).toMatch(/^usage: mt <command>/m)
    for (const cmd of ["login", "projects", "list", "ready", "show", "add", "move", "edit", "link", "note", "rm", "import", "board"]) {
      const r = await mt([cmd, "--help"], { key: null })
      expect(r.code, cmd).toBe(0)
      expect(r.stdout, cmd).toMatch(new RegExp(`^usage: mt ${cmd}`))
    }
    for (const sub of ["add", "rename", "delete"]) {
      const pa = await mt(["project", sub, "--help"], { key: null })
      expect(pa.code, sub).toBe(0)
      expect(pa.stdout, sub).toMatch(new RegExp(`^usage: mt project ${sub}`))
    }
  })

  it("errors exit 1 with one stderr line and empty stdout", async () => {
    expectFail(await mt(["nonsense"]), /unknown command/)
    expectFail(await mt(["list", "--bogus"]), /unknown flag/)
    expectFail(await mt(["show"]), /.+/)
    expectFail(await mt(["projects"], { key: null }), /no API key/)
  })

  it("rm without --yes fails on a non-TTY; with --yes deletes and children are unparented", async () => {
    expectFail(await mt(["rm", `${projectKey}-3`]), /--yes/)
    expect(await ok(["show", `${projectKey}-3`])).toContain("plain task")

    expect(await ok(["rm", `${projectKey}-1`, "--yes"])).toBe(`deleted ${projectKey}-1\n`)
    expectFail(await mt(["show", `${projectKey}-1`]), /.+/)
    expect(await ok(["show", `${projectKey}-2`])).toMatch(/^parent +-$/m)
    expect(await ok(["rm", `${projectKey}-3`, "--yes"])).toBe(`deleted ${projectKey}-3\n`)
  })

  it("project rename keeps the key; project delete needs --yes off a TTY and removes the tickets", async () => {
    // Differs from projectKey in its last letter, so the two never collide.
    const key = `${projectKey.slice(0, 4)}${projectKey.endsWith("Z") ? "Y" : "Z"}`
    await ok(["project", "add", key, "Short lived"])
    await ok(["add", "first", "--project", key])
    await ok(["add", "second", "--project", key])

    expect(await ok(["project", "rename", key.toLowerCase(), "Renamed project"])).toBe(
      `${key}  Renamed project\n`
    )
    expect(await ok(["projects"])).toMatch(new RegExp(`^${key} +Renamed project$`, "m"))
    expect(await ok(["show", `${key}-1`])).toContain("first")
    expectFail(await mt(["project", "rename", key, "   "]), /name cannot be empty/)
    expectFail(await mt(["project", "rename", "NOPEQ", "x"]), /not found/)

    expectFail(await mt(["project", "delete", key]), /--yes/)
    expect(await ok(["projects"])).toContain(key)
    // The server itself refuses a delete without X-Confirm-Project; mt sends it.
    const raw = await fetch(`${SERVER}/api/v1/projects/${key}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${user.key}` },
      signal: AbortSignal.timeout(10_000),
    })
    expect(raw.status).toBe(428)
    expect(((await raw.json()) as { error: { code: string } }).error.code).toBe("confirmation_required")
    expect(await ok(["projects"])).toContain(key)
    expect(await ok(["project", "delete", key, "--yes"])).toBe(`deleted ${key} and 2 tickets\n`)
    expect(await ok(["projects"])).not.toContain(key)
    expectFail(await mt(["show", `${key}-1`]), /.+/)
    expectFail(await mt(["project", "delete", key, "--yes"]), /not found/)
    expectFail(await mt(["project", "delete", "x1", "--yes"]), /invalid project key/)
    expectFail(await mt(["project", "nope"]), /unknown command 'project nope'/)
  })

  it("an unreachable URL gives a clear one-line message", async () => {
    expectFail(await mt(["projects"], { url: "http://127.0.0.1:9" }), /cannot reach http:\/\/127\.0\.0\.1:9/)
  })

  it("--model and MINTASK_MODEL record the model on tickets and notes", async () => {
    type Shown = { ticket: { model: string | null }; notes: { text: string; model: string | null }[] }
    const show = async (id: string) => JSON.parse(await ok(["show", id, "--json"])) as Shown

    const added = await ok(["add", "model task", "--project", projectKey, "--model", "claude-opus-5-5", "--json"])
    const id = (JSON.parse(added) as { ticket: { key: string } }).ticket.key
    expect((await show(id)).ticket.model).toBe("claude-opus-5-5")

    await ok(["move", id, "todo", "--model", "gpt-5.1"])
    expect((await show(id)).ticket.model).toBe("gpt-5.1")

    await ok(["note", id, "flag note", "--model", "gemini-3-pro"])
    await ok(["note", id, "env note"], { model: "claude-sonnet-5" })
    await ok(["note", id, "flag beats env", "--model", "o4-mini"], { model: "claude-sonnet-5" })
    await ok(["note", id, "no model"], { model: "" })
    const shown = await show(id)
    const byText = Object.fromEntries(shown.notes.map((n) => [n.text, n.model]))
    expect(byText["flag note"]).toBe("gemini-3-pro")
    expect(byText["env note"]).toBe("claude-sonnet-5")
    expect(byText["flag beats env"]).toBe("o4-mini")
    expect(byText["no model"]).toBeNull()
    // A note without a model leaves the ticket's model as the last one named.
    expect(shown.ticket.model).toBe("o4-mini")

    const human = await ok(["show", id])
    expect(human).toMatch(/^model +o4-mini$/m)
    expect(human).toMatch(/cli-agent \(gemini-3-pro\) +flag note/)
    expect(human).toMatch(/cli-agent +no model/)

    expectFail(await mt(["note", id, "bad model", "--model=has space"]), /X-Mintask-Model: use 1 to 64 characters/)
    expectFail(await mt(["move", id, "done"], { model: "x".repeat(65) }), /X-Mintask-Model: use 1 to 64 characters/)
    expect((await show(id)).notes.map((n) => n.text)).not.toContain("bad model")

    expect(await ok(["rm", id, "--yes"])).toBe(`deleted ${id}\n`)
  })

  it("--blocked-by sets and clears blockers, show lists both sides, ready lists what can start", async () => {
    type Added = { ticket: { key: string; blocked_by: string[]; blocked: boolean } }
    const add = async (title: string, ...flags: string[]) =>
      (JSON.parse(await ok(["add", title, "--project", projectKey, "--milestone", "B1", ...flags, "--json"])) as Added)
        .ticket
    const a = await add("blocker A", "--status", "todo")
    const b = await add("blocker B", "--status", "todo")
    const c = await add("waits on both", "--status", "todo", "--blocked-by", `${a.key}, ${b.key}`)
    await add("B1 milestone", "--kind", "milestone", "--status", "todo")
    await add("parked", "--status", "backlog")
    expect(c.blocked_by).toEqual([a.key, b.key])
    expect(c.blocked).toBe(true)

    const shownC = await ok(["show", c.key])
    expect(shownC).toContain("blocked by (2):")
    expect(shownC).toMatch(new RegExp(`^  ${a.key} +todo +blocker A$`, "m"))
    expect(shownC).toMatch(new RegExp(`^  ${b.key} +todo +blocker B$`, "m"))
    expect(shownC).not.toContain("blocks (")
    const shownA = await ok(["show", a.key])
    expect(shownA).toContain("blocks (1):")
    expect(shownA).toMatch(new RegExp(`^  ${c.key} +todo +waits on both$`, "m"))
    expect(shownA).not.toContain("blocked by (")

    const ready = ["ready", "--project", projectKey.toLowerCase(), "--milestone", "B1"]
    expect(ids(await ok(ready)).sort()).toEqual([a.key, b.key].sort())
    await ok(["move", a.key, "in_review"])
    expect(ids(await ok(ready))).toEqual([b.key])
    await ok(["move", b.key, "done"])
    expect(ids(await ok(ready))).toEqual([c.key])
    expect(await ok(["ready", "--project", projectKey, "--milestone", "ZZ9"])).toBe(
      `nothing ready in ${projectKey} ZZ9\n`
    )
    const readyJson = JSON.parse(await ok([...ready, "--json"])) as Record<string, unknown>
    const listJson = JSON.parse(await ok(["list", "--project", projectKey, "--json"])) as Record<string, unknown>
    expect(Object.keys(readyJson).sort()).toEqual(Object.keys(listJson).sort())
    expect((readyJson.tickets as { key: string }[]).map((t) => t.key)).toEqual([c.key])
    expectFail(await mt(["ready"]), /--project is required/)

    const cleared = JSON.parse(await ok(["edit", c.key, "--blocked-by", "", "--json"])) as Added
    expect(cleared.ticket.blocked_by).toEqual([])
    expect(cleared.ticket.blocked).toBe(false)
    expect(await ok(["show", c.key])).not.toContain("blocked by (")
    const reset = JSON.parse(await ok(["edit", c.key, "--blocked-by", a.key, "--json"])) as Added
    expect(reset.ticket.blocked_by).toEqual([a.key])
  })

  it("a revoked key exits 1 with the unauthorized message", async () => {
    const extra = await createTestUser("revoke-me")
    expect((await mt(["projects"], { key: extra.key })).code).toBe(0)
    await getDb().update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, extra.keyId))
    const r = await mt(["projects"], { key: extra.key })
    expectFail(r, /unauthorized/)
    expect(r.stderr).not.toContain(extra.key)
  })
})
