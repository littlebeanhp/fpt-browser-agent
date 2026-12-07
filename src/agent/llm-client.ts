// One chat/completions round trip, with retries on 429/5xx and normalisation of provider quirks.
import { sleep } from "@/shared/async"
import { authHeaders } from "@/shared/providers"
import type { ApiMessage, ToolCall } from "@/agent/history"
import { t } from "@/shared/i18n"

const LLM_TIMEOUT_MS = 180_000
const MAX_ATTEMPTS = 3

export interface Usage {
  prompt_tokens?: number
  completion_tokens?: number
}

export interface AssistantReply {
  content: string
  toolCalls: ToolCall[]
  usage?: Usage
}

interface RawMessage {
  content?: unknown
  tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[]
}

let callSeq = 0

/** Text content may come as a string or as an array of parts; tool call ids/arguments may be missing. */
export function normalizeReply(msg: RawMessage): Omit<AssistantReply, "usage"> {
  const c = msg.content
  const content = (
    typeof c === "string"
      ? c
      : Array.isArray(c)
        ? c.map((p) => (typeof p === "string" ? p : p?.type === "text" ? String(p.text ?? "") : "")).join("")
        : ""
  ).trim()
  const toolCalls: ToolCall[] = (msg.tool_calls ?? [])
    .filter((t) => t?.function?.name)
    .map((t) => {
      const args = t.function!.arguments
      return {
        id: t.id || `call_${Date.now().toString(36)}_${++callSeq}`,
        type: "function",
        function: { name: t.function!.name!, arguments: typeof args === "string" ? args : JSON.stringify(args ?? {}) },
      }
    })
  return { content, toolCalls }
}

/** Tool arguments as an object, or why they can't be used (e.g. JSON cut off at max_tokens). */
export function parseArgs(raw: string): Record<string, unknown> | string {
  if (!raw.trim()) return {}
  try {
    const v = JSON.parse(raw)
    return v && typeof v === "object" && !Array.isArray(v) ? v : "arguments must be a JSON object"
  } catch {
    return `arguments are not valid JSON (possibly cut off): ${raw.slice(0, 200)}`
  }
}

export interface ChatRequest {
  endpoint: string
  apiKey: string
  model: string
  messages: ApiMessage[]
  /** Omit (or empty) for a plain text completion, e.g. the goal check. */
  tools?: object[]
  maxTokens?: number
  signal: AbortSignal
}

export async function chatCompletion(req: ChatRequest): Promise<AssistantReply> {
  const body = JSON.stringify({
    model: req.model,
    messages: req.messages,
    ...(req.tools?.length ? { tools: req.tools, tool_choice: "auto" } : {}),
    temperature: 0.2,
    max_tokens: req.maxTokens ?? 4096,
  })
  let lastErr: Error | undefined
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let res: Response
    try {
      res = await fetch(req.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders(req.apiKey, req.endpoint) },
        body,
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(LLM_TIMEOUT_MS)]),
      })
    } catch (e) {
      if (req.signal.aborted) throw e
      if ((e as Error)?.name !== "TimeoutError") throw new Error(t("llm.network", { error: String((e as Error)?.message ?? e) }))
      lastErr = new Error(t("llm.timeout", { s: LLM_TIMEOUT_MS / 1000 }))
      continue
    }
    if (res.ok) {
      const json = await res.json().catch(() => undefined)
      const msg = json?.choices?.[0]?.message
      if (!msg) throw new Error(t("llm.badReply", { body: JSON.stringify(json ?? null).slice(0, 300) }))
      return { ...normalizeReply(msg), usage: json.usage }
    }
    const text = await res.text().catch(() => "")
    lastErr = new Error(`LLM HTTP ${res.status}: ${text.slice(0, 400)}`)
    if (res.status !== 429 && res.status < 500) throw lastErr
    if (attempt < MAX_ATTEMPTS - 1) await sleep(2000 * 1.7 ** attempt, req.signal)
  }
  throw lastErr ?? new Error(t("llm.unknown"))
}
