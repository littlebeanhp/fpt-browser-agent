// Shared building blocks of the ⚙ view.
import type { ReactNode } from "react"

export function Section({ n, title, extra, children }: { n?: number; title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
      <h3 className="flex items-center gap-2 font-semibold">
        {n !== undefined && <span className="grid size-5 place-items-center rounded-full bg-accent-soft text-2xs font-bold text-accent-fg">{n}</span>}
        {title}
        {extra}
      </h3>
      {children}
    </section>
  )
}

export const Hint = ({ children, id }: { children: ReactNode; id?: string }) => (
  <small id={id} className="text-xs text-muted">
    {children}
  </small>
)
