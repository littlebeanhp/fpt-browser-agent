// Generative UI: the components the agent shows through render_ui (spec checked in shared/ui-spec.ts).
// Every string is rendered as text with inline Markdown; links always show their host.
import { CircleAlert, CircleCheck, Info } from "lucide-react"
import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { inline, link } from "@/sidepanel/components/markdown"
import type { UiBlock, UiSpec } from "@/shared/ui-spec"

const TONES = {
  info: { icon: Info, className: "border-border bg-muted" },
  success: { icon: CircleCheck, className: "border-success/30 bg-success/5 [&>svg]:text-success" },
  warning: { icon: CircleAlert, className: "border-warning/40 bg-warning/5 [&>svg]:text-warning" },
}

const Heading = ({ children }: { children: ReactNode }) => <p className="mb-1.5 text-xs font-semibold text-muted-foreground uppercase">{children}</p>

function Body({ block }: { block: UiBlock }) {
  switch (block.type) {
    case "cards":
      return (
        <div className="grid gap-2">
          {block.items.map((c, i) => (
            <article key={i} className="rounded-md border border-border bg-card p-3" data-ui="card">
              <p className="font-semibold leading-snug">{c.url ? link(c.url, c.title, 0) : c.title}</p>
              {(c.source || c.meta) && <p className="mt-0.5 text-xs text-muted-foreground">{[c.source, c.meta].filter(Boolean).join(" · ")}</p>}
              {c.description && <p className="mt-1.5">{inline(c.description)}</p>}
              {c.tags && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {c.tags.map((tag, j) => (
                    <span key={j} className="rounded-sm bg-muted px-1.5 py-0.5 text-[11px] text-foreground-2">{tag}</span>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )
    case "table":
      return (
        <div className="md md-table" data-ui="table">
          <table>
            <thead><tr>{block.columns.map((c, i) => <th key={i} style={{ textAlign: block.align?.[i] }}>{inline(c)}</th>)}</tr></thead>
            <tbody>{block.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={{ textAlign: block.align?.[j] }}>{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )
    case "stats":
      return (
        <div className="grid grid-cols-2 gap-2" data-ui="stats">
          {block.items.map((s, i) => (
            <div key={i} className="rounded-md border border-border bg-card px-3 py-2">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className="text-base font-semibold tabular-nums">{s.value}</p>
              {s.note && <p className="text-xs text-muted-foreground">{inline(s.note)}</p>}
            </div>
          ))}
        </div>
      )
    case "links":
      return (
        <ol className="list-decimal space-y-1 pl-5" data-ui="links">
          {block.items.map((l, i) => (
            <li key={i}>
              {link(l.url, l.title, 0)}
              {l.note && <span className="text-muted-foreground"> — {inline(l.note)}</span>}
            </li>
          ))}
        </ol>
      )
    case "callout": {
      const tone = TONES[block.tone]
      return (
        <div role="note" className={cn("flex gap-2 rounded-md border p-3 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0", tone.className)} data-ui="callout">
          <tone.icon />
          <p>{inline(block.text)}</p>
        </div>
      )
    }
  }
}

export function GenerativeUi({ spec }: { spec: UiSpec }) {
  return (
    <section className="grid gap-3 text-sm" data-kind="ui">
      {spec.title && <p className="font-semibold">{spec.title}</p>}
      {spec.blocks.map((b, i) => (
        <div key={i}>
          {b.title && b.type !== "callout" && <Heading>{b.title}</Heading>}
          {b.type === "callout" && b.title && <p className="mb-1 font-semibold">{b.title}</p>}
          <Body block={b} />
        </div>
      ))}
    </section>
  )
}
