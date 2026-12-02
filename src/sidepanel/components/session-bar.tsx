// Session tabs: each has the colour of its Chrome tab group; a spinner while it runs.
import { LoaderCircle, Plus, X } from "lucide-react"
import type { SessionView } from "../store/session-reducer"
import { store } from "../store/session-store"

const CSS_COLOR: Record<string, string> = {
  grey: "#9aa0a6", blue: "#1a73e8", red: "#d93025", yellow: "#f9ab00", green: "#188038",
  pink: "#d01884", purple: "#a142f4", cyan: "#007b83", orange: "#fa903e",
}

async function closeSession(s: SessionView) {
  if (s.running && !confirm(`Session ${s.n} đang chạy. Dừng và đóng?`)) return
  await store.close(s.n)
}

export function SessionBar({ sessions, active }: { sessions: SessionView[]; active: number }) {
  return (
    <nav className="flex items-center gap-1 border-b border-line bg-surface px-2 py-1.5" aria-label="Sessions">
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]" role="tablist">
        {sessions.map((s) => {
          const isActive = s.n === active
          return (
            <div
              key={s.n}
              className={`session-chip group flex max-w-[170px] shrink-0 items-center rounded-full border transition-colors ${
                isActive ? "border-accent/30 bg-accent-soft text-fg" : "border-transparent text-fg-2 hover:bg-surface-2"
              }`}
            >
              <button
                type="button"
                role="tab"
                className="session-tab flex h-[26px] min-w-0 items-center gap-1.5 rounded-full pr-1 pl-2.5 text-xs"
                aria-selected={isActive}
                title={s.tab?.title || `Session ${s.n}`}
                onClick={() => store.select(s.n, true)}
              >
                {s.running ? (
                  <LoaderCircle size={11} className="shrink-0 animate-spin" style={{ color: CSS_COLOR[s.color] }} aria-label="đang chạy" />
                ) : (
                  <span className="size-2 shrink-0 rounded-full" style={{ background: CSS_COLOR[s.color] }} aria-hidden />
                )}
                <span className="truncate">
                  {s.n}
                  {s.tab?.title ? ` · ${s.tab.title}` : ""}
                </span>
              </button>
              <button
                type="button"
                className={`session-close mr-0.5 grid size-5 place-items-center rounded-full text-muted hover:bg-surface-3 hover:text-fg focus-visible:opacity-100 ${
                  isActive ? "" : "opacity-0 group-hover:opacity-100"
                }`}
                onClick={() => closeSession(s)}
                aria-label={`Đóng session ${s.n}`}
                title="Đóng session"
              >
                <X size={12} />
              </button>
            </div>
          )
        })}
      </div>
      <button type="button" id="newSession" className="icon-btn size-[26px]" onClick={() => store.create()} aria-label="Session mới" title="Session mới (dùng tab riêng)">
        <Plus size={15} />
      </button>
    </nav>
  )
}
