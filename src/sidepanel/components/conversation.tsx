// The session's conversation: user turns, the agent's activity, its answers.
import { CircleAlert, Info, LoaderCircle } from "lucide-react"
import { useLayoutEffect, useRef } from "react"
import type { Item, SessionView } from "../store/session-reducer"
import { ActivityGroup } from "./activity-group"
import { EmptyState } from "./empty-state"
import { Markdown } from "./markdown"

const callout = "flex gap-2 rounded-lg border px-3 py-2 text-xs [&>svg]:mt-0.5 [&>svg]:shrink-0"

function Row({ item }: { item: Item }) {
  switch (item.kind) {
    case "user":
      return (
        <div className="max-w-[88%] self-end rounded-2xl rounded-br-sm bg-accent-soft px-3 py-2 break-words whitespace-pre-wrap" data-kind="user">
          {item.text}
        </div>
      )
    case "assistant":
      return (
        <div className="break-words" data-kind="assistant">
          <Markdown text={item.text} />
        </div>
      )
    case "error":
      return (
        <div className={`${callout} border-danger/35 bg-danger-soft text-danger`} role="alert" data-kind="error">
          <CircleAlert size={15} aria-hidden />
          <span>{item.text}</span>
        </div>
      )
    case "notice":
      return (
        <div className={`${callout} border-line bg-surface-2 text-fg-2`} data-kind="notice">
          <Info size={15} aria-hidden />
          <span>{item.text}</span>
        </div>
      )
    case "activity":
      return <ActivityGroup item={item} />
  }
}

export function Conversation({ session, onPick }: { session: SessionView; onPick: (text: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  // Follow new output unless the user scrolled up to read.
  useLayoutEffect(() => {
    const el = ref.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [session.items, session.phase])

  const waiting = session.running && session.items.at(-1)?.kind === "user"
  return (
    <div
      ref={ref}
      className="conversation flex-1 overflow-y-auto"
      role="log"
      aria-live="polite"
      aria-label={`Session ${session.n}`}
      onScroll={(e) => {
        const el = e.currentTarget
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
      }}
    >
      {session.items.length === 0 ? (
        <EmptyState onPick={onPick} />
      ) : (
        <div className="thread flex flex-col gap-3 px-3 py-4 [&>*]:animate-fade-in">
          {session.items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
          {waiting && (
            <div className="flex items-center gap-2 text-xs text-muted">
              <LoaderCircle size={14} className="animate-spin" aria-hidden /> Đang đọc yêu cầu…
            </div>
          )}
        </div>
      )}
    </div>
  )
}
