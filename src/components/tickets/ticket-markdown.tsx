"use client"

import Markdown, { type Components } from "react-markdown"

import { cn } from "@/lib/utils"

/*
 * A ticket body rendered as Markdown (spec section 11). No raw HTML (the
 * react-markdown default), no plugins, and only http, https and mailto links.
 * Images are not rendered, so a body cannot load outside resources.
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
  ul: (props) => <ul className="my-2 list-disc pl-5" {...clean(props)} />,
  ol: (props) => <ol className="my-2 list-decimal pl-5" {...clean(props)} />,
  li: (props) => <li className="my-0.5" {...clean(props)} />,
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
        components={components}
        urlTransform={safeMarkdownUrl}
        disallowedElements={["img"]}
      >
        {children}
      </Markdown>
    </div>
  )
}
