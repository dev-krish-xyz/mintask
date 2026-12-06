import { z } from "zod"

import { PROJECT_KEY_PATTERN, REF_PATTERN } from "@/lib/tickets/ids"
import {
  TICKET_KINDS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  normalizePriority,
  normalizeStatus,
} from "@/lib/tickets/status"

/*
 * Zod schemas for every API input. Request bodies use snake_case.
 * In PATCH bodies, `null` clears an optional field and an absent field is left
 * alone. Empty strings on optional text fields are treated as null.
 */

export const LIMITS = {
  projectName: 80,
  title: 200,
  body: 20_000,
  milestone: 32,
  briefPath: 300,
  prUrl: 500,
  note: 10_000,
  query: 200,
  keyName: 40,
  importTickets: 1_000,
} as const

const emptyToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value

const optionalText = (max: number) =>
  z.preprocess(
    emptyToNull,
    z.string().trim().max(max).nullable().optional()
  )

export const projectKeySchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(
    z
      .string()
      .regex(PROJECT_KEY_PATTERN, "Project key must be 2 to 6 letters")
  )

export const refSchema = z
  .string()
  .trim()
  .regex(REF_PATTERN, "Ref must be letters, digits, dot, dash or underscore")

export const statusSchema = z
  .string()
  .transform((value, ctx) => {
    const status = normalizeStatus(value)
    if (!status) {
      ctx.addIssue({
        code: "custom",
        message: `Status must be one of ${TICKET_STATUSES.join(", ")}`,
      })
      return z.NEVER
    }
    return status
  })

export const kindSchema = z.enum(TICKET_KINDS)

export const prioritySchema = z
  .string()
  .transform((value, ctx) => {
    const priority = normalizePriority(value)
    if (!priority) {
      ctx.addIssue({
        code: "custom",
        message: `Priority must be one of ${TICKET_PRIORITIES.join(", ")}`,
      })
      return z.NEVER
    }
    return priority
  })

const optionalPriority = z.preprocess(
  emptyToNull,
  prioritySchema.nullable().optional()
)

/** True for a real calendar date written `YYYY-MM-DD` (so not `2026-02-30`). */
export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

const optionalDueDate = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .refine(isCalendarDate, "Due date must be a real date written YYYY-MM-DD")
    .nullable()
    .optional()
)

const titleSchema = z.string().trim().min(1, "Title is required").max(LIMITS.title)

const prUrlSchema = z.preprocess(
  emptyToNull,
  z
    .url({ protocol: /^https?$/, message: "PR link must be an http(s) URL" })
    .max(LIMITS.prUrl)
    .nullable()
    .optional()
)

/** A ticket address (`CB-12`, `CB:M0`) or, inside one project, a bare ref. */
const parentSchema = z.preprocess(
  emptyToNull,
  z.string().trim().min(1).max(80).nullable().optional()
)

export const MAX_BLOCKERS = 50

/**
 * The whole blocker list, as addresses or bare refs like `parent`. Duplicates
 * are collapsed later, once each entry is resolved to a ticket.
 */
const blockedBySchema = z
  .array(z.string().trim().min(1).max(80))
  .max(MAX_BLOCKERS, `A ticket can have at most ${MAX_BLOCKERS} blockers`)
  .optional()

const projectNameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(LIMITS.projectName)

export const projectCreateSchema = z.object({
  key: projectKeySchema,
  name: projectNameSchema,
})

/**
 * Renaming changes the name only. The key is permanent (ticket ids like CB-12
 * are built from it), so a body that tries to send `key` is refused rather
 * than silently ignored.
 */
export const projectRenameSchema = z.strictObject({
  name: projectNameSchema,
})

export const ticketCreateSchema = z.object({
  project: projectKeySchema,
  title: titleSchema,
  kind: kindSchema.default("task"),
  status: statusSchema.default("backlog"),
  priority: optionalPriority,
  due_date: optionalDueDate,
  ref: z.preprocess(emptyToNull, refSchema.nullable().optional()),
  milestone: optionalText(LIMITS.milestone),
  parent: parentSchema,
  blocked_by: blockedBySchema,
  brief_path: optionalText(LIMITS.briefPath),
  pr_url: prUrlSchema,
  body: optionalText(LIMITS.body),
})

export const ticketPatchSchema = z
  .object({
    title: titleSchema.optional(),
    kind: kindSchema.optional(),
    status: statusSchema.optional(),
    priority: optionalPriority,
    due_date: optionalDueDate,
    ref: z.preprocess(emptyToNull, refSchema.nullable().optional()),
    milestone: optionalText(LIMITS.milestone),
    parent: parentSchema,
    blocked_by: blockedBySchema,
    brief_path: optionalText(LIMITS.briefPath),
    pr_url: prUrlSchema,
    body: optionalText(LIMITS.body),
    sort_order: z.number().int().min(0).max(1_000_000_000).optional(),
  })
  .refine((value) => Object.values(value).some((v) => v !== undefined), {
    message: "Nothing to change",
  })

export const noteCreateSchema = z.object({
  text: z.string().trim().min(1, "Note text is required").max(LIMITS.note),
})

const csv = <T extends z.ZodType<unknown, string>>(item: T) =>
  z
    .string()
    .transform((value) =>
      value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    )
    .pipe(z.array(item).min(1))

/** Query string for GET /tickets. Every filter is optional. */
export const ticketListQuerySchema = z.object({
  project: projectKeySchema.optional(),
  status: csv(statusSchema).optional(),
  kind: csv(kindSchema).optional(),
  priority: csv(prioritySchema).optional(),
  milestone: z.string().trim().min(1).max(LIMITS.milestone).optional(),
  q: z.string().trim().min(1).max(LIMITS.query).optional(),
  /** `ready=true`: todo, not a milestone, not blocked. `false` is no filter. */
  ready: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
})

export const importTicketSchema = z.object({
  ref: refSchema,
  title: titleSchema,
  /** Defaults to `task` on create; left alone on an existing ticket. */
  kind: kindSchema.optional(),
  /** Applied only when the ticket is created; never changes an existing one. */
  status: statusSchema.optional(),
  priority: optionalPriority,
  due_date: optionalDueDate,
  milestone: optionalText(LIMITS.milestone),
  /** Ref of the parent ticket, in the payload or already in the project. */
  parent: z.preprocess(emptyToNull, refSchema.nullable().optional()),
  /**
   * Refs of the tickets this one waits on, in the payload or already in the
   * project. Replaces the whole list; `[]` clears it; left out keeps it.
   */
  blocked_by: z
    .array(refSchema)
    .max(MAX_BLOCKERS, `A ticket can have at most ${MAX_BLOCKERS} blockers`)
    .optional(),
  brief_path: optionalText(LIMITS.briefPath),
  pr_url: prUrlSchema,
  body: optionalText(LIMITS.body),
  sort_order: z.number().int().min(0).max(1_000_000_000).optional(),
})

export const importSchema = z
  .object({
    project: projectKeySchema,
    tickets: z.array(importTicketSchema).min(1).max(LIMITS.importTickets),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>()
    value.tickets.forEach((ticket, index) => {
      if (seen.has(ticket.ref)) {
        ctx.addIssue({
          code: "custom",
          path: ["tickets", index, "ref"],
          message: `Duplicate ref ${ticket.ref}`,
        })
      }
      seen.add(ticket.ref)
      if (ticket.parent === ticket.ref) {
        ctx.addIssue({
          code: "custom",
          path: ["tickets", index, "parent"],
          message: "A ticket cannot be its own parent",
        })
      }
      if (ticket.blocked_by?.includes(ticket.ref)) {
        ctx.addIssue({
          code: "custom",
          path: ["tickets", index, "blocked_by"],
          message: "A ticket cannot block itself",
        })
      }
    })
  })

/**
 * The AI model behind an API write, sent as the `X-Mintask-Model` header, for
 * example `claude-opus-5-5`. The database checks the same pattern.
 */
export const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,63}$/

export const modelSchema = z
  .string()
  .regex(
    MODEL_PATTERN,
    "use 1 to 64 characters: letters, digits and . _ : / @ + -, starting with a letter or digit"
  )

export const apiKeyCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(LIMITS.keyName)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Use letters, digits, dot, dash or underscore"),
})

export type ProjectCreateInput = z.infer<typeof projectCreateSchema>
export type ProjectRenameInput = z.infer<typeof projectRenameSchema>
export type TicketCreateInput = z.infer<typeof ticketCreateSchema>
export type TicketPatchInput = z.infer<typeof ticketPatchSchema>
export type NoteCreateInput = z.infer<typeof noteCreateSchema>
export type TicketListQuery = z.infer<typeof ticketListQuerySchema>
export type ImportTicketInput = z.infer<typeof importTicketSchema>
export type ImportInput = z.infer<typeof importSchema>
export type ApiKeyCreateInput = z.infer<typeof apiKeyCreateSchema>
