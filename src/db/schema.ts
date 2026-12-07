import { relations, sql } from "drizzle-orm"
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    date: text("date").notNull(),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("workspaces_user_date").on(table.userId, table.date),
    index("workspaces_user_id_idx").on(table.userId),
  ]
)

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    completed: boolean("completed").notNull().default(false),
    sourceTaskId: uuid("source_task_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("tasks_workspace_id_idx").on(table.workspaceId)]
)

export const subtasks = pgTable(
  "subtasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    completed: boolean("completed").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("subtasks_task_id_idx").on(table.taskId)]
)

export const ideas = pgTable(
  "ideas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    text: text("text").notNull(),
    label: text("label"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("ideas_user_id_idx").on(table.userId)]
)

export const workspacesRelations = relations(workspaces, ({ many }) => ({
  tasks: many(tasks),
}))

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [tasks.workspaceId],
    references: [workspaces.id],
  }),
  subtasks: many(subtasks),
}))

export const subtasksRelations = relations(subtasks, ({ one }) => ({
  task: one(tasks, {
    fields: [subtasks.taskId],
    references: [tasks.id],
  }),
}))


// ---------------------------------------------------------------------------
// Tickets (projects, tickets, notes) and personal API keys for agents.
// Additive only: nothing above this line depends on these tables.
// ---------------------------------------------------------------------------

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    // Last ticket number handed out in this project. Bumped in the same
    // statement that inserts a ticket, so numbers never collide.
    ticketSeq: integer("ticket_seq").notNull().default(0),
    // Bumped by 1, atomically with the write, by every change to what the
    // project's board shows. Live board streams watch it (AGI-18).
    version: bigint("version", { mode: "number" }).notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("projects_user_key").on(table.userId, table.key),
    index("projects_user_id_idx").on(table.userId),
    check("projects_key_format", sql`${table.key} ~ '^[A-Z]{2,6}$'`),
  ]
)

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    ref: text("ref"),
    kind: text("kind", { enum: ["milestone", "brief", "task", "bug"] })
      .notNull()
      .default("task"),
    title: text("title").notNull(),
    body: text("body"),
    status: text("status", {
      enum: ["backlog", "todo", "in_progress", "in_review", "done"],
    })
      .notNull()
      .default("backlog"),
    // Null means no priority.
    priority: text("priority", { enum: ["low", "medium", "high"] }),
    // A calendar date with no time or zone, as `YYYY-MM-DD`.
    dueDate: date("due_date", { mode: "string" }),
    milestone: text("milestone"),
    parentId: uuid("parent_id").references(
      (): AnyPgColumn => tickets.id,
      { onDelete: "set null" }
    ),
    briefPath: text("brief_path"),
    prUrl: text("pr_url"),
    // AI model of the latest API change that named one (`X-Mintask-Model`),
    // for example `claude-opus-5-5`. Changes without a model leave it alone.
    model: text("model"),
    // Every AI model that ever changed the ticket or wrote a note on it, in
    // first-seen order, without duplicates. Writes without a model leave it.
    models: text("models").array().notNull().default(sql`'{}'::text[]`),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (table) => [
    unique("tickets_project_number").on(table.projectId, table.number),
    unique("tickets_project_ref").on(table.projectId, table.ref),
    // A milestone's name (its ref, else its label) is unique in its project.
    // Unnamed milestones (both null) never clash. Keep the name in sync with
    // MILESTONE_NAME_CONSTRAINT in src/lib/tickets/server/errors.ts.
    uniqueIndex("tickets_project_milestone_name")
      .on(table.projectId, sql`coalesce(${table.ref}, ${table.milestone})`)
      .where(sql`${table.kind} = 'milestone'`),
    index("tickets_user_project_status_idx").on(
      table.userId,
      table.projectId,
      table.status
    ),
    index("tickets_project_milestone_idx").on(
      table.projectId,
      table.milestone
    ),
    index("tickets_parent_id_idx").on(table.parentId),
    check(
      "tickets_kind_valid",
      sql`${table.kind} in ('milestone', 'brief', 'task', 'bug')`
    ),
    check(
      "tickets_status_valid",
      sql`${table.status} in ('backlog', 'todo', 'in_progress', 'in_review', 'done')`
    ),
    check(
      "tickets_priority_valid",
      sql`${table.priority} is null or ${table.priority} in ('low', 'medium', 'high')`
    ),
    check("tickets_number_positive", sql`${table.number} > 0`),
    check(
      "tickets_parent_not_self",
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`
    ),
    check(
      "tickets_model_format",
      sql`${table.model} is null or ${table.model} ~ '^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,63}$'`
    ),
  ]
)

// One row per "ticket waits on blocker" link, both in the same project (the
// app checks that, and refuses loops). No user id: a link belongs to whoever
// owns its tickets, and deleting either ticket removes it.
export const ticketBlockers = pgTable(
  "ticket_blockers",
  {
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({
      name: "ticket_blockers_pkey",
      columns: [table.ticketId, table.blockerId],
    }),
    index("ticket_blockers_blocker_id_idx").on(table.blockerId),
    check(
      "ticket_blockers_not_self",
      sql`${table.ticketId} <> ${table.blockerId}`
    ),
  ]
)

export const ticketNotes = pgTable(
  "ticket_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    author: text("author").notNull(),
    text: text("text").notNull(),
    // AI model that wrote the note (`X-Mintask-Model`), or null.
    model: text("model"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ticket_notes_ticket_id_idx").on(table.ticketId),
    check(
      "ticket_notes_model_format",
      sql`${table.model} is null or ${table.model} ~ '^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,63}$'`
    ),
  ]
)

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    // SHA-256 hex of the full key. The key itself is never stored.
    hash: text("hash").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("api_keys_hash").on(table.hash),
    index("api_keys_user_id_idx").on(table.userId),
  ]
)

// Browser logins for `mt login` (RFC 8628 shape, ADR 0002). Secrets, codes
// and the caller's IP are stored only as SHA-256 hex hashes.
export const cliLogins = pgTable(
  "cli_logins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    deviceSecretHash: text("device_secret_hash").notNull(),
    loginCodeHash: text("login_code_hash").notNull(),
    machineName: text("machine_name").notNull(),
    // Hash of the key `mt` held for this server; revoked on issue when it is
    // an active key of the approving user.
    replacesKeyHash: text("replaces_key_hash"),
    ipHash: text("ip_hash").notNull(),
    // Coarse requester location from Vercel's geo headers, shown on /device
    // as a phishing hint; null off Vercel. Never the raw IP.
    locationCity: text("location_city"),
    locationCountry: text("location_country"),
    status: text("status", {
      enum: ["pending", "approved", "denied", "issued"],
    })
      .notNull()
      .default("pending"),
    // Set by Approve or Deny.
    userId: text("user_id"),
    // The key created on issue; also marks which poll won the issue.
    apiKeyId: uuid("api_key_id"),
    // Seconds `mt` must wait between polls; grows by 5 on each slow_down.
    pollInterval: integer("poll_interval").notNull().default(5),
    // How many times a lost key reply was re-issued for this login.
    reissueCount: integer("reissue_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
  },
  (table) => [
    unique("cli_logins_device_secret_hash").on(table.deviceSecretHash),
    unique("cli_logins_login_code_hash").on(table.loginCodeHash),
    index("cli_logins_ip_hash_created_at_idx").on(
      table.ipHash,
      table.createdAt
    ),
    index("cli_logins_expires_at_idx").on(table.expiresAt),
    check(
      "cli_logins_status",
      sql`${table.status} in ('pending', 'approved', 'denied', 'issued')`
    ),
  ]
)

// Unused since limit_counters replaced it (0005). Kept so a deploy can run
// 0005 while the previous release still reads it; a later migration drops it.
// No code may read or write it.
export const cliLoginCodeMisses = pgTable(
  "cli_login_code_misses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("cli_login_code_misses_user_created_at_idx").on(
      table.userId,
      table.createdAt
    ),
  ]
)

// Fixed-window limit counters (src/lib/tickets/server/rate-limit.ts): one
// row per limit key and window, counted and checked in one statement so
// parallel requests cannot slip past a limit.
export const limitCounters = pgTable(
  "limit_counters",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.key, table.windowStart] }),
    index("limit_counters_window_start_idx").on(table.windowStart),
  ]
)

// Login tables used by Better Auth (src/lib/auth). All prefixed with auth_ so
// they never clash with app tables. The TypeScript keys follow Better Auth's
// field names; the database columns use snake_case like the rest of the schema.
// User ids are text: existing people keep their old Clerk id (user_...), so
// every user_id column in the app tables keeps pointing at the right person.

export const authUsers = pgTable("auth_users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique("auth_users_email"),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique("auth_sessions_token"),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("auth_sessions_user_id_idx").on(table.userId)]
)

export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: text("id").primaryKey(),
    // Provider's id for the person. For "credential" (email and password)
    // Better Auth stores the user id here.
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    // Password hash, only on the "credential" account.
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("auth_accounts_provider_account").on(
      table.providerId,
      table.accountId
    ),
    index("auth_accounts_user_id_idx").on(table.userId),
  ]
)

// Email verification and password reset tokens.
export const authVerifications = pgTable(
  "auth_verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("auth_verifications_identifier_idx").on(table.identifier)]
)

// Rate limit counters. Kept in the database because in-memory counters do not
// survive across serverless instances.
export const authRateLimits = pgTable("auth_rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique("auth_rate_limits_key"),
  count: integer("count").notNull(),
  // Milliseconds since epoch, as Better Auth writes it.
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
})

export const authUsersRelations = relations(authUsers, ({ many }) => ({
  sessions: many(authSessions),
  accounts: many(authAccounts),
}))

export const authSessionsRelations = relations(authSessions, ({ one }) => ({
  user: one(authUsers, {
    fields: [authSessions.userId],
    references: [authUsers.id],
  }),
}))

export const authAccountsRelations = relations(authAccounts, ({ one }) => ({
  user: one(authUsers, {
    fields: [authAccounts.userId],
    references: [authUsers.id],
  }),
}))
