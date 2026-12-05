/** The AI providers whose logo we can show next to a model name. */
export type ModelProvider = "anthropic" | "openai" | "google"

/** Short display names, for tooltips and screen readers. */
export const MODEL_PROVIDER_LABEL: Record<ModelProvider, string> = {
  anthropic: "Claude",
  openai: "OpenAI",
  google: "Gemini",
}

const OPENAI_SEGMENT = /^(gpt|chatgpt|codex|openai)|^o\d/

/**
 * Guesses the provider from a free-form model id, including gateway and
 * Bedrock forms like `openai/o4-mini` or `us.anthropic.claude-sonnet-4`.
 * Null when the model is not one we have a logo for.
 */
export function modelProvider(model: string): ModelProvider | null {
  const id = model.toLowerCase()
  if (id.includes("claude") || id.includes("anthropic")) return "anthropic"
  if (id.includes("gemini")) return "google"
  if (id.split(/[/.:]/).some((segment) => OPENAI_SEGMENT.test(segment))) {
    return "openai"
  }
  return null
}

/** Dated, versioned or "latest" tails that name a snapshot, not a model. */
const SNAPSHOT_TAIL =
  /(?:-\d{4}-\d{2}-\d{2}|-\d{3,8}|-v\d+|-latest|-(?:preview|exp)-\d{2}-\d{2})$/i

/** A model version like `4`, `5.5` or `2.0`; never a date or snapshot number. */
const VERSION = /^\d{1,2}(?:\.\d{1,2})?$/

/** A bare snapshot number left mid-id, like `1106` in `gpt-4-1106-preview`. */
const SNAPSHOT_WORD = /^\d{3,}$/

/** Strips every snapshot tail, so `-20250514-v1` goes too. */
function stripSnapshot(id: string) {
  let previous
  do {
    previous = id
    id = id.replace(SNAPSHOT_TAIL, "")
  } while (id !== previous)
  return id
}

function capitalize(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

/** `claude-opus-5-5` → "Opus 5.5", `claude-3-5-sonnet-20240620` → "Sonnet 3.5". */
function claudeShortName(model: string) {
  const id = model.toLowerCase()
  const start = id.lastIndexOf("claude")
  if (start < 0) return null
  const parts = stripSnapshot(id.slice(start).replace(/[@:].*$/, ""))
    .split("-")
    .slice(1)
  // A family is a short word like "opus"; anything longer is not a name.
  const family = parts.find((part) => /^[a-z]{1,12}$/.test(part))
  const version = parts.filter((part) => VERSION.test(part)).join(".")
  if (!family && !version) return null
  if (!family && parts.some((part) => /^[a-z]{13,}$/.test(part))) return null
  return [family ? capitalize(family) : "Claude", version]
    .filter(Boolean)
    .join(" ")
}

const LOWERCASE_WORDS = new Set(["mini", "nano"])

/** `gpt-5.1-codex` → "GPT-5.1 Codex", `gpt-5-mini` → "GPT-5 mini", `o3-mini` stays. */
function openaiShortName(model: string) {
  // Skip a bare `openai/` gateway prefix in favour of the model after it.
  const segments = model
    .toLowerCase()
    .split(/[/:]/)
    .filter((part) => OPENAI_SEGMENT.test(part))
  const segment = segments.find((part) => part !== "openai") ?? segments[0]
  if (!segment) return null
  const id = stripSnapshot(segment)
  if (/^o\d/.test(id)) return id
  // Keep sizes like `gpt-oss:20b`, which the colon split would drop.
  if (id.startsWith("gpt-oss")) {
    const lower = model.toLowerCase()
    return lower.slice(lower.indexOf("gpt-oss"))
  }
  const [head, ...rest] = id.split("-")
  const brand: Record<string, string> = {
    gpt: "GPT",
    chatgpt: "ChatGPT",
    codex: "Codex",
    openai: "OpenAI",
  }
  if (!(head in brand)) return null
  const words = rest.filter((word) => !SNAPSHOT_WORD.test(word))
  const name =
    head !== "codex" && words.length > 0 && /^\d/.test(words[0])
      ? `${brand[head]}-${words.shift()}`
      : brand[head]
  const tail = words.map((word) =>
    LOWERCASE_WORDS.has(word) ? word : capitalize(word)
  )
  return [name, ...tail].join(" ")
}

/** `gemini-2.5-pro` → "Gemini 2.5 Pro". */
function geminiShortName(model: string) {
  const id = model.toLowerCase()
  const start = id.lastIndexOf("gemini")
  if (start < 0) return null
  const words = stripSnapshot(id.slice(start).replace(/[@:].*$/, ""))
    .split("-")
    .filter((word) => word && !SNAPSHOT_WORD.test(word))
  return words.map(capitalize).join(" ")
}

const shortNames = new Map<string, string>()

/**
 * The short name people use for a model, like "Opus 5.5", "GPT-5.1 Codex"
 * or "Gemini 2.5 Pro". The provider logo carries the brand, so Claude names
 * drop it. Unknown models keep their id unchanged.
 */
export function modelShortName(model: string): string {
  // Board filters call this for every model on every ticket; a project only
  // ever has a handful of distinct ids, so the cache stays tiny.
  let name = shortNames.get(model)
  if (name === undefined) {
    name = computeShortName(model)
    shortNames.set(model, name)
  }
  return name
}

function computeShortName(model: string): string {
  const provider = modelProvider(model)
  const name =
    provider === "anthropic"
      ? claudeShortName(model)
      : provider === "openai"
        ? openaiShortName(model)
        : provider === "google"
          ? geminiShortName(model)
          : null
  return name || model
}
