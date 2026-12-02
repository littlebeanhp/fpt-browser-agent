// One session's agent: its conversation, its tabs, and the plan → act → observe loop.
import * as B from "@/browser"
import { t } from "@/shared/i18n"
import { endpointProblem, providerById } from "@/shared/providers"
import type { Settings } from "@/shared/settings"
import { closeDanglingCalls, forgetOldImages, toApiMessages, type Entry } from "@/agent/history"
import { chatCompletion, parseArgs, type Usage } from "@/agent/llm-client"
import { wrapUntrusted } from "@/agent/security"
import { SessionTabs, type GroupColor } from "@/agent/session-tabs"
import { LAST_STEP_NOTICE, stepBudget, systemPrompt } from "@/agent/system-prompt"
import { executeTool, type ToolResult } from "@/agent/tool-executor"
import { ACTIONS, toolsFor } from "@/agent/tool-schemas"

const TOOL_TIMEOUT_MS = 45_000
/** After a cancel, how long to wait for the cancelled tool to notice before moving on. */
const SETTLE_MS = 3_000

export type AgentEvent =
  | { type: "thinking"; step: number; maxSteps: number }
  | { type: "note" | "answer" | "error"; text: string }
  | { type: "tool"; id: string; name: string; args: Record<string, unknown> }
  | { type: "tool-done"; id: string; ok: boolean; text: string; image?: B.Shot }
  | { type: "usage"; usage: Usage }
  | { type: "limit"; maxSteps: number }
  | { type: "stopped" | "idle" }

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
  private entries: Entry[] = []
  private controller: AbortController | undefined
  private seq = 0
  running = false

  constructor(private readonly opts: AgentOptions) {
    this.tabs = new SessionTabs(opts.label ?? "Agent", opts.color ?? "orange", opts.isTabTaken)
  }

  private emit(ev: AgentEvent) {
    this.opts.onEvent(ev)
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
        this.emit({ type: "thinking", step, maxSteps: settings.maxSteps })
        const messages = toApiMessages(this.entries)
        if (step === settings.maxSteps) messages.push({ role: "user", content: LAST_STEP_NOTICE })
        const reply = await chatCompletion({ ...settings, messages, tools, signal })
        if (reply.usage) this.emit({ type: "usage", usage: reply.usage })
        this.entries.push({ kind: "assistant", content: reply.content, toolCalls: reply.toolCalls })
        if (reply.content) this.emit({ type: reply.toolCalls.length ? "note" : "answer", text: reply.content })
        if (!reply.toolCalls.length) return

        let image: B.Shot | undefined
        for (const call of reply.toolCalls) {
          signal.throwIfAborted()
          const args = parseArgs(call.function.arguments)
          const id = `t${++this.seq}`
          this.emit({ type: "tool", id, name: call.function.name, args: typeof args === "string" ? {} : args })
          try {
            if (typeof args === "string") throw new Error(args)
            const result = await this.exec(call.function.name, args, settings, signal)
            this.emit({ type: "tool-done", id, ok: true, text: result.text, image: result.image })
            if (result.image) image = result.image
            this.entries.push({ kind: "tool", callId: call.id, text: result.text, untrusted: !!result.untrusted, error: false })
          } catch (e) {
            if (signal.aborted) throw e
            const err = e as Error & { untrusted?: boolean }
            const text = err?.name === "TimeoutError" ? `tool did not respond within ${TOOL_TIMEOUT_MS / 1000}s` : String(err?.message ?? e)
            this.emit({ type: "tool-done", id, ok: false, text })
            this.entries.push({ kind: "tool", callId: call.id, text, untrusted: !!err?.untrusted, error: true })
          }
        }
        if (image && settings.vision) {
          this.entries.push({ kind: "screenshot", image })
          forgetOldImages(this.entries)
        }
      }
      this.emit({ type: "limit", maxSteps: settings.maxSteps })
    } catch (e) {
      if (signal.aborted) this.emit({ type: "stopped" })
      else this.emit({ type: "error", text: String((e as Error)?.message ?? e) })
    } finally {
      // Stopped mid-turn: answer the unfinished tool calls so the next request stays valid.
      closeDanglingCalls(this.entries)
      this.running = false
      this.controller = undefined
      // Only this session's tabs: other sessions may be working in parallel.
      await this.tabs.release()
      this.emit({ type: "idle" })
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
