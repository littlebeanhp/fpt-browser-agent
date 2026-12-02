// Input area: which tab the agent works on, what it is doing, the prompt box, send / stop.
import { ArrowUp, Globe, LoaderCircle, Square } from "lucide-react"
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"
import type { SessionView } from "../store/session-reducer"
import { store } from "../store/session-store"

function statusText(s: SessionView): string {
  if (s.running) {
    const step = s.step ? ` · bước ${s.step}/${s.maxSteps}` : ""
    return `${s.phase === "acting" ? "Đang thao tác" : "Đang suy nghĩ"}${step}`
  }
  if (s.usage.prompt) return `Token: ${s.usage.prompt.toLocaleString("vi-VN")} vào · ${s.usage.completion.toLocaleString("vi-VN")} ra`
  return ""
}

export function Composer({ session, disabled }: { session: SessionView; disabled: boolean }) {
  const [text, setText] = useState("")
  const ref = useRef<HTMLTextAreaElement>(null)
  const running = session.running

  // Auto-grow up to max-h.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [text])

  useLayoutEffect(() => {
    if (!running) ref.current?.focus()
  }, [running, session.n])

  const submit = () => {
    if (running || disabled || !text.trim()) return
    store.send(session.n, text)
    setText("")
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    } else if (e.key === "Escape" && running) {
      store.stop(session.n)
    }
  }

  return (
    <footer className="border-t border-line bg-canvas px-3 py-2">
      <div className="mb-1.5 flex min-h-[22px] items-center gap-2">
        <button
          type="button"
          id="tabChip"
          className="inline-flex h-[22px] max-w-3/5 min-w-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2 text-2xs text-fg-2 enabled:hover:border-line-strong enabled:hover:text-fg disabled:text-muted"
          disabled={!session.tab}
          onClick={() => store.select(session.n, true)}
          title={session.tab ? `Chuyển tới tab: ${session.tab.title}` : undefined}
        >
          <Globe size={12} className="shrink-0" aria-hidden />
          <span className="truncate">{session.tab ? session.tab.title : "Sẽ dùng tab đang mở"}</span>
        </button>
        <span id="status" className={`ml-auto inline-flex items-center gap-1.5 text-2xs whitespace-nowrap ${running ? "font-semibold text-accent-fg" : "text-muted"}`} aria-live="polite">
          {running && <LoaderCircle size={12} className="animate-spin" aria-hidden />}
          {statusText(session)}
        </span>
      </div>
      <form
        className={`flex items-end gap-2 rounded-2xl border bg-surface py-1.5 pr-1.5 pl-3 shadow-card transition focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/30 ${
          running ? "border-accent/50" : "border-line-strong"
        }`}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <textarea
          id="input"
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={disabled ? "Cấu hình provider trong ⚙ để bắt đầu" : "Bảo agent làm gì đó… (Shift+Enter xuống dòng)"}
          aria-label="Yêu cầu cho agent"
          disabled={disabled}
          className="max-h-44 min-h-6 flex-1 resize-none bg-transparent py-1 leading-normal outline-none placeholder:text-muted focus-visible:ring-0"
        />
        {running ? (
          <button id="stop" type="button" className="icon-btn rounded-xl bg-fg text-canvas hover:bg-fg/85 hover:text-canvas" onClick={() => store.stop(session.n)} aria-label="Dừng (Esc)" title="Dừng (Esc)">
            <Square size={13} fill="currentColor" />
          </button>
        ) : (
          <button
            id="send"
            type="submit"
            className="icon-btn rounded-xl bg-accent text-on-accent hover:bg-accent-hover hover:text-on-accent disabled:bg-surface-3 disabled:text-muted disabled:opacity-100"
            disabled={disabled || !text.trim()}
            aria-label="Gửi (Enter)"
            title="Gửi (Enter)"
          >
            <ArrowUp size={16} />
          </button>
        )}
      </form>
      <p className="mt-1.5 text-center text-2xs text-muted">Agent có thể nhầm. Hãy kiểm tra kết quả quan trọng.</p>
    </footer>
  )
}
