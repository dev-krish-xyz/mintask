export const IDEA_LABELS = [
  "article",
  "project",
  "saas",
  "content",
  "tools",
] as const

export type IdeaLabel = (typeof IDEA_LABELS)[number]

export function isIdeaLabel(value: unknown): value is IdeaLabel {
  return (
    typeof value === "string" &&
    (IDEA_LABELS as readonly string[]).includes(value)
  )
}

export const IDEA_LABEL_CLASS: Record<IdeaLabel, string> = {
  article: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  project: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  saas: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  content: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  tools: "bg-zinc-500/10 text-zinc-700 dark:text-zinc-300",
}
