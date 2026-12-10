// Input area: which tab the agent works on, what it is doing (or how the last run performed), the prompt box with
// attachments (+), the model and permission pickers, send / stop.
import { FileText, Globe, Plus, X } from "lucide-react"
import { useLayoutEffect, useRef, useState, type DragEvent } from "react"
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools } from "@/components/ai-elements/prompt-input"
import { Shimmer } from "@/components/ai-elements/shimmer"
import { Button } from "@/components/ui/button"
import type { RunMetrics } from "@/agent/agui"
import type { Settings } from "@/shared/settings"
import type { SessionView } from "@/sidepanel/store/session-reducer"
import { store } from "@/sidepanel/store/session-store"
import { ModelMenu, PermissionMenu } from "@/sidepanel/components/composer-menus"
import { Tip } from "@/sidepanel/components/tip"
import { t } from "@/shared/i18n"
import { useI18n } from "@/sidepanel/lib/use-i18n"

const secs = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)}m${Math.round((ms % 60_000) / 1000)}s` : `${(ms / 1000).toFixed(1)}s`)

function metricsText(m: RunMetrics, lang: string): { line: string; detail: string } {
  const n = (v: number) => new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 }).format(v)
  const line = t("composer.metrics", { steps: m.steps, time: secs(m.totalMs), llm: secs(m.llmMs), in: n(m.inputTokens), out: n(m.outputTokens) })
  const issues = t("composer.metricsIssues", { failed: m.failedCalls, dup: m.duplicates, rec: m.recoverySteps })
  const slow = m.slowest.map((s) => `${s.name} ${secs(s.ms)}×${s.calls}`).join(", ")
  return { line, detail: [issues, slow].filter(Boolean).join(" · ") }
}

function Status({ s, lang }: { s: SessionView; lang: string }) {
  if (s.running) {
    const step = s.step ? ` · ${t("composer.step", { step: s.step, max: s.maxSteps })}` : ""
    const goal = s.goal ? `${t("composer.goalActive", { turn: s.turn })} · ` : ""
    return <Shimmer as="span" className="font-medium">{`${goal}${t(s.phase === "acting" ? "composer.acting" : "composer.thinking")}${step}`}</Shimmer>
  }
  if (s.metrics) {
    const { line, detail } = metricsText(s.metrics, lang)
    const warn = s.metrics.failedCalls + s.metrics.duplicates > 0
    return (
      <Tip label={detail} side="top">
        <span id="metrics" tabIndex={0} className="truncate">{line}{warn && <span className="text-amber-600 dark:text-amber-400"> · ⚠ {s.metrics.failedCalls + s.metrics.duplicates}</span>}</span>
      </Tip>
    )
  }
  if (s.usage.prompt) return <>{t("composer.tokens", { in: s.usage.prompt.toLocaleString(lang), out: s.usage.completion.toLocaleString(lang) })}</>
  return null
}

export function Composer({ session, disabled, settings, onOpenSettings }: { session: SessionView; disabled: boolean; settings?: Settings; onOpenSettings: () => void }) {
  const { t, lang } = useI18n()
  const [text, setText] = useState("")
  const [error, setError] = useState<string>()
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const running = session.running

  useLayoutEffect(() => {
    if (!running) ref.current?.focus()
  }, [running, session.n])

  const submit = () => {
    if (running || disabled || !text.trim()) return
    store.send(session.n, text)
    setText("")
    setError(undefined)
  }
  const attach = async (files: FileList | File[] | null) => {
    if (files?.length) setError(await store.attach(session.n, files))
  }
  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.files.length) return
    e.preventDefault()
    void attach(e.dataTransfer.files)
  }

  return (
    <footer className="border-t bg-background px-3 pt-2 pb-1.5" onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()} onDrop={onDrop}>
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <Tip label={session.tab ? t("composer.tabTip", { title: session.tab.title }) : t("composer.tabNoneTip")} side="top">
          <Button id="tabChip" type="button" variant="ghost" size="xs" className="h-5 max-w-[55%] min-w-0 px-1 text-[11px] font-normal text-foreground-2" disabled={!session.tab} onClick={() => store.select(session.n, true)}>
            <Globe aria-hidden className="size-3" />
            <span className="truncate">{session.tab ? session.tab.title : t("composer.tabNone")}</span>
          </Button>
        </Tip>
        <div id="status" className="flex min-w-0 justify-end truncate" aria-live="polite">
          <Status s={session} lang={lang} />
        </div>
      </div>
      <PromptInput onSubmit={submit} className={running ? "[&>[data-slot=input-group]]:border-primary/50" : undefined}>
        {session.attachments.length > 0 && (
          <div className="flex w-full flex-wrap gap-1 px-2.5 pt-2" aria-label={t("attach.add")}>
            {session.attachments.map((f) => (
              <span key={f.name} className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted px-1.5 py-0.5 text-xs text-foreground">
                <FileText aria-hidden className="size-3 shrink-0 text-muted-foreground" />
                <span className="truncate">{f.name}</span>
                <button type="button" className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={t("attach.remove", { name: f.name })} onClick={() => store.detachFile(session.n, f.name)}>
                  <X className="size-3" aria-hidden />
                </button>
              </span>
            ))}
          </div>
        )}
        <PromptInputTextarea
          id="input"
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && running && store.stop(session.n)}
          onPaste={(e) => e.clipboardData.files.length > 0 && (e.preventDefault(), void attach(e.clipboardData.files))}
          placeholder={t(disabled ? "composer.placeholderSetup" : "composer.placeholder")}
          aria-label={t("composer.inputLabel")}
          disabled={disabled}
        />
        <PromptInputFooter>
          <PromptInputTools className="min-w-0 flex-1">
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => (void attach(e.target.files), (e.target.value = ""))} />
            <Tip label={t("attach.add")} side="top">
              <Button id="attach" type="button" variant="ghost" size="icon-xs" className="rounded-full text-foreground-2" aria-label={t("attach.add")} disabled={disabled} onClick={() => fileRef.current?.click()}>
                <Plus aria-hidden />
              </Button>
            </Tip>
            <ModelMenu settings={settings} onOpenSettings={onOpenSettings} />
            <PermissionMenu session={session} settings={settings} />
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
      {error && <p role="alert" className="mt-1 text-[11px] text-destructive">{error}</p>}
      <p className="mt-1.5 text-center text-[11px] text-muted-foreground">{t("composer.disclaimer")} {t("composer.goalHint")}</p>
    </footer>
  )
}
