"use client"

import { Check } from "lucide-react"
import Markdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"

import { cn } from "@/lib/utils"

/*
 * A ticket body rendered as Markdown (spec section 11). No raw HTML (the
 * react-markdown default), and only http, https and mailto links. Images are
 * not rendered, so a body cannot load outside resources. The one plugin is
 * GitHub-flavoured Markdown, for task lists, tables and strikethrough, since
 * agents write "Done when" checklists in ticket bodies.
 */

const SAFE_PROTOCOL = /^(https?|mailto):/i

/** Keeps http, https and mailto URLs; anything else becomes an empty href. */
export function safeMarkdownUrl(url: string) {
  const trimmed = url.trim()
  return SAFE_PROTOCOL.test(trimmed) ? trimmed : ""
}

/** Drops react-markdown's `node` prop so it never reaches the DOM. */
function clean<P extends { node?: unknown }>(props: P): Omit<P, "node"> {
  const { node, ...rest } = props
  void node
  return rest
}

const headingClass = "mt-4 mb-1.5 text-[15px] font-semibold"

const components: Components = {
  p: (props) => <p className="my-2" {...clean(props)} />,
  h1: (props) => <h1 className={headingClass} {...clean(props)} />,
  h2: (props) => <h2 className={headingClass} {...clean(props)} />,
  h3: (props) => <h3 className={headingClass} {...clean(props)} />,
  ul: ({ className, ...props }) => (
    <ul
      className={cn(
        "my-2 list-disc pl-5",
        className?.includes("contains-task-list") && "list-none pl-0",
        className
      )}
      {...clean(props)}
    />
  ),
  ol: ({ className, ...props }) => (
    <ol
      className={cn(
        "my-2 list-decimal pl-5",
        className?.includes("contains-task-list") && "list-none pl-0",
        className
      )}
      {...clean(props)}
    />
  ),
  li: ({ className, ...props }) => (
    <li
      className={cn(
        "my-0.5",
        className?.includes("task-list-item") && "relative pl-6",
        className
      )}
      {...clean(props)}
    />
  ),
  // Task list boxes are read-only here, so they render as a status mark
  // rather than a form control.
  input: ({ checked, type }) =>
    type === "checkbox" ? (
      <span
        role="checkbox"
        aria-checked={!!checked}
        aria-disabled
        className={cn(
          "absolute top-[0.3em] left-0 inline-flex size-3.5 items-center justify-center rounded-[4px] border",
          checked
            ? "border-foreground bg-foreground text-background"
            : "border-foreground/30"
        )}
      >
        {checked ? <Check className="size-2.5" strokeWidth={3} /> : null}
      </span>
    ) : null,
  del: (props) => (
    <del className="text-muted-foreground" {...clean(props)} />
  ),
  table: (props) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-[13px]" {...clean(props)} />
    </div>
  ),
  th: ({ style, ...props }) => (
    <th
      style={style}
      className="border-b border-border px-2 py-1.5 text-left font-medium text-muted-foreground first:pl-0 last:pr-0"
      {...clean(props)}
    />
  ),
  td: ({ style, ...props }) => (
    <td
      style={style}
      className="border-b border-border/60 px-2 py-1.5 align-top first:pl-0 last:pr-0"
      {...clean(props)}
    />
  ),
  code: ({ className, ...props }) => (
    <code
      className={cn(
        "rounded bg-foreground/[0.06] px-1 py-0.5 font-mono text-[12.5px] [pre_&]:bg-transparent [pre_&]:p-0",
        className
      )}
      {...clean(props)}
    />
  ),
  pre: (props) => (
    <pre
      className="my-2 overflow-x-auto rounded-lg bg-foreground/[0.04] p-3 font-mono text-[12.5px]"
      {...clean(props)}
    />
  ),
  a: ({ href, children, ...props }) =>
    href ? (
      <a
        {...clean(props)}
        href={href}
        target="_blank"
        rel="noreferrer"
        className="underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground"
      >
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  blockquote: (props) => (
    <blockquote
      className="border-l-2 border-border pl-3 text-muted-foreground"
      {...clean(props)}
    />
  ),
}

export function TicketMarkdown({
  children,
  className,
}: {
  children: string
  className?: string
}) {
  return (
    <div
      className={cn(
        "text-[14px] leading-relaxed tracking-[-0.01em] break-words text-foreground [&>:first-child]:mt-0 [&>:last-child]:mb-0",
        className
      )}
    >
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={safeMarkdownUrl}
        disallowedElements={["img"]}
      >
        {children}
      </Markdown>
    </div>
  )
}
