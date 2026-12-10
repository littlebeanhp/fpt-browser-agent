// One session's agent: its conversation, its tabs, and the plan → act → observe loop.
import * as B from "@/browser"
import { t } from "@/shared/i18n"
import { endpointProblem, providerById } from "@/shared/providers"
import type { Settings } from "@/shared/settings"
import { closeDanglingCalls, forgetOldImages, toApiMessages, type Entry } from "@/agent/history"
import { chatCompletion, parseArgs } from "@/agent/llm-client"
import { redactUrlsIn, wrapUntrusted } from "@/agent/security"
import type { ConfirmRequest, ToolContext } from "@/agent/guard"
import { SessionTabs, type GroupColor } from "@/agent/session-tabs"
import { goalContinue, goalNotice, LAST_STEP_NOTICE, stepBudget, systemPrompt } from "@/agent/system-prompt"
import { runToolCall, TOOL_TIMEOUT_MS } from "@/agent/tool-call"
import { RENDER_UI, toolsFor } from "@/agent/tool-schemas"
import { addUsage, RunEmitter, tokenUsage, type AgentEvent, type RunEnd, type TokenUsage } from "@/agent/agui"
import { judgeGoal } from "@/agent/goal"
import { parseUiSpec } from "@/shared/ui-spec"
import { recordUsage } from "@/shared/usage"
import { MetricsRecorder } from "@/agent/run-metrics"
import { attachmentNotice, type Attachment } from "@/agent/attachments"

const SHOWN = "Shown to the user."

export type { AgentEvent }

export interface AgentOptions {
  getSettings: () => Promise<Settings>
  onEvent: (ev: AgentEvent) => void
  label?: string
  color?: GroupColor
  isTabTaken?: (tabId: number) => boolean
  /** Ask the user to approve a risky action. Must reject (or resolve false) when `signal` aborts. */
  confirm?: (req: ConfirmRequest, signal: AbortSignal) => Promise<boolean>
  /** Ask the user to do a step by hand and wait until they say they are done. */
  handoff?: (message: string, signal: AbortSignal) => Promise<void>
}

interface Env {
  settings: Settings
  signal: AbortSignal
  run: RunEmitter
  total: TokenUsage
  tools: ReturnType<typeof toolsFor>
  ctx: ToolContext
  hide: (text: string) => string
  metrics: MetricsRecorder
}

export class Agent {
  readonly tabs: SessionTabs
  /** AG-UI thread: one per session, across its runs. */
  readonly threadId = crypto.randomUUID()
  private entries: Entry[] = []
  /** Files the user attached in this conversation (memory only). */
  private files: Attachment[] = []
  private controller: AbortController | undefined
  private seq = 0
  running = false

  constructor(private readonly opts: AgentOptions) {
    this.tabs = new SessionTabs(opts.label ?? "Agent", opts.color ?? "blue", opts.isTabTaken)
  }

  reset() {
    this.entries = []
    this.files = []
  }

  /** The conversation as the model sees it, for saving. */
  get history(): readonly Entry[] {
    return this.entries
  }

  /** Continue a saved conversation (before the first run). */
  restore(entries: Entry[]) {
    if (!this.running) this.entries = entries
  }

  stop() {
    this.controller?.abort(new DOMException("stopped", "AbortError"))
  }

  /** Stops the session and releases its tabs (debugger + overlay). */
  async dispose() {
    this.stop()
    await this.tabs.release()
  }

  /** `goal`: keep going, turn after turn, until it is reached (the /goal mode). */
  async run(task: string, goal?: string, attached: Attachment[] = []): Promise<void> {
    if (this.running) return
    this.running = true
    const controller = (this.controller = new AbortController())
    const signal = controller.signal
    const run = new RunEmitter(this.threadId, this.opts.onEvent)
    const total: TokenUsage = { inputTokens: 0, outputTokens: 0 }
    const metrics = new MetricsRecorder()
    let end: RunEnd | undefined
    let error: string | undefined
    run.started()
    try {
      const settings = await this.opts.getSettings()
      if (!settings.model || !settings.endpoint) throw new Error(t("agent.noModel"))
      if (!settings.apiKey && providerById(settings.provider)?.keyRequired !== false) {
        throw new Error(t("agent.noKey"))
      }
      const bad = endpointProblem(settings.endpoint)
      if (bad) throw new Error(t("agent.badEndpoint", { problem: bad }))

      const tab = await this.tabs.acquire()
      // Rebuilt every turn: vision / auto-screenshot may have changed in ⚙ since the conversation began.
      const system = { kind: "system" as const, content: systemPrompt(settings) }
      if (this.entries[0]?.kind === "system") this.entries[0] = system
      else this.entries.unshift(system)
      // The tab's title and URL are set by the page: never part of the user's own words.
      const hide = (text: string) => (settings.redactUrls ? redactUrlsIn(text) : text)
      const context = wrapUntrusted(hide(`Current tab: id=${tab.id} "${tab.title ?? ""}" ${tab.url ?? ""}`))
      this.files.push(...attached)
      const files = this.files
      const ctx: ToolContext = {
        settings,
        attachments: () => files,
        runStart: Date.now(),
        confirm: (req) => (this.opts.confirm ? this.opts.confirm(req, signal) : Promise.resolve(false)),
        handoff: (message) => (this.opts.handoff ? this.opts.handoff(message, signal) : Promise.reject(new Error("handoff is not available."))),
      }
      const notice = attachmentNotice(attached)
      this.entries.push({ kind: "user", content: `${task}${notice ? `\n\n${notice}` : ""}\n\n${context}\n${stepBudget(settings.maxSteps)}${goal ? `\n${goalNotice(goal)}` : ""}` })
      if (goal) run.goal({ state: "started", turn: 1, goal })
      B.configureStopButton(settings.stopButton ? { stop: t("overlay.stop"), confirm: t("overlay.stopConfirm"), stopped: t("overlay.stopped") } : undefined)
      await B.showOverlay(tab.id!)
      const tools = toolsFor({ ...settings, attachments: files.length > 0 })

      const env: Env = { settings, signal, run, total, tools, ctx, hide, metrics }
      for (let turn = 1; ; turn++) {
        const outcome = await this.turn(env, goal ? turn : undefined)
        if (!goal) {
          end = outcome === "answer" ? { reason: "answer" } : { reason: "step_limit", maxSteps: settings.maxSteps }
          break
        }
        let verdict
        try {
          verdict = await judgeGoal({ settings, goal, entries: this.entries, signal })
        } catch (e) {
          if (signal.aborted) throw e
          run.goal({ state: "judge_failed", turn, reason: String((e as Error)?.message ?? e).slice(0, 200) })
          end = { reason: "answer" }
          break
        }
        if (verdict.state !== "continue") {
          run.goal({ state: verdict.state, turn, reason: verdict.reason })
          end = { reason: "answer" }
          break
        }
        if (turn >= settings.goalMaxTurns) {
          run.goal({ state: "limit", turn, max: settings.goalMaxTurns })
          end = { reason: "step_limit", maxSteps: settings.maxSteps }
          break
        }
        run.goal({ state: "continue", turn, reason: verdict.reason })
        this.entries.push({ kind: "user", content: goalContinue(goal, verdict.reason, settings.maxSteps) })
      }
    } catch (e) {
      if (signal.aborted) end = { reason: "stopped" }
      else error = String((e as Error)?.message ?? e)
    } finally {
      // Stopped mid-turn: answer the unfinished tool calls so the next request stays valid.
      closeDanglingCalls(this.entries)
      this.running = false
      this.controller = undefined
      // Only this session's tabs: other sessions may be working in parallel.
      await this.tabs.release()
      // The run's last event comes after the tabs are free, so the panel never sees "done" too early.
      run.metrics(metrics.snapshot())
      if (error !== undefined) run.error(error)
      else run.finished(end ?? { reason: "answer" }, total)
    }
  }

  /** One turn: up to maxSteps LLM round trips, ending in an answer (no more tool calls) or the step limit. */
  private async turn(env: Env, goalTurn?: number): Promise<"answer" | "step_limit"> {
    const { settings, signal, run, total, tools, ctx, hide, metrics } = env
    for (let step = 1; step <= settings.maxSteps; step++) {
      signal.throwIfAborted()
      run.stepStarted({ step, maxSteps: settings.maxSteps, turn: goalTurn })
      const messages = toApiMessages(this.entries)
      if (step === settings.maxSteps) messages.push({ role: "user", content: LAST_STEP_NOTICE })
      const t0 = Date.now()
      const reply = await chatCompletion({ ...settings, messages, tools, signal })
      const usage = tokenUsage(reply.usage)
      addUsage(total, usage)
      metrics.step(Date.now() - t0, usage)
      void recordUsage(settings.model, usage?.inputTokens, usage?.outputTokens).catch(() => {})
      run.stepFinished(step, usage)
      this.entries.push({ kind: "assistant", content: reply.content, toolCalls: reply.toolCalls })

      const calls = reply.toolCalls.map((call) => {
        const args = parseArgs(call.function.arguments)
        const ui = call.function.name === RENDER_UI ? (typeof args === "string" ? args : parseUiSpec(args)) : undefined
        return { call, args, ui }
      })
      // The answer: no tool calls, or only valid render_ui calls (shown with it, no extra LLM round trip).
      const final = calls.every((c) => c.ui !== undefined && typeof c.ui !== "string")
      const messageId = reply.content ? run.text(reply.content, final) : undefined

      let image: B.Shot | undefined
      for (const { call, args, ui } of calls) {
        signal.throwIfAborted()
        const id = `t${++this.seq}`
        run.toolCall(id, call.function.name, typeof args === "string" ? {} : args, messageId)
        if (ui !== undefined) {
          const ok = typeof ui !== "string"
          run.toolResult(id, ok, ok ? SHOWN : ui)
          this.entries.push({ kind: "tool", callId: call.id, text: ok ? SHOWN : ui, untrusted: false, error: !ok })
          continue
        }
        const note = metrics.call(call.function.name, args)
        const started = Date.now()
        try {
          if (typeof args === "string") throw new Error(args)
          const result = await runToolCall(this.tabs, call.function.name, args, settings, signal, ctx)
          metrics.result(call.function.name, args, Date.now() - started, true)
          result.text = hide(result.text) + (note ? `\n${note}` : "")
          run.toolResult(id, true, result.text, result.image)
          if (result.image) image = result.image
          this.entries.push({ kind: "tool", callId: call.id, text: result.text, untrusted: !!result.untrusted, error: false })
        } catch (e) {
          if (signal.aborted) throw e
          metrics.result(call.function.name, args, Date.now() - started, false)
          const err = e as Error & { untrusted?: boolean }
          const text = hide(err?.name === "TimeoutError" ? `tool did not respond within ${TOOL_TIMEOUT_MS / 1000}s` : String(err?.message ?? e)) + (note ? `\n${note}` : "")
          run.toolResult(id, false, text)
          this.entries.push({ kind: "tool", callId: call.id, text, untrusted: !!err?.untrusted, error: true })
        }
      }
      if (final) return "answer"
      if (image && settings.vision) {
        this.entries.push({ kind: "screenshot", image })
        forgetOldImages(this.entries)
      }
    }
    return "step_limit"
  }
}
