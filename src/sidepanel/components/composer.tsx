// Input area: the prompt box, which tab the agent works on, what it is doing, send / stop.
import { Globe } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools } from "@/components/ai-elements/prompt-input"
import { Shimmer } from "@/components/ai-elements/shimmer"
import { Button } from "@/components/ui/button"
import type { SessionView } from "../store/session-reducer"
import { store } from "../store/session-store"
import { Tip } from "./tip"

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
  const status = statusText(session)

  useLayoutEffect(() => {
    if (!running) ref.current?.focus()
  }, [running, session.n])

  const submit = () => {
    if (running || disabled || !text.trim()) return
    store.send(session.n, text)
    setText("")
  }

  return (
    <footer className="border-t bg-background px-3 pt-2 pb-1.5">
      <div id="status" className="mb-1.5 flex min-h-4 items-center justify-end text-[11px] text-muted-foreground" aria-live="polite">
        {running ? <Shimmer as="span" className="font-medium">{status}</Shimmer> : status}
      </div>
      <PromptInput onSubmit={submit} className={running ? "[&>[data-slot=input-group]]:border-primary/50" : undefined}>
        <PromptInputTextarea
          id="input"
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && running && store.stop(session.n)}
          placeholder={disabled ? "Cấu hình provider trong ⚙ để bắt đầu" : "Bảo agent làm gì đó… (Shift+Enter xuống dòng)"}
          aria-label="Yêu cầu cho agent"
          disabled={disabled}
        />
        <PromptInputFooter>
          <PromptInputTools className="min-w-0 flex-1">
            <Tip label={session.tab ? `Chuyển tới tab: ${session.tab.title}` : "Agent sẽ dùng tab đang mở"} side="top">
              <Button
                id="tabChip"
                type="button"
                variant="ghost"
                size="xs"
                className="max-w-full min-w-0 font-normal text-foreground-2"
                disabled={!session.tab}
                onClick={() => store.select(session.n, true)}
              >
                <Globe aria-hidden />
                <span className="truncate">{session.tab ? session.tab.title : "Sẽ dùng tab đang mở"}</span>
              </Button>
            </Tip>
          </PromptInputTools>
          <Tip label={running ? "Dừng (Esc)" : "Gửi (Enter)"} side="top">
            <PromptInputSubmit
              key={running ? "stop" : "send"}
              id={running ? "stop" : "send"}
              status={running ? "streaming" : "ready"}
              onStop={() => store.stop(session.n)}
              disabled={!running && (disabled || !text.trim())}
              aria-label={running ? "Dừng (Esc)" : "Gửi (Enter)"}
            />
          </Tip>
        </PromptInputFooter>
      </PromptInput>
      <p className="mt-1.5 text-center text-[11px] text-muted-foreground">Agent có thể nhầm. Hãy kiểm tra kết quả quan trọng.</p>
    </footer>
  )
}
