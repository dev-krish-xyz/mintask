// Types for clerk-import.mjs, so TypeScript tests can import it.

export type PasswordStatus = "bcrypt" | "unsupported" | "none"

export type PlannedAccount = {
  providerId: "credential"
  accountId: string
  userId: string
  password: string
}

export type PlannedUser = {
  user: { id: string; email: string; name: string; emailVerified: boolean }
  account: PlannedAccount | null
  password: PasswordStatus
}

export type ImportStatus = "create" | "already-imported" | "no-data" | "conflict"

export type ImportContext = {
  /** auth_users already in the database: id to email. */
  existingById: Map<string, string>
  /** auth_users already in the database: lowercased email to id. */
  existingByEmail: Map<string, string>
  /** Clerk ids that own at least one row in a data table. */
  idsWithData: Set<string>
  allowNoData: boolean
}

export type ImportCounts = {
  totalRows: number
  invalid: number
  toCreate: number
  alreadyImported: number
  withPassword: number
  needsForgotPassword: number
  noPassword: number
  unverifiedEmail: number
  noDataSkipped: number
  conflicts: number
}

export type ImportPlan = {
  items: { plan: PlannedUser; status: ImportStatus }[]
  counts: ImportCounts
  /** First 8 characters of each conflicting Clerk id. */
  conflictIds: string[]
}

export const REQUIRED_COLUMNS: string[]
export const BCRYPT_DIGEST: RegExp
export function parseCsv(text: string): string[][]
export function readClerkCsv(text: string): Record<string, string>[]
export function normalizeEmail(value: string | undefined): string
export function splitMultiValue(value: string | undefined): string[]
export function planUser(row: Record<string, string>): PlannedUser | null
export function idPrefix(id: string): string
export function buildImportPlan(
  rows: Record<string, string>[],
  context: ImportContext
): ImportPlan
