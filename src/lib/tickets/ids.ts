export const PROJECT_KEY_PATTERN = /^[A-Z]{2,6}$/

/** Stable import key, for example `M0`, `M1a` or `M3b-2`. */
export const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

export type TicketAddress =
  | { projectKey: string; by: "number"; number: number }
  | { projectKey: string; by: "ref"; ref: string }

/**
 * Parses a ticket address: `CB-12` (by number) or `CB:M0-2` (by ref).
 * The project key is matched case-insensitively and returned in upper case.
 * Returns null for anything else.
 */
export function parseTicketAddress(input: string): TicketAddress | null {
  const value = input.trim()

  const byNumber = /^([A-Za-z]{2,6})-(\d{1,9})$/.exec(value)
  if (byNumber) {
    const number = Number(byNumber[2])
    if (!Number.isSafeInteger(number) || number < 1) return null
    return { projectKey: byNumber[1].toUpperCase(), by: "number", number }
  }

  const byRef = /^([A-Za-z]{2,6}):(.+)$/.exec(value)
  if (byRef && REF_PATTERN.test(byRef[2])) {
    return { projectKey: byRef[1].toUpperCase(), by: "ref", ref: byRef[2] }
  }

  return null
}

export function formatTicketId(projectKey: string, number: number) {
  return `${projectKey}-${number}`
}
