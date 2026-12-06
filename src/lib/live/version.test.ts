import { eq, inArray } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { getDb } from "@/db"
import { projects, tickets } from "@/db/schema"
import { importTickets } from "@/lib/tickets/server/import"
import { createProject, renameProject } from "@/lib/tickets/server/projects"
import {
  addNote,
  createTicket,
  deleteTicket,
  listBoardTickets,
  moveTicket,
  updateTicket,
} from "@/lib/tickets/server/tickets"
import { importSchema, ticketCreateSchema } from "@/lib/tickets/validation"

import { testUserId } from "../../../tests/test-user-id"
import { bumpProjectVersion } from "./version"

/*
 * Integration test against the Neon dev branch (.env.development.local).
 * Every board write bumps its project's version exactly once, atomically:
 * a write that fails leaves the version where it was.
 */

const userId = testUserId()
const KEY = "LV"
let projectId: string

async function version() {
  const [row] = await getDb()
    .select({ version: projects.version })
    .from(projects)
    .where(eq(projects.id, projectId))
  return row.version
}

/** Runs `write` and returns how much the project version moved. */
async function bumpsOf(write: () => Promise<unknown>) {
  const before = await version()
  await write()
  return (await version()) - before
}

/** A Postgres deadlock, however the driver wrapped it. */
function isDeadlock(error: unknown): boolean {
  for (let e = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === "40P01") return true
    if (/deadlock/i.test(String((e as { message?: unknown }).message))) return true
  }
  return false
}

const create = (title: string, ref?: string) =>
  createTicket(userId, ticketCreateSchema.parse({ project: KEY, title, ref }))

describe("project version bumps", () => {
  beforeAll(async () => {
    const project = await createProject(userId, { key: KEY, name: "Live" })
    projectId = project.id
  })

  afterAll(async () => {
    const db = getDb()
    await db.delete(tickets).where(inArray(tickets.userId, [userId]))
    await db.delete(projects).where(inArray(projects.userId, [userId]))
  })

  it("starts at 0 and the helper bumps by 1 inside a batch", async () => {
    expect(await version()).toBe(0)
    const db = getDb()
    expect(
      await bumpsOf(() => db.batch([bumpProjectVersion(projectId)]))
    ).toBe(1)
  })

  it("bumps once on create, update, note, move and delete", async () => {
    let key = ""
    expect(
      await bumpsOf(async () => {
        key = (await create("First", "LV-A")).key
      })
    ).toBe(1)
    expect(await bumpsOf(() => updateTicket(userId, key, { title: "Renamed" }))).toBe(1)
    expect(await bumpsOf(() => addNote(userId, key, "plain", "me"))).toBe(1)
    expect(
      await bumpsOf(() =>
        addNote(userId, key, "by model", "agent", { model: "claude-opus-5-5" })
      )
    ).toBe(1)

    const second = await create("Second")
    const third = await create("Third")
    expect(
      await bumpsOf(() =>
        moveTicket(userId, third.id, "backlog", [third.id, second.id])
      )
    ).toBe(1)
    expect(await bumpsOf(() => updateTicket(userId, third.key, { parent: key }))).toBe(1)
    expect(await bumpsOf(() => updateTicket(userId, third.key, { parent: null }))).toBe(1)
    expect(await bumpsOf(() => deleteTicket(userId, second.key))).toBe(1)
  })

  it("bumps once on each blocker write and not on a refused loop", async () => {
    const blocker = await create("Blocker")
    let waiting = ""
    expect(
      await bumpsOf(async () => {
        waiting = (
          await createTicket(
            userId,
            ticketCreateSchema.parse({
              project: KEY,
              title: "Waiting",
              blocked_by: [blocker.key],
            })
          )
        ).key
      })
    ).toBe(1)
    const other = await create("Other blocker")
    expect(
      await bumpsOf(() =>
        updateTicket(userId, waiting, { blocked_by: [blocker.key, other.key] })
      )
    ).toBe(1)
    expect(
      await bumpsOf(() =>
        expect(
          updateTicket(userId, blocker.key, { blocked_by: [waiting] })
        ).rejects.toMatchObject({ status: 422 })
      )
    ).toBe(0)
    expect(await bumpsOf(() => updateTicket(userId, waiting, { blocked_by: [] }))).toBe(1)
    expect(
      await bumpsOf(() => updateTicket(userId, waiting, { blocked_by: [other.key] }))
    ).toBe(1)
    // Deleting a blocker drops its link in the same single bump.
    expect(await bumpsOf(() => deleteTicket(userId, other.key))).toBe(1)
  })

  it("bumps once per import batch and not on a dry run or a no-op", async () => {
    const input = importSchema.parse({
      project: KEY,
      tickets: [
        { ref: "IM-1", title: "Imported one" },
        { ref: "IM-2", title: "Imported two" },
      ],
    })
    expect(await bumpsOf(() => importTickets(userId, input, { dryRun: true }))).toBe(0)
    expect(await bumpsOf(() => importTickets(userId, input, { dryRun: false }))).toBe(1)
    expect(await bumpsOf(() => importTickets(userId, input, { dryRun: false }))).toBe(0)
  })

  it("bumps once on a project rename and keeps its result", async () => {
    let renamed
    expect(
      await bumpsOf(async () => {
        renamed = await renameProject(userId, KEY, { name: "Live 2" })
      })
    ).toBe(1)
    expect(renamed).toMatchObject({ key: KEY, name: "Live 2" })
    expect(Object.keys(renamed ?? {}).sort()).toEqual(["created_at", "id", "key", "name"])
  })

  it("loads the board with a version no newer than its tickets", async () => {
    const board = await listBoardTickets(userId, KEY.toLowerCase())
    expect(board.version).toBe(String(await version()))
    expect(board.projectId).toBe(projectId)
    expect(board.tickets.length).toBeGreaterThan(0)
    expect(board.tickets.every((ticket) => ticket.project === KEY)).toBe(true)
    await expect(listBoardTickets(userId, "NOPE")).rejects.toMatchObject({
      status: 404,
    })
  })

  // Every write locks the project row before ticket rows, so writes that
  // touch the same tickets queue instead of deadlocking (40P01).
  it("never deadlocks a delete against a create under it", async () => {
    for (let round = 0; round < 20; round++) {
      const parent = await create(`Parent ${round}`)
      const results = await Promise.allSettled([
        deleteTicket(userId, parent.key),
        createTicket(
          userId,
          ticketCreateSchema.parse({
            project: KEY,
            title: `Child ${round}`,
            parent: parent.key,
          })
        ),
      ])
      expect(results[0].status).toBe("fulfilled")
      const deadlocks = results.filter(
        (result) => result.status === "rejected" && isDeadlock(result.reason)
      )
      expect(deadlocks).toEqual([])
    }
  }, 120_000)

  it("never deadlocks two moves in the same lane", async () => {
    const lane = await Promise.all(
      ["M1", "M2", "M3", "M4"].map((title) => create(title))
    )
    const ids = lane.map((ticket) => ticket.id)
    for (let round = 0; round < 10; round++) {
      const results = await Promise.allSettled([
        moveTicket(userId, ids[0], "backlog", [...ids].reverse()),
        moveTicket(userId, ids[3], "backlog", [ids[3], ...ids.slice(0, 3)]),
      ])
      expect(results.map((result) => result.status)).toEqual([
        "fulfilled",
        "fulfilled",
      ])
    }
  }, 120_000)

  it("does not bump when the write fails", async () => {
    const other = await create("Other", "LV-B")
    expect(
      await bumpsOf(() =>
        expect(create("Dup", "LV-B")).rejects.toMatchObject({ status: 409 })
      )
    ).toBe(0)
    expect(
      await bumpsOf(() =>
        expect(updateTicket(userId, other.key, { ref: "LV-A" })).rejects.toMatchObject({
          status: 409,
        })
      )
    ).toBe(0)
    expect(
      await bumpsOf(() =>
        expect(deleteTicket(userId, `${KEY}-9999`)).rejects.toMatchObject({ status: 404 })
      )
    ).toBe(0)
  })
})
