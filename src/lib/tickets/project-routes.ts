/**
 * Project page addresses (projects UI spec, "Routes"). Pure, so the proxy,
 * the page and the client share one mapping.
 */

export const PROJECTS_PATH = "/projects"

const LEGACY_TICKETS_PATH = "/tickets"

/** Keys match case-insensitively and always show uppercase. */
export function normalizeProjectKey(raw: string): string {
  return raw.trim().toUpperCase()
}

/** One project's page, with no query. */
export function projectPath(key: string): string {
  return `${PROJECTS_PATH}/${encodeURIComponent(normalizeProjectKey(key))}`
}

/** A project's board showing one milestone, by the milestone's name. */
export function milestoneBoardPath(key: string, milestone: string): string {
  return `${projectPath(key)}?view=board&milestone=${encodeURIComponent(milestone)}`
}

function decodeQueryPart(part: string): string {
  try {
    return decodeURIComponent(part.replace(/\+/g, " "))
  } catch {
    return part
  }
}

/**
 * Where an old `/tickets` address now lives, or null when `pathname` is not
 * the old tickets page. `/tickets?project=KEY&…` maps to `/projects/KEY?…`
 * with every other param kept as written; without a project it maps to the
 * Projects page.
 */
export function legacyTicketsRedirect(
  pathname: string,
  search: string
): string | null {
  if (pathname !== LEGACY_TICKETS_PATH && pathname !== `${LEGACY_TICKETS_PATH}/`) {
    return null
  }

  // Split by hand rather than through URLSearchParams, which would re-encode
  // the kept params (`status=todo,done` would become `todo%2Cdone`).
  const query = search.startsWith("?") ? search.slice(1) : search
  let project: string | null = null
  const kept: string[] = []
  for (const part of query.split("&")) {
    if (!part) continue
    const equals = part.indexOf("=")
    const name = decodeQueryPart(equals === -1 ? part : part.slice(0, equals))
    if (name === "project") {
      // The first one wins, as `URLSearchParams.get` read it before.
      if (project === null) {
        project = decodeQueryPart(equals === -1 ? "" : part.slice(equals + 1))
      }
      continue
    }
    kept.push(part)
  }

  const key = project === null ? "" : normalizeProjectKey(project)
  if (!key) return PROJECTS_PATH
  return kept.length > 0 ? `${projectPath(key)}?${kept.join("&")}` : projectPath(key)
}
