// Pure reducer: AG-UI events from the agent → the conversation a session shows.
import { EventType, GOAL_EVENT, METRICS_EVENT, imageOf, textOf as resultText, type AgentEvent, type GoalValue, type ResultMeta, type RunEnd, type StepMeta, type TextMeta, type TokenUsage, type RunMetrics } from "@/agent/agui"
import type { PermissionLevel } from "@/shared/permission"
import type { Attachment } from "@/agent/attachments"
import { RENDER_UI } from "@/agent/tool-schemas"
import { parseUiSpec, type UiSpec } from "@/shared/ui-spec"
import { t, type Text } from "@/shared/i18n"
import type { ConfirmRequest } from "@/agent/guard"
import type { Shot } from "@/browser/screenshot"

export type StepStatus = "running" | "ok" | "fail"

export type Step =
  | { kind: "tool"; id: string; name: string; args: Record<string, unknown>; status: StepStatus; text?: string; image?: Shot }
  | { kind: "note"; id: string; text: string }

export type Item =
  | { kind: "user" | "assistant" | "error"; id: string; text: string }
  | { kind: "notice"; id: string; text: Text }
  | { kind: "activity"; id: string; steps: Step[]; done: boolean }
  | { kind: "ui"; id: string; spec: UiSpec }

/** What the agent is waiting for the user to answer: approve a risky action, or finish a step by hand. */
export type Pending =
  | ({ kind: "confirm" } & ConfirmRequest)
  | { kind: "handoff"; message: string }

export type Phase = "idle" | "thinking" | "acting"

export interface SessionView {
  n: number
  color: string
  items: Item[]
  running: boolean
  phase: Phase
  step: number
  maxSteps: number
  usage: { prompt: number; completion: number }
  tab?: { id: number; title: string; url: string }
  pending?: Pending
  /** /goal in progress: the goal and which turn the agent is on. */
  goal?: string
  turn: number
  /** Permission level chosen in the composer; undefined = the ⚙ default. */
  permission?: PermissionLevel
  /** Files attached for the next request (+ button). */
  attachments: Attachment[]
  /** Execution performance of the last run. */
  metrics?: RunMetrics
  /** Tool calls whose arguments are still arriving, by AG-UI toolCallId. */
  calls: Record<string, { name: string; args: string }>
}

let uid = 0
const nextId = () => `i${++uid}`

export function emptySession(n: number, color: string): SessionView {
  return { n, color, items: [], running: false, phase: "idle", step: 0, maxSteps: 0, turn: 0, usage: { prompt: 0, completion: 0 }, attachments: [], calls: {} }
}

/** The open activity group of the current turn (created on demand). */
function withActivity(items: Item[], update: (steps: Step[]) => Step[]): Item[] {
  const last = items.at(-1)
  if (last?.kind === "activity" && !last.done) return [...items.slice(0, -1), { ...last, steps: update(last.steps) }]
  return [...items, { kind: "activity", id: nextId(), steps: update([]), done: false }]
}

/** Ends the turn's activity; a step still running (stopped, timed out) is marked as such. */
function closeActivity(items: Item[]): Item[] {
  const last = items.at(-1)
  if (last?.kind !== "activity" || last.done) return items
  const steps = last.steps.map((st): Step => (st.kind === "tool" && st.status === "running" ? { ...st, status: "fail", text: t("step.stopped") } : st))
  return [...items.slice(0, -1), { ...last, steps, done: true }]
}

export function addUserMessage(s: SessionView, text: string, goal?: string): SessionView {
  return { ...s, goal, turn: goal ? 1 : 0, items: [...closeActivity(s.items), { kind: "user", id: nextId(), text }], running: true, phase: "thinking", step: 0 }
}

/** The notice a /goal progress event shows in the conversation. */
function goalNotice(g: GoalValue): Text {
  const reason = g.reason ?? ""
  switch (g.state) {
    case "started": return () => t("goal.started", { goal: g.goal ?? "" })
    case "continue": return () => t("goal.continue", { turn: g.turn, reason })
    case "met": return () => t("goal.met", { reason })
    case "blocked": return () => t("goal.blocked", { reason })
    case "limit": return () => t("goal.limit", { n: g.max ?? g.turn })
    case "judge_failed": return () => t("goal.judgeFailed", { reason })
  }
}

/** Arguments of a tool call as the stream delivered them (AG-UI sends them as JSON text). */
function argsOf(json: string): Record<string, unknown> {
  try {
    const v = JSON.parse(json || "{}")
    return v && typeof v === "object" && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

const setStep = (s: SessionView, id: string, f: (st: Step) => Step): SessionView => ({
  ...s,
  items: s.items.map((it) => (it.kind === "activity" ? { ...it, steps: it.steps.map((st) => (st.id === id ? f(st) : st)) } : it)),
})

/** One AG-UI event → the session view. Text and tool arguments may arrive in several deltas. */
export function reduce(s: SessionView, ev: AgentEvent): SessionView {
  switch (ev.type) {
    case EventType.RUN_STARTED:
      return { ...s, running: true, phase: "thinking", calls: {} }
    case EventType.STEP_STARTED: {
      const m = ev.metadata as StepMeta | undefined
      return { ...s, running: true, phase: "thinking", step: m?.step ?? s.step + 1, maxSteps: m?.maxSteps ?? s.maxSteps, turn: m?.turn ?? s.turn }
    }
    case EventType.STEP_FINISHED: {
      const u = (ev.metadata as { usage?: TokenUsage } | undefined)?.usage
      if (!u) return s
      return { ...s, usage: { prompt: s.usage.prompt + (u.inputTokens ?? 0), completion: s.usage.completion + (u.outputTokens ?? 0) } }
    }
    case EventType.TEXT_MESSAGE_START:
      if ((ev.metadata as TextMeta | undefined)?.final) {
        return { ...s, items: [...closeActivity(s.items), { kind: "assistant", id: ev.messageId, text: "" }] }
      }
      return { ...s, items: withActivity(s.items, (steps) => [...steps, { kind: "note", id: ev.messageId, text: "" }]) }
    case EventType.TEXT_MESSAGE_CONTENT: {
      const add = <T extends { id: string; text: string }>(x: T): T => (x.id === ev.messageId ? { ...x, text: x.text + ev.delta } : x)
      const items = s.items.map((it) => (it.kind === "assistant" ? add(it) : it))
      return setStep({ ...s, items }, ev.messageId, (st) => (st.kind === "note" ? add(st) : st))
    }
    case EventType.TOOL_CALL_START:
      return { ...s, calls: { ...s.calls, [ev.toolCallId]: { name: ev.toolCallName, args: "" } } }
    case EventType.TOOL_CALL_ARGS: {
      const c = s.calls[ev.toolCallId]
      return c ? { ...s, calls: { ...s.calls, [ev.toolCallId]: { ...c, args: c.args + ev.delta } } } : s
    }
    case EventType.TOOL_CALL_END: {
      const c = s.calls[ev.toolCallId]
      if (!c || c.name === RENDER_UI) return s // shown once its result says it was accepted
      const step: Step = { kind: "tool", id: ev.toolCallId, name: c.name, args: argsOf(c.args), status: "running" }
      return { ...s, phase: "acting", items: withActivity(s.items, (steps) => [...steps, step]) }
    }
    case EventType.TOOL_CALL_RESULT: {
      const c = s.calls[ev.toolCallId]
      const { [ev.toolCallId]: _, ...calls } = s.calls
      const ok = !!(ev.metadata as ResultMeta | undefined)?.ok
      const text = resultText(ev)
      if (c?.name === RENDER_UI) {
        // The panel checks the spec again itself: it is the last line before the user's screen.
        const spec = ok ? parseUiSpec(argsOf(c.args)) : text
        if (typeof spec !== "string") return { ...s, calls, items: [...closeActivity(s.items), { kind: "ui", id: ev.toolCallId, spec }] }
        const step: Step = { kind: "tool", id: ev.toolCallId, name: c.name, args: {}, status: "fail", text: spec }
        return { ...s, calls, items: withActivity(s.items, (steps) => [...steps, step]) }
      }
      return setStep({ ...s, calls }, ev.toolCallId, (st) =>
        st.kind === "tool" ? { ...st, status: ok ? "ok" : "fail", text, image: imageOf(ev) } : st,
      )
    }
    case EventType.CUSTOM: {
      if (ev.name === METRICS_EVENT) return { ...s, metrics: ev.value as RunMetrics }
      if (ev.name !== GOAL_EVENT) return s
      const g = ev.value as GoalValue
      return { ...s, turn: g.turn, items: [...closeActivity(s.items), { kind: "notice", id: nextId(), text: goalNotice(g) }] }
    }
    case EventType.RUN_ERROR:
      return { ...s, goal: undefined, turn: 0, pending: undefined, items: [...closeActivity(s.items), { kind: "error", id: nextId(), text: ev.message }], running: false, phase: "idle", calls: {} }
    case EventType.RUN_FINISHED: {
      const end = ev.result as RunEnd | undefined
      const notice: Item[] =
        end?.reason === "stopped"
          ? [{ kind: "notice", id: nextId(), text: () => t("notice.stopped") }]
          : end?.reason === "step_limit"
            ? [{ kind: "notice", id: nextId(), text: () => t("notice.limit", { n: end.maxSteps }) }]
            : []
      return { ...s, goal: undefined, turn: 0, pending: undefined, items: [...closeActivity(s.items), ...notice], running: false, phase: "idle", calls: {} }
    }
    default:
      return s
  }
}
