// Pure reducer: agent events → the conversation a session shows.
import type { AgentEvent } from "../../agent/agent"
import { t, type Text } from "../../shared/i18n"
import type { Shot } from "../../browser/screenshot"

export type StepStatus = "running" | "ok" | "fail"

export type Step =
  | { kind: "tool"; id: string; name: string; args: Record<string, unknown>; status: StepStatus; text?: string; image?: Shot }
  | { kind: "note"; id: string; text: string }

export type Item =
  | { kind: "user" | "assistant" | "error"; id: string; text: string }
  | { kind: "notice"; id: string; text: Text }
  | { kind: "activity"; id: string; steps: Step[]; done: boolean }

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
}

let uid = 0
const nextId = () => `i${++uid}`

export function emptySession(n: number, color: string): SessionView {
  return { n, color, items: [], running: false, phase: "idle", step: 0, maxSteps: 0, usage: { prompt: 0, completion: 0 } }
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

export function addUserMessage(s: SessionView, text: string): SessionView {
  return { ...s, items: [...closeActivity(s.items), { kind: "user", id: nextId(), text }], running: true, phase: "thinking", step: 0 }
}

export function reduce(s: SessionView, ev: AgentEvent): SessionView {
  switch (ev.type) {
    case "thinking":
      return { ...s, running: true, phase: "thinking", step: ev.step, maxSteps: ev.maxSteps }
    case "note":
      return { ...s, items: withActivity(s.items, (steps) => [...steps, { kind: "note", id: nextId(), text: ev.text }]) }
    case "answer":
      return { ...s, items: [...closeActivity(s.items), { kind: "assistant", id: nextId(), text: ev.text }] }
    case "error":
      return { ...s, items: [...closeActivity(s.items), { kind: "error", id: nextId(), text: ev.text }] }
    case "stopped":
      return { ...s, items: [...closeActivity(s.items), { kind: "notice", id: nextId(), text: () => t("notice.stopped") }] }
    case "limit":
      return {
        ...s,
        items: [...closeActivity(s.items), { kind: "notice", id: nextId(), text: () => t("notice.limit", { n: ev.maxSteps }) }],
      }
    case "usage":
      return {
        ...s,
        usage: { prompt: s.usage.prompt + (ev.usage.prompt_tokens ?? 0), completion: s.usage.completion + (ev.usage.completion_tokens ?? 0) },
      }
    case "tool":
      return {
        ...s,
        phase: "acting",
        items: withActivity(s.items, (steps) => [...steps, { kind: "tool", id: ev.id, name: ev.name, args: ev.args, status: "running" }]),
      }
    case "tool-done":
      return {
        ...s,
        items: withActivity(s.items, (steps) =>
          steps.map((st) =>
            st.kind === "tool" && st.id === ev.id ? { ...st, status: ev.ok ? "ok" : "fail", text: ev.text, image: ev.image } : st,
          ),
        ),
      }
    case "idle":
      return { ...s, items: closeActivity(s.items), running: false, phase: "idle" }
  }
}
