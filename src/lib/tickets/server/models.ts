import { sql, type SQL } from "drizzle-orm"

import { tickets } from "@/db/schema"

/**
 * SET value for `tickets.models` that appends `model` unless it is already
 * there, so the list keeps first-seen order without duplicates. It reads the
 * row being updated, so it is atomic with the rest of the UPDATE.
 */
export function appendModel(model: string): SQL {
  return sql`case when ${model}::text = any(${tickets.models}) then ${tickets.models} else array_append(${tickets.models}, ${model}::text) end`
}
