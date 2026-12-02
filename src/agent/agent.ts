// One session's agent: its conversation, its tabs, and the plan → act → observe loop.
import * as B from "@/browser"
import { t } from "@/shared/i18n"
import { endpointProblem, providerById } from "@/shared/providers"
import type { Settings } from "@/shared/settings"
import { closeDanglingCalls, forgetOldImages, toApiMessages, type Entry } from "@/agent/history"
import { chatCompletion, parseArgs } from "@/agent/llm-client"
import { wrapUntrusted } from "@/agent/security"
import { SessionTabs, type GroupColor } from "@/agent/session-tabs"
import { LAST_STEP_NOTICE, stepBudget, systemPrompt } from "@/agent/system-prompt"
import { executeTool, type ToolResult } from "@/agent/tool-executor"
import { ACTIONS, RENDER_UI, toolsFor } from "@/agent/tool-schemas"
import { addUsage, RunEmitter, tokenUsage, type AgentEvent, type RunEnd, type TokenUsage } from "@/agent/agui"
import { parseUiSpec } from "@/shared/ui-spec"

const TOOL_TIMEOUT_MS = 45_000
/** After a cancel, how long to wait for the cancelled tool to notice before moving on. */
const SETTLE_MS = 3_000
const SHOWN = "Shown to the user."

export type { AgentEvent }

export interface AgentOptions {
  getSettings: () => Promise<Settings>
  onEvent: (ev: AgentEvent) => void
  label?: string
  color?: GroupColor
  isTabTaken?: (tabId: number) => boolean
}

/** Actions followed by a load wait and an automatic screenshot ("tabs list" only reads). */
const changesPage = (name: string, args: Record<string, unknown>) => ACTIONS.has(name) && !(name === "tabs" && args.action === "list")

export class Agent {
  readonly tabs: SessionTabs
  /** AG-UI thread: one per session, across its runs. */
  readonly threadId = crypto.randomUUID()
  private entries: Entry[] = []
  private controller: AbortController | undefined
  private seq = 0
  running = false

  constructor(private readonly opts: AgentOptions) {
    this.tabs = new SessionTabs(opts.label ?? "Agent", opts.color ?? "orange", opts.isTabTaken)
  }

  reset() {
    this.entries = []
  }

  stop() {
    this.controller?.abort(new DOMException("stopped", "AbortError"))
  }

  /** Stops the session and releases its tabs (debugger + overlay). */
  async dispose() {
    this.stop()
    await this.tabs.release()
  }

  async run(task: string): Promise<void> {
    if (this.running) return
    this.running = true
    const controller = (this.controller = new AbortController())
    const signal = controller.signal
    const run = new RunEmitter(this.threadId, this.opts.onEvent)
    const total: TokenUsage = { inputTokens: 0, outputTokens: 0 }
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
      const context = wrapUntrusted(`Current tab: id=${tab.id} "${tab.title ?? ""}" ${tab.url ?? ""}`)
      this.entries.push({ kind: "user", content: `${task}\n\n${context}\n${stepBudget(settings.maxSteps)}` })
      await B.showOverlay(tab.id!)
      const tools = toolsFor(settings.vision)

      for (let step = 1; step <= settings.maxSteps; step++) {
        signal.throwIfAborted()
        run.stepStarted({ step, maxSteps: settings.maxSteps })
        const messages = toApiMessages(this.entries)
        if (step === settings.maxSteps) messages.push({ role: "user", content: LAST_STEP_NOTICE })
        const reply = await chatCompletion({ ...settings, messages, tools, signal })
        const usage = tokenUsage(reply.usage)
        addUsage(total, usage)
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
          try {
            if (typeof args === "string") throw new Error(args)
            const result = await this.exec(call.function.name, args, settings, signal)
            run.toolResult(id, true, result.text, result.image)
            if (result.image) image = result.image
            this.entries.push({ kind: "tool", callId: call.id, text: result.text, untrusted: !!result.untrusted, error: false })
          } catch (e) {
            if (signal.aborted) throw e
            const err = e as Error & { untrusted?: boolean }
            const text = err?.name === "TimeoutError" ? `tool did not respond within ${TOOL_TIMEOUT_MS / 1000}s` : String(err?.message ?? e)
            run.toolResult(id, false, text)
            this.entries.push({ kind: "tool", callId: call.id, text, untrusted: !!err?.untrusted, error: true })
          }
        }
        if (final) {
          end = { reason: "answer" }
          return
        }
        if (image && settings.vision) {
          this.entries.push({ kind: "screenshot", image })
          forgetOldImages(this.entries)
        }
      }
      end = { reason: "step_limit", maxSteps: settings.maxSteps }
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
      if (error !== undefined) run.error(error)
      else run.finished(end ?? { reason: "answer" }, total)
    }
  }

  /**
   * One tool call, cancelled by Stop or after TOOL_TIMEOUT_MS. The call's signal stays bound to its tabs
   * until the call has really finished: every CDP command and pause checks it, so a cancelled tool stops
   * sending input instead of running on next to the following one.
   */
  private async exec(name: string, args: Record<string, unknown>, settings: Settings, runSignal: AbortSignal): Promise<ToolResult> {
    const signal = AbortSignal.any([runSignal, AbortSignal.timeout(TOOL_TIMEOUT_MS)])
    const bound = new Set<number>()
    const bind = (id: number) => {
      bound.add(id)
      B.bindSignal(id, signal)
    }
    const run = async () => {
      const tabId = name === "tabs" ? (this.tabs.tabId ?? -1) : await this.tabs.current()
      if (tabId >= 0) bind(tabId)
      const result = await executeTool(this.tabs, tabId, name, args)
      if (changesPage(name, args) && this.tabs.tabId !== undefined) {
        const now = this.tabs.tabId
        bind(now)
        await B.pause(now, 400)
        await B.waitForLoad(now, 8000)
        if (now !== tabId) await B.showOverlay(now)
        if (settings.vision && settings.autoScreenshot) result.image = await B.screenshot(now).catch(() => undefined)
      }
      return result
    }
    const task = run()
    try {
      // A hung browser API must not hang the loop: give up when the signal fires.
      return await Promise.race([
        task,
        new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
      ])
    } finally {
      await Promise.race([task.catch(() => {}), B.sleep(SETTLE_MS)])
      for (const id of bound) B.bindSignal(id, undefined)
    }
  }
}
