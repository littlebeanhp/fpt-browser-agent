// Minimal Markdown → React elements (never innerHTML). Block structure: lib/markdown-blocks.ts.
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { parseMarkdown, type Block, type ListBlock } from "@/sidepanel/lib/markdown-blocks"

const INLINE =
  /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<)]*[^\s<).,;:!?'"])|(?<![\w*])\*(?![\s*])([^*\n]+?)\*(?![\w*])|~~([^~]+)~~/g

/** A labelled link also shows its host: model text (possibly steered by a page) can't disguise the target. */
export function link(href: string, text: string, key: number) {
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

export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let k = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[1]) out.push(<code key={k++}>{m[1].slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={k++}>{inline(m[2].slice(2, -2))}</strong>)
    else if (m[3]) out.push(link(m[4], m[3], k++))
    else if (m[5]) out.push(link(m[5], m[5], k++))
    else if (m[6]) out.push(<em key={k++}>{m[6]}</em>)
    else if (m[7]) out.push(<del key={k++}>{m[7]}</del>)
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const lines = (ls: string[]) => ls.flatMap((l, i) => (i ? [<br key={`b${i}`} />, ...inline(l)] : inline(l)))

function list(b: ListBlock, key: number) {
  const items = b.items.map((it, i) => (
    <li key={i} value={it.n}>
      {lines(it.lines)}
      {it.sub && list(it.sub, 0)}
    </li>
  ))
  return b.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>
}

function block(b: Block, key: number): ReactNode {
  switch (b.t) {
    case "h":
      return <p key={key} className={cn("font-semibold", b.level <= 2 && "text-[1.05em]")}>{inline(b.text)}</p>
    case "code":
      return <pre key={key}><code>{b.text}</code></pre>
    case "hr":
      return <hr key={key} />
    case "quote":
      return <blockquote key={key}>{lines(b.lines)}</blockquote>
    case "table":
      return (
        <div key={key} className="md-table">
          <table>
            <thead><tr>{b.head.map((c, i) => <th key={i} style={{ textAlign: b.align[i] }}>{inline(c)}</th>)}</tr></thead>
            <tbody>{b.rows.map((r, i) => <tr key={i}>{b.head.map((_, j) => <td key={j} style={{ textAlign: b.align[j] }}>{inline(r[j] ?? "")}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )
    case "list":
      return list(b, key)
    default:
      return <p key={key}>{lines(b.lines)}</p>
  }
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  return <div className={cn("md", className)}>{parseMarkdown(text).map(block)}</div>
}
