// The agent's actions in one turn: open while it works, folded into a one-line summary when done.
import { ChevronRight, LoaderCircle, Sparkles } from "lucide-react"
import { useState } from "react"
import type { Item } from "../store/session-reducer"
import { StepRow } from "./step-row"

type Activity = Extract<Item, { kind: "activity" }>

export function ActivityGroup({ item }: { item: Activity }) {
  const [userOpen, setUserOpen] = useState<boolean>()
  const open = userOpen ?? !item.done
  const tools = item.steps.filter((s) => s.kind === "tool")
  const failed = tools.filter((s) => s.status === "fail").length
  const summary = item.done
    ? `Đã thực hiện ${tools.length} thao tác${failed ? ` · ${failed} lỗi` : ""}`
    : `Đang thực hiện${tools.length ? ` · ${tools.length} thao tác` : ""}`
  return (
    <section className="rounded-lg border border-line bg-surface shadow-card" data-kind="activity">
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-fg-2 hover:text-fg"
        aria-expanded={open}
        onClick={() => setUserOpen(!open)}
      >
        {item.done ? <Sparkles size={14} className="shrink-0 text-accent" /> : <LoaderCircle size={14} className="shrink-0 animate-spin text-accent" />}
        <span>{summary}</span>
        <ChevronRight size={14} className={`ml-auto text-muted transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <ol className="px-3 pb-2">
          {item.steps.map((s) => (
            <StepRow key={s.id} step={s} />
          ))}
        </ol>
      )}
    </section>
  )
}
