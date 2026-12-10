// The agent speaks AG-UI (https://docs.ag-ui.com): one run = RUN_STARTED … RUN_FINISHED | RUN_ERROR, with
// steps, text messages and tool calls in between. Extension-specific details travel in `metadata`, which the
// protocol leaves open by key.
import {
  EventType,
  type CustomEvent,
  type RunErrorEvent,
  type RunFinishedEvent,
  type RunStartedEvent,
  type StepFinishedEvent,
  type StepStartedEvent,
  type TextMessageContentEvent,
  type TextMessageEndEvent,
  type TextMessageStartEvent,
  type TokenUsage,
  type ToolCallArgsEvent,
  type ToolCallEndEvent,
  type ToolCallResultEvent,
  type ToolCallStartEvent,
} from "@ag-ui/core"
import type { Shot } from "@/browser/screenshot"
import type { Usage } from "@/agent/llm-client"

export { EventType }
export type { TokenUsage }

export type AgentEvent =
  | RunStartedEvent
  | RunFinishedEvent
  | RunErrorEvent
  | StepStartedEvent
  | StepFinishedEvent
  | TextMessageStartEvent
  | TextMessageContentEvent
  | TextMessageEndEvent
  | ToolCallStartEvent
  | ToolCallArgsEvent
  | ToolCallEndEvent
  | ToolCallResultEvent
  | CustomEvent

/** Why a run ended without an error (RUN_FINISHED.result). */
export type RunEnd = { reason: "answer" } | { reason: "step_limit"; maxSteps: number } | { reason: "stopped" }

/** STEP_STARTED.metadata */
export interface StepMeta {
  step: number
  maxSteps: number
  /** /goal: which turn of the goal this step belongs to. */
  turn?: number
}

/** CUSTOM event "goal": the /goal loop's progress. */
export const GOAL_EVENT = "goal"
export type GoalState = "started" | "continue" | "met" | "blocked" | "limit" | "judge_failed"
export interface GoalValue {
  state: GoalState
  turn: number
  goal?: string
  reason?: string
  max?: number
}

/** CUSTOM event "metrics": the run's execution performance, sent just before RUN_FINISHED / RUN_ERROR. */
export const METRICS_EVENT = "metrics"
export type { RunMetrics } from "@/agent/run-metrics"

/** TEXT_MESSAGE_START.metadata: `final` = the answer (else a note between tool calls). */
export interface TextMeta {
  final: boolean
}

/** TOOL_CALL_RESULT.metadata */
export interface ResultMeta {
  ok: boolean
}

/** The screenshot a result carries, as an AG-UI image part (base64 data + size in metadata). */
export function imageOf(ev: ToolCallResultEvent): Shot | undefined {
  if (!Array.isArray(ev.content)) return undefined
  for (const part of ev.content) {
    if (part.type === "image" && part.source.type === "data") {
      const { width = 0, height = 0 } = (part.metadata ?? {}) as { width?: number; height?: number }
      return { dataUrl: `data:${part.source.mimeType};base64,${part.source.value}`, width, height }
    }
  }
  return undefined
}

/** Text of a result (string content, or its text parts). */
export function textOf(ev: ToolCallResultEvent): string {
  if (typeof ev.content === "string") return ev.content
  return ev.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n")
}

/** OpenAI-style usage → AG-UI TokenUsage. */
export const tokenUsage = (u?: Usage): TokenUsage | undefined =>
  u && { inputTokens: u.prompt_tokens ?? 0, outputTokens: u.completion_tokens ?? 0 }

export function addUsage(total: TokenUsage, u?: TokenUsage) {
  total.inputTokens = (total.inputTokens ?? 0) + (u?.inputTokens ?? 0)
  total.outputTokens = (total.outputTokens ?? 0) + (u?.outputTokens ?? 0)
}

const id = () => crypto.randomUUID()

/** Emits one run's events in protocol order; ids are generated here. */
export class RunEmitter {
  readonly runId = id()

  constructor(
    readonly threadId: string,
    private readonly send: (ev: AgentEvent) => void,
  ) {}

  private ev(e: AgentEvent) {
    this.send({ ...e, timestamp: Date.now() } as AgentEvent)
  }

  started() {
    this.ev({ type: EventType.RUN_STARTED, threadId: this.threadId, runId: this.runId })
  }

  stepStarted(meta: StepMeta) {
    this.ev({ type: EventType.STEP_STARTED, stepName: `step ${meta.step}`, metadata: meta })
  }

  stepFinished(step: number, usage?: TokenUsage) {
    this.ev({ type: EventType.STEP_FINISHED, stepName: `step ${step}`, metadata: usage ? { usage } : undefined })
  }

  /** A whole message as START, CONTENT, END (the LLM reply is not streamed). Returns its id. */
  text(content: string, final: boolean): string {
    const messageId = id()
    const metadata: TextMeta = { final }
    this.ev({ type: EventType.TEXT_MESSAGE_START, messageId, role: "assistant", metadata })
    this.ev({ type: EventType.TEXT_MESSAGE_CONTENT, messageId, delta: content })
    this.ev({ type: EventType.TEXT_MESSAGE_END, messageId })
    return messageId
  }

  toolCall(toolCallId: string, name: string, args: Record<string, unknown>, parentMessageId?: string) {
    this.ev({ type: EventType.TOOL_CALL_START, toolCallId, toolCallName: name, parentMessageId })
    this.ev({ type: EventType.TOOL_CALL_ARGS, toolCallId, delta: JSON.stringify(args) })
    this.ev({ type: EventType.TOOL_CALL_END, toolCallId })
  }

  toolResult(toolCallId: string, ok: boolean, text: string, image?: Shot) {
    const metadata: ResultMeta = { ok }
    const m = image?.dataUrl.match(/^data:(image\/[\w+.-]+);base64,(.*)$/)
    const content = m
      ? [
          { type: "text" as const, text },
          { type: "image" as const, source: { type: "data" as const, mimeType: m[1], value: m[2] }, metadata: { width: image!.width, height: image!.height } },
        ]
      : text
    this.ev({ type: EventType.TOOL_CALL_RESULT, messageId: id(), toolCallId, role: "tool", content, metadata })
  }

  finished(result: RunEnd, usage?: TokenUsage) {
    const outcome = result.reason === "stopped" ? { type: "cancelled" as const } : { type: "success" as const }
    this.ev({ type: EventType.RUN_FINISHED, threadId: this.threadId, runId: this.runId, outcome, result, usage: usage ? [usage] : undefined })
  }

  goal(value: GoalValue) {
    this.ev({ type: EventType.CUSTOM, name: GOAL_EVENT, value })
  }

  metrics(value: import("@/agent/run-metrics").RunMetrics) {
    this.ev({ type: EventType.CUSTOM, name: METRICS_EVENT, value })
  }

  error(message: string) {
    this.ev({ type: EventType.RUN_ERROR, message })
  }
}
