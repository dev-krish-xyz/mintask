/*
 * Plain-text excerpts of ticket bodies for cards and list rows
 * (spec section 3). Pure; `ticketExcerpt` adds a per-object cache.
 */

const ELLIPSIS = "…"

/**
 * Strips Markdown and HTML from `body`, collapses whitespace and cuts the
 * result at `max` characters on a word boundary. Null when nothing is left.
 */
export function plainExcerpt(
  body: string | null | undefined,
  max = 180
): string | null {
  if (!body) return null
  const text = body
    // Code fence lines (keep the code itself) and inline code ticks.
    .replace(/^\s*(?:```|~~~)[^\n]*$/gm, " ")
    .replace(/`+/g, "")
    // Autolinks keep their URL; other HTML tags go.
    .replace(/<(https?:\/\/[^>\s]+)>/g, "$1")
    .replace(/<\/?[a-zA-Z][^>]*>/g, " ")
    // Images go entirely; links and reference links keep their text.
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/!\[[^\]]*\]\[[^\]]*\]/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    // Horizontal rules, headings, quotes, list and task markers.
    .replace(/^\s*([-*_])(?:\s*\1){2,}\s*$/gm, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*(?:>\s?)+/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm, "")
    // Emphasis marks; underscores inside words (snake_case) stay.
    .replace(/(\*\*|__|~~)/g, "")
    .replace(/(^|[\s([{"'])[*_]+(?=\S)/g, "$1")
    .replace(/(?<=\S)[*_]+(?=[\s)\]}.,!?:;"']|$)/g, "")
    .replace(/\s+/g, " ")
    .trim()

  if (!text) return null
  if (text.length <= max) return text

  const cut = text.slice(0, max)
  const space = cut.lastIndexOf(" ")
  const base = space > max * 0.6 ? cut.slice(0, space) : cut
  return `${base.replace(/[\s.,;:!?-]+$/, "")}${ELLIPSIS}`
}

const cache = new WeakMap<object, string | null>()

/**
 * `plainExcerpt(ticket.body)` cached per ticket object. Board state replaces
 * a ticket object whenever it changes (`updated_at` moves with it), so the
 * cache never goes stale and drops entries with the objects.
 */
export function ticketExcerpt(ticket: { body: string | null }): string | null {
  if (cache.has(ticket)) return cache.get(ticket) ?? null
  const excerpt = plainExcerpt(ticket.body)
  cache.set(ticket, excerpt)
  return excerpt
}
