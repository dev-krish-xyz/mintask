// Pure logic for scripts/set-password.mjs: argument parsing, validation and
// the write plan. No database or terminal access, so unit tests can load it
// (src/lib/set-password.test.ts).

export const USAGE =
  'usage: node scripts/set-password.mjs --email you@example.com [--name "Your Name"] [--user-id <existing id>] [--confirm-host=<db host>]'

// Better Auth's default password length limits.
export const MIN_PASSWORD_LENGTH = 8
export const MAX_PASSWORD_LENGTH = 128

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const FLAGS = {
  "--email": "email",
  "--name": "name",
  "--user-id": "userId",
  "--confirm-host": "confirmHost",
}

/**
 * Parses the command line (without node and the script path). Accepts
 * `--flag value` and `--flag=value`. Throws an Error with a readable message
 * on anything unexpected.
 */
export function parseArgs(argv) {
  const args = { email: null, name: null, userId: null, confirmHost: null }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const eq = arg.indexOf("=")
    const flag = eq === -1 ? arg : arg.slice(0, eq)
    const key = FLAGS[flag]
    if (!key) throw new Error(`unknown argument ${flag}`)
    let value
    if (eq !== -1) {
      value = arg.slice(eq + 1)
    } else {
      value = argv[i + 1]
      if (value === undefined || value.startsWith("--")) throw new Error(`${flag} needs a value`)
      i++
    }
    if (args[key] !== null) throw new Error(`${flag} was given twice`)
    args[key] = value
  }

  if (args.email === null) throw new Error("--email is required")
  const email = normalizeEmail(args.email)
  if (!EMAIL_PATTERN.test(email)) throw new Error("--email is not a valid email address")

  let name = null
  if (args.name !== null) {
    name = args.name.trim()
    if (!name) throw new Error("--name cannot be empty")
  }

  let userId = null
  if (args.userId !== null) {
    userId = args.userId.trim()
    if (!userId || /\s/.test(userId) || userId.length > 255) {
      throw new Error("--user-id must be a non-empty id without spaces")
    }
  }

  return { email, name, userId, confirmHost: args.confirmHost }
}

export function normalizeEmail(value) {
  return value.trim().toLowerCase()
}

/** The local part of the email, used as the name when --name is not given. */
export function defaultName(email) {
  return email.split("@")[0] || email
}

/**
 * A problem with the typed password and its confirmation, or null. Never
 * trims: spaces are part of the password, as in the sign-up form.
 */
export function passwordProblem(password, confirmation) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Use ${MAX_PASSWORD_LENGTH} characters or fewer.`
  }
  if (password !== confirmation) return "The two passwords don't match."
  return null
}

/** A fresh state for the hidden password prompt. */
export function initialPromptState() {
  return { value: "", escape: null }
}

/**
 * Applies a chunk of raw terminal input to the hidden prompt state and
 * returns the new state plus `result`: null to keep reading, "enter" when the
 * password is complete, or "cancel" (Ctrl-C, or Ctrl-D on an empty line).
 *
 * Backspace deletes the last character and other control characters are
 * ignored. Escape sequences (arrow keys "\x1b[A", delete "\x1b[3~", Alt+key,
 * and so on) are dropped whole, even when split across chunks, so they never
 * become password characters. `escape` tracks a sequence in progress:
 * "esc" right after ESC, "csi" inside "ESC [", "ss3" after "ESC O".
 */
export function applyPromptKeys(state, chunk) {
  let { value, escape } = state
  for (const char of chunk) {
    if (escape !== null && char >= " " && char !== "\u007f") {
      if (escape === "esc") {
        escape = char === "[" ? "csi" : char === "O" ? "ss3" : null
      } else if (escape === "csi") {
        // Parameter and intermediate bytes (0x20-0x3f) continue the sequence;
        // the final byte (0x40-0x7e) ends it.
        if (char > "?") escape = null
      } else {
        escape = null
      }
      continue
    }
    // A control character (or a second ESC) ends an unfinished sequence and
    // is handled normally.
    escape = null
    if (char === "\u001b") {
      escape = "esc"
      continue
    }
    if (char === "\r" || char === "\n") return { value, escape: null, result: "enter" }
    if (char === "\u0003" || (char === "\u0004" && !value)) {
      return { value, escape: null, result: "cancel" }
    }
    if (char === "\u007f" || char === "\b") {
      value = [...value].slice(0, -1).join("")
      continue
    }
    if (char < " ") continue
    value += char
  }
  return { value, escape, result: null }
}

/**
 * Decides what to write.
 *
 * `existing.byEmail` is the user with this email (case-insensitive) and
 * `existing.byId` the user with --user-id, each `{ id, email }` or null.
 * `newId` is used when a user is created without --user-id.
 *
 * Returns one of:
 *   { action: "update", userId }            set the password of that user
 *   { action: "create", user }              create the user and its password
 *   { action: "refuse", reason }            write nothing
 */
export function planSetPassword(args, existing, newId) {
  const { email, name, userId } = args
  const { byEmail, byId } = existing

  if (userId !== null) {
    if (byId && normalizeEmail(byId.email) !== email) {
      return { action: "refuse", reason: "A different user already has that --user-id." }
    }
    if (byEmail && byEmail.id !== userId) {
      return {
        action: "refuse",
        reason: "That email already belongs to a user with a different id.",
      }
    }
    if (byId) return { action: "update", userId }
  } else if (byEmail) {
    return { action: "update", userId: byEmail.id }
  }

  return {
    action: "create",
    user: {
      id: userId ?? newId,
      email,
      name: name ?? defaultName(email),
      emailVerified: true,
    },
  }
}
