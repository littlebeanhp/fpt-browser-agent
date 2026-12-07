// Input area: the prompt box, which tab the agent works on, what it is doing, send / stop.
import { Globe } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools } from "@/components/ai-elements/prompt-input"
import { Shimmer } from "@/components/ai-elements/shimmer"
import { Button } from "@/components/ui/button"
import type { SessionView } from "@/sidepanel/store/session-reducer"
import { store } from "@/sidepanel/store/session-store"
import { Tip } from "@/sidepanel/components/tip"
import { t } from "@/shared/i18n"
import { useI18n } from "@/sidepanel/lib/use-i18n"

function statusText(s: SessionView, lang: string): string {
  if (s.running) {
    const step = s.step ? ` · ${t("composer.step", { step: s.step, max: s.maxSteps })}` : ""
    const goal = s.goal ? `${t("composer.goalActive", { turn: s.turn })} · ` : ""
    return `${goal}${t(s.phase === "acting" ? "composer.acting" : "composer.thinking")}${step}`
  }
  if (s.usage.prompt) return t("composer.tokens", { in: s.usage.prompt.toLocaleString(lang), out: s.usage.completion.toLocaleString(lang) })
  return ""
}

export function Composer({ session, disabled }: { session: SessionView; disabled: boolean }) {
  const { t, lang } = useI18n()
  const [text, setText] = useState("")
  const ref = useRef<HTMLTextAreaElement>(null)
  const running = session.running
  const status = statusText(session, lang)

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
          placeholder={t(disabled ? "composer.placeholderSetup" : "composer.placeholder")}
          aria-label={t("composer.inputLabel")}
          disabled={disabled}
        />
        <PromptInputFooter>
          <PromptInputTools className="min-w-0 flex-1">
            <Tip label={session.tab ? t("composer.tabTip", { title: session.tab.title }) : t("composer.tabNoneTip")} side="top">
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
                <span className="truncate">{session.tab ? session.tab.title : t("composer.tabNone")}</span>
              </Button>
            </Tip>
          </PromptInputTools>
          <Tip label={t(running ? "composer.stop" : "composer.send")} side="top">
            <PromptInputSubmit
              key={running ? "stop" : "send"}
              id={running ? "stop" : "send"}
              status={running ? "streaming" : "ready"}
              onStop={() => store.stop(session.n)}
              disabled={!running && (disabled || !text.trim())}
              aria-label={t(running ? "composer.stop" : "composer.send")}
            />
          </Tip>
        </PromptInputFooter>
      </PromptInput>
      <p className="mt-1.5 text-center text-[11px] text-muted-foreground">{t("composer.disclaimer")} {t("composer.goalHint")}</p>
    </footer>
  )
}
