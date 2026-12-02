// Minimal Markdown → React elements (never innerHTML): fences, paragraphs, lists, **bold**, `code`, links.
import { Fragment, type ReactNode } from "react"
import { cn } from "@/lib/utils"

const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*)|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<)]+)/g

/** A labelled link also shows its host: model text (possibly steered by a page) can't disguise the target. */
function link(href: string, text: string, key: number) {
  let host = ""
  try {
    host = new URL(href).host
  } catch {
    return text
  }
  return (
    <a key={key} href={href} target="_blank" rel="noopener noreferrer" title={href}>
      {text}
      {text !== href && <span className="text-muted-foreground"> ({host})</span>}
    </a>
  )
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let k = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[1]) out.push(<code key={k++}>{m[1].slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={k++}>{m[2].slice(2, -2)}</strong>)
    else if (m[3]) out.push(link(m[4], m[3], k++))
    else if (m[5]) out.push(link(m[5], m[5], k++))
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function withBreaks(text: string): ReactNode[] {
  return text.split("\n").flatMap((line, i) => (i ? [<br key={`b${i}`} />, ...inline(line)] : inline(line)))
}

const BULLET = /^\s*[-*•]\s+/
const ORDERED = /^\s*\d+[.)]\s+/
const HEADING = /^#{1,6}\s+/

function block(text: string, key: number): ReactNode {
  const lines = text.split("\n")
  if (lines.every((l) => BULLET.test(l))) {
    return <ul key={key}>{lines.map((l, i) => <li key={i}>{inline(l.replace(BULLET, ""))}</li>)}</ul>
  }
  if (lines.every((l) => ORDERED.test(l))) {
    return <ol key={key}>{lines.map((l, i) => <li key={i}>{inline(l.replace(ORDERED, ""))}</li>)}</ol>
  }
  if (lines.length === 1 && HEADING.test(text)) return <p key={key} className="font-semibold">{inline(text.replace(HEADING, ""))}</p>
  return <p key={key}>{withBreaks(text)}</p>
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const parts = text.split("```")
  return (
    <div className={cn("md", className)}>
      {parts.map((part, i) =>
        i % 2 ? (
          <pre key={i}>
            <code>{part.replace(/^[\w-]*\n/, "")}</code>
          </pre>
        ) : (
          <Fragment key={i}>
            {part
              .split(/\n{2,}/)
              .map((b) => b.replace(/^\n+|\n+$/g, ""))
              .filter(Boolean)
              .map(block)}
          </Fragment>
        ),
      )}
    </div>
  )
}
