// Execution performance of one run: latency (LLM vs tools), steps, tokens, duplicate actions and the overhead
// of recovering from failures. Sent to the panel at the end of the run; duplicates are also flagged to the model.

export interface RunMetrics {
  /** Wall time of the run, ms. */
  totalMs: number
  llmMs: number
  toolMs: number
  steps: number
  toolCalls: number
  failedCalls: number
  /** Calls identical (tool + arguments) to an earlier call of the run, page-changing actions only. */
  duplicates: number
  /** LLM steps spent right after a failed tool call (the cost of recovering). */
  recoverySteps: number
  inputTokens: number
  outputTokens: number
  /** Slowest tools: name → total ms. */
  slowest: { name: string; ms: number; calls: number }[]
}

/** Reads (and waits) legitimately repeat after a page change: only actions count as duplicates. */
const READS = new Set(["read_page", "get_text", "screenshot", "wait", "scroll", "downloads", "tabs", "render_ui", "network"])

export class MetricsRecorder {
  private start = Date.now()
  private llmMs = 0
  private steps = 0
  private failedCalls = 0
  private duplicates = 0
  private recoverySteps = 0
  private lastFailed = false
  private input = 0
  private output = 0
  private seen = new Map<string, { n: number; failed: boolean }>()
  private tools = new Map<string, { ms: number; calls: number }>()

  step(ms: number, usage?: { inputTokens?: number; outputTokens?: number }) {
    this.steps++
    this.llmMs += ms
    this.input += usage?.inputTokens ?? 0
    this.output += usage?.outputTokens ?? 0
    if (this.lastFailed) this.recoverySteps++
    this.lastFailed = false
  }

  /**
   * Records a tool call before it runs. Returns a note for the model when it repeats an earlier identical action
   * (it already failed, or it is the third time): the cheapest optimization is not doing the same thing again.
   */
  call(name: string, args: unknown): string | undefined {
    if (READS.has(name)) return undefined
    const key = `${name}:${JSON.stringify(args)}`
    const prev = this.seen.get(key)
    this.seen.set(key, { n: (prev?.n ?? 0) + 1, failed: prev?.failed ?? false })
    if (!prev) return undefined
    this.duplicates++
    if (prev.failed) return `[Note] This exact call already failed earlier in this request. Change approach instead of repeating it.`
    if (prev.n >= 2) return `[Note] This is call #${prev.n + 1} of exactly the same action in this request. If it is not making progress, change approach.`
    return undefined
  }

  result(name: string, args: unknown, ms: number, ok: boolean) {
    const t = this.tools.get(name) ?? { ms: 0, calls: 0 }
    this.tools.set(name, { ms: t.ms + ms, calls: t.calls + 1 })
    if (ok) return
    this.failedCalls++
    this.lastFailed = true
    const s = this.seen.get(`${name}:${JSON.stringify(args)}`)
    if (s) s.failed = true
  }

  snapshot(): RunMetrics {
    const tools = [...this.tools].map(([name, t]) => ({ name, ...t }))
    return {
      totalMs: Date.now() - this.start,
      llmMs: this.llmMs,
      toolMs: tools.reduce((a, t) => a + t.ms, 0),
      steps: this.steps,
      toolCalls: tools.reduce((a, t) => a + t.calls, 0),
      failedCalls: this.failedCalls,
      duplicates: this.duplicates,
      recoverySteps: this.recoverySteps,
      inputTokens: this.input,
      outputTokens: this.output,
      slowest: tools.sort((a, b) => b.ms - a.ms).slice(0, 3),
    }
  }
}
