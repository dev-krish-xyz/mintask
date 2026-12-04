"use server"

import { redirect, RedirectType } from "next/navigation"
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm"

import { getDb } from "@/db"
import { assembleIdeas, assembleWorkspaces } from "@/db/map"
import { ideas, subtasks, tasks, workspaces } from "@/db/schema"
import { requireUserId, UnauthorizedError } from "@/lib/auth/session"
import { addDaysToKey, formatWeekday } from "@/lib/dates"
import {
  getTaskProgress,
  SYNC_LOOKBACK_DAYS,
  taskRootId,
  type Idea,
  type Workspace,
} from "@/lib/tasks"

export type StoreSnapshot = {
  workspaces: Workspace[]
  ideas: Idea[]
}


/**
 * The signed-in user id. When the session is gone (signed out elsewhere,
 * password reset), sends the person to sign in instead of failing silently.
 * `redirect` must run outside the try block.
 */
async function requireSignedInUserId(): Promise<string> {
  let userId: string | null = null
  try {
    userId = await requireUserId()
  } catch (error) {
    if (!(error instanceof UnauthorizedError)) throw error
  }
  if (!userId) redirect("/sign-in", RedirectType.replace)
  return userId
}

async function loadStore(userId: string): Promise<StoreSnapshot> {
  const db = getDb()
  const [workspaceRows, ideaRows] = await Promise.all([
    db
      .select()
      .from(workspaces)
      .where(eq(workspaces.userId, userId))
      .orderBy(desc(workspaces.date)),
    db
      .select()
      .from(ideas)
      .where(eq(ideas.userId, userId))
      .orderBy(desc(ideas.createdAt)),
  ])

  if (workspaceRows.length === 0) {
    return {
      workspaces: [],
      ideas: assembleIdeas(ideaRows),
    }
  }

  const workspaceIds = workspaceRows.map((row) => row.id)
  const taskRows = await db
    .select()
    .from(tasks)
    .where(inArray(tasks.workspaceId, workspaceIds))
    .orderBy(desc(tasks.createdAt))

  const taskIds = taskRows.map((row) => row.id)
  const subtaskRows =
    taskIds.length === 0
      ? []
      : await db
          .select()
          .from(subtasks)
          .where(inArray(subtasks.taskId, taskIds))
          .orderBy(asc(subtasks.sortOrder))

  return {
    workspaces: assembleWorkspaces(workspaceRows, taskRows, subtaskRows),
    ideas: assembleIdeas(ideaRows),
  }
}

export async function listWorkspaces(): Promise<StoreSnapshot> {
  const userId = await requireSignedInUserId()
  return loadStore(userId)
}

async function ownedWorkspace(userId: string, workspaceId: string) {
  const [row] = await getDb()
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
    .limit(1)
  if (!row) throw new Error("Workspace not found")
  return row
}

async function ownedTask(userId: string, taskId: string) {
  const [row] = await getDb()
    .select({
      id: tasks.id,
      workspaceId: tasks.workspaceId,
      completed: tasks.completed,
    })
    .from(tasks)
    .innerJoin(workspaces, eq(workspaces.id, tasks.workspaceId))
    .where(and(eq(tasks.id, taskId), eq(workspaces.userId, userId)))
    .limit(1)
  if (!row) throw new Error("Task not found")
  return row
}

async function ownedIdea(userId: string, ideaId: string) {
  const [row] = await getDb()
    .select({ id: ideas.id })
    .from(ideas)
    .where(and(eq(ideas.id, ideaId), eq(ideas.userId, userId)))
    .limit(1)
  if (!row) throw new Error("Idea not found")
  return row
}

async function getOrCreateWorkspace(
  userId: string,
  date: string,
  id?: string
) {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.userId, userId), eq(workspaces.date, date)))
    .limit(1)
  if (existing) return existing

  const [created] = await db
    .insert(workspaces)
    .values({
      id: id ?? crypto.randomUUID(),
      userId,
      date,
      title: formatWeekday(date),
    })
    .onConflictDoNothing({ target: [workspaces.userId, workspaces.date] })
    .returning()

  if (created) return created

  const [again] = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.userId, userId), eq(workspaces.date, date)))
    .limit(1)
  if (!again) throw new Error("Workspace not found")
  return again
}

export async function createWorkspaceAction(date: string, id: string) {
  const userId = await requireSignedInUserId()
  await getOrCreateWorkspace(userId, date, id)
}

export async function renameWorkspaceAction(workspaceId: string, title: string) {
  const userId = await requireSignedInUserId()
  const next = title.trim()
  if (!next) return

  await getDb()
    .update(workspaces)
    .set({ title: next })
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
}

export async function deleteWorkspaceAction(workspaceId: string) {
  const userId = await requireSignedInUserId()
  await getDb()
    .delete(workspaces)
    .where(and(eq(workspaces.id, workspaceId), eq(workspaces.userId, userId)))
}

export async function addTaskAction(workspaceId: string, id: string) {
  const userId = await requireSignedInUserId()
  await ownedWorkspace(userId, workspaceId)
  await getDb().insert(tasks).values({
    id,
    workspaceId,
    title: "",
    completed: false,
  })
}

export async function updateTaskTitleAction(taskId: string, title: string) {
  const userId = await requireSignedInUserId()
  await ownedTask(userId, taskId)
  await getDb().update(tasks).set({ title }).where(eq(tasks.id, taskId))
}

export async function toggleTaskAction(
  taskId: string,
  completed: boolean,
  syncSubtasks: boolean
) {
  const userId = await requireSignedInUserId()
  await ownedTask(userId, taskId)
  const db = getDb()
  await db.update(tasks).set({ completed }).where(eq(tasks.id, taskId))
  if (syncSubtasks) {
    await db.update(subtasks).set({ completed }).where(eq(subtasks.taskId, taskId))
  }
}

export async function deleteTaskAction(taskId: string) {
  const userId = await requireSignedInUserId()
  await ownedTask(userId, taskId)
  await getDb().delete(tasks).where(eq(tasks.id, taskId))
}

export async function addSubtaskAction(
  taskId: string,
  id: string,
  sortOrder: number
) {
  const userId = await requireSignedInUserId()
  await ownedTask(userId, taskId)
  const db = getDb()
  await db.insert(subtasks).values({
    id,
    taskId,
    title: "",
    completed: false,
    sortOrder,
  })
  await db.update(tasks).set({ completed: false }).where(eq(tasks.id, taskId))
}

export async function updateSubtaskTitleAction(
  taskId: string,
  subtaskId: string,
  title: string
) {
  const userId = await requireSignedInUserId()
  await ownedTask(userId, taskId)
  await getDb().update(subtasks).set({ title }).where(eq(subtasks.id, subtaskId))
}

export async function toggleSubtaskAction(
  taskId: string,
  subtaskId: string,
  subtaskCompleted: boolean,
  taskCompleted: boolean
) {
  const userId = await requireSignedInUserId()
  await ownedTask(userId, taskId)
  const db = getDb()
  await db
    .update(subtasks)
    .set({ completed: subtaskCompleted })
    .where(eq(subtasks.id, subtaskId))
  await db.update(tasks).set({ completed: taskCompleted }).where(eq(tasks.id, taskId))
}

export async function deleteSubtaskAction(
  taskId: string,
  subtaskId: string,
  taskCompleted: boolean
) {
  const userId = await requireSignedInUserId()
  await ownedTask(userId, taskId)
  const db = getDb()
  await db.delete(subtasks).where(eq(subtasks.id, subtaskId))
  await db.update(tasks).set({ completed: taskCompleted }).where(eq(tasks.id, taskId))
}

export async function reorderSubtasksAction(
  taskId: string,
  orderedIds: string[]
) {
  const userId = await requireSignedInUserId()
  await ownedTask(userId, taskId)
  if (orderedIds.length === 0) return

  await getDb().execute(sql`
    UPDATE subtasks AS s
    SET sort_order = v.sort_order::int
    FROM (
      VALUES ${sql.join(
        orderedIds.map((id, index) => sql`(${id}::uuid, ${index})`),
        sql`, `
      )}
    ) AS v(id, sort_order)
    WHERE s.id = v.id AND s.task_id = ${taskId}::uuid
  `)
}

export async function syncUnfinishedTasksAction(
  date: string,
  workspaceId: string,
  copies: {
    id: string
    sourceTaskId: string
    subtaskIds: string[]
  }[]
) {
  const userId = await requireSignedInUserId()
  if (copies.length === 0) return

  const workspace = await getOrCreateWorkspace(userId, date, workspaceId)
  const from = addDaysToKey(date, -SYNC_LOOKBACK_DAYS)
  const sourceIds = [...new Set(copies.map((copy) => copy.sourceTaskId))]
  const db = getDb()

  const [existingRows, sourceRows] = await Promise.all([
    db
      .select({
        id: tasks.id,
        sourceTaskId: tasks.sourceTaskId,
      })
      .from(tasks)
      .where(eq(tasks.workspaceId, workspace.id)),
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        completed: tasks.completed,
        sourceTaskId: tasks.sourceTaskId,
        date: workspaces.date,
      })
      .from(tasks)
      .innerJoin(workspaces, eq(workspaces.id, tasks.workspaceId))
      .where(and(eq(workspaces.userId, userId), inArray(tasks.id, sourceIds))),
  ])

  const already = new Set<string>()
  for (const row of existingRows) {
    already.add(row.id)
    if (row.sourceTaskId) already.add(row.sourceTaskId)
  }

  const sourceById = new Map(sourceRows.map((row) => [row.id, row]))
  const sourceSubtaskRows =
    sourceIds.length === 0
      ? []
      : await db
          .select()
          .from(subtasks)
          .where(inArray(subtasks.taskId, sourceIds))
          .orderBy(asc(subtasks.sortOrder))

  const subtasksBySource = new Map<
    string,
    { title: string; completed: boolean }[]
  >()
  for (const row of sourceSubtaskRows) {
    const list = subtasksBySource.get(row.taskId)
    const mapped = { title: row.title, completed: row.completed }
    if (list) list.push(mapped)
    else subtasksBySource.set(row.taskId, [mapped])
  }

  const taskValues: {
    id: string
    workspaceId: string
    title: string
    completed: boolean
    sourceTaskId: string
  }[] = []
  const subtaskValues: {
    id: string
    taskId: string
    title: string
    completed: boolean
    sortOrder: number
  }[] = []

  for (const copy of copies) {
    const source = sourceById.get(copy.sourceTaskId)
    if (!source) continue
    if (source.date < from || source.date >= date) continue

    const sourceSubtasks = subtasksBySource.get(source.id) ?? []
    const incomplete = !getTaskProgress({
      id: source.id,
      title: source.title,
      completed: source.completed,
      createdAt: 0,
      subtasks: sourceSubtasks.map((item, index) => ({
        id: String(index),
        title: item.title,
        completed: item.completed,
      })),
    }).isComplete
    if (!source.title.trim() || !incomplete) continue

    const root = taskRootId({
      id: source.id,
      sourceTaskId: source.sourceTaskId ?? undefined,
    })
    if (already.has(source.id) || already.has(root)) continue

    already.add(source.id)
    already.add(root)

    const nextSubtasks = sourceSubtasks.map((item, index) => ({
      id: copy.subtaskIds[index] ?? crypto.randomUUID(),
      taskId: copy.id,
      title: item.title,
      completed: item.completed,
      sortOrder: index,
    }))
    const completed =
      nextSubtasks.length > 0 && nextSubtasks.every((item) => item.completed)

    taskValues.push({
      id: copy.id,
      workspaceId: workspace.id,
      title: source.title,
      completed,
      sourceTaskId: root,
    })
    subtaskValues.push(...nextSubtasks)
  }

  if (taskValues.length === 0) return

  await db.insert(tasks).values(taskValues).onConflictDoNothing()
  if (subtaskValues.length > 0) {
    await db.insert(subtasks).values(subtaskValues).onConflictDoNothing()
  }
}

export async function addIdeaAction(
  text: string,
  id: string,
  label: string | null
) {
  const userId = await requireSignedInUserId()
  const trimmed = text.trim()
  if (!trimmed) return

  await getDb().insert(ideas).values({
    id,
    userId,
    text: trimmed,
    label,
  })
}

export async function updateIdeaAction(ideaId: string, text: string) {
  const userId = await requireSignedInUserId()
  await ownedIdea(userId, ideaId)
  const trimmed = text.trim()
  const db = getDb()
  if (!trimmed) {
    await db.delete(ideas).where(eq(ideas.id, ideaId))
    return
  }
  await db.update(ideas).set({ text: trimmed }).where(eq(ideas.id, ideaId))
}

export async function updateIdeaLabelAction(
  ideaId: string,
  label: string | null
) {
  const userId = await requireSignedInUserId()
  await ownedIdea(userId, ideaId)
  await getDb().update(ideas).set({ label }).where(eq(ideas.id, ideaId))
}

export async function deleteIdeaAction(ideaId: string) {
  const userId = await requireSignedInUserId()
  await ownedIdea(userId, ideaId)
  await getDb().delete(ideas).where(eq(ideas.id, ideaId))
}
