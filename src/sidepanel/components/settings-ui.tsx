// Shared building blocks of the ⚙ view.
import type { ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FieldDescription } from "@/components/ui/field"

export function Section({ n, title, extra, children }: { n?: number; title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <Card size="sm" className="gap-2.5 rounded-lg shadow-xs ring-border">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          {n !== undefined && <span className="grid size-5 place-items-center rounded-sm bg-primary-soft text-[11px] font-bold text-primary-text">{n}</span>}
          {title}
          {extra}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">{children}</CardContent>
    </Card>
  )
}

export const Hint = ({ children, id }: { children: ReactNode; id?: string }) => (
  <FieldDescription id={id} className="text-xs">
    {children}
  </FieldDescription>
)
