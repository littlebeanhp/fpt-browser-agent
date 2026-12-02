// The agent's actions in one turn: open while it works, folded into a one-line summary when done.
import { Sparkles } from "lucide-react"
import { useState } from "react"
import { ChainOfThought, ChainOfThoughtContent, ChainOfThoughtHeader } from "@/components/ai-elements/chain-of-thought"
import { Shimmer } from "@/components/ai-elements/shimmer"
import { Spinner } from "@/components/ui/spinner"
import type { Item } from "@/sidepanel/store/session-reducer"
import { StepRow } from "@/sidepanel/components/step-row"
import { useI18n } from "@/sidepanel/lib/use-i18n"

type Activity = Extract<Item, { kind: "activity" }>

export function ActivityGroup({ item }: { item: Activity }) {
  const { t } = useI18n()
  const [userOpen, setUserOpen] = useState<boolean>()
  const tools = item.steps.filter((s) => s.kind === "tool")
  const failed = tools.filter((s) => s.status === "fail").length
  const summary = item.done
    ? `${t("activity.done", { n: tools.length })}${failed ? ` · ${t("activity.failed", { n: failed })}` : ""}`
    : `${t("activity.running")}${tools.length ? ` · ${t("activity.count", { n: tools.length })}` : ""}`
  return (
    <ChainOfThought
      className="rounded-lg border bg-card px-3 py-2 shadow-xs"
      open={userOpen ?? !item.done}
      onOpenChange={setUserOpen}
      data-kind="activity"
    >
      <ChainOfThoughtHeader icon={item.done ? <Sparkles className="size-3.5 text-primary" /> : <Spinner className="size-3.5 text-primary" />}>
        {item.done ? summary : <Shimmer as="span">{summary}</Shimmer>}
      </ChainOfThoughtHeader>
      <ChainOfThoughtContent>
        {item.steps.map((s) => (
          <StepRow key={s.id} step={s} />
        ))}
      </ChainOfThoughtContent>
    </ChainOfThought>
  )
}
