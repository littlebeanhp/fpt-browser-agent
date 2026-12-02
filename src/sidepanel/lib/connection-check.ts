// "Check connection": validates the key and lists models (or tries a typed model ID) for one provider.
import { t, type Text } from "../../shared/i18n"
import { authHeaders, endpointProblem, modelsUrl, type Provider } from "../../shared/providers"

export interface ModelInfo {
  id: string
  /** Declares tool support (or says nothing about parameters at all). */
  tools: boolean
  /** From metadata: undefined when the provider does not say. */
  vision?: boolean
}

export interface CheckInput {
  provider: Provider
  endpoint: string
  apiKey: string
  /** Model ID typed by hand (Custom server without /models); "" = list mode. */
  manual: string
}

export type CheckResult =
  | { ok: true; models: ModelInfo[]; message: Text }
  | { ok: false; message: Text; needManual?: boolean }

const NOT_CHAT = /embed|rerank|tts|vits|e5-large|whisper|dall-e|moderation/i
const TIMEOUT_MS = 20_000

interface RawModel {
  id?: string
  supported_parameters?: string[]
  architecture?: { input_modalities?: string[] }
}

export function parseModels(data: RawModel[], toolsOnly = false): ModelInfo[] {
  return data
    .filter((m): m is RawModel & { id: string } => typeof m?.id === "string" && !NOT_CHAT.test(m.id))
    .map((m) => ({
      id: m.id,
      tools: !m.supported_parameters || m.supported_parameters.includes("tools"),
      vision: Array.isArray(m.architecture?.input_modalities) ? m.architecture.input_modalities.includes("image") : undefined,
    }))
    .filter((m) => !toolsOnly || m.tools)
}

async function detail(r: Response): Promise<string> {
  return (await r.text().catch(() => "")).slice(0, 160)
}

export async function checkConnection({ provider: p, endpoint, apiKey, manual }: CheckInput): Promise<CheckResult> {
  if (p.id === "custom") {
    const problem = () => (endpoint ? endpointProblem(endpoint) : t("conn.needEndpoint"))
    if (problem()) return { ok: false, message: problem }
  }
  // Every provider lists models without a key, so an empty key would "pass": require one where needed.
  if (p.keyRequired && !apiKey) return { ok: false, message: () => t("conn.needKey") }
  const headers = authHeaders(apiKey, endpoint)
  try {
    // 1. The key itself (OpenRouter's /models ignores keys; its /key endpoint doesn't).
    if (p.keyCheckUrl) {
      const r = await fetch(p.keyCheckUrl, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (r.status === 401 || r.status === 403) return { ok: false, message: () => t("conn.badKey") }
      if (!r.ok) return { ok: false, message: () => t("conn.keyHttp", { status: r.status }) }
    }
    if (manual) {
      // 2b. Server without /models: one tiny real request with the typed model ID.
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ model: manual, messages: [{ role: "user", content: "ping" }], max_tokens: 1 }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (r.status === 401 || r.status === 403) return { ok: false, message: () => t("conn.badKey") }
      if (!r.ok) return { ok: false, message: `HTTP ${r.status}: ${await detail(r)}` }
      return { ok: true, models: [], message: () => t("conn.okModel", { model: manual }) }
    }
    // 2a. The model list (also validates the key on FPT, which answers 401 to a bad key).
    const r = await fetch(modelsUrl(endpoint), { headers, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (r.status === 401 || r.status === 403) return { ok: false, message: () => t("conn.badKeyEndpoint") }
    if (!r.ok) {
      if (p.id === "custom") {
        return { ok: false, needManual: true, message: () => t("conn.noModelsEndpoint", { status: r.status }) }
      }
      return { ok: false, message: `HTTP ${r.status}` }
    }
    const json = await r.json().catch(() => ({}))
    if (!Array.isArray(json?.data)) return { ok: false, message: () => t("conn.badModels") }
    const models = parseModels(json.data, p.toolsOnly)
    if (!models.length) return { ok: false, message: () => t("conn.noToolModels") }
    return { ok: true, models, message: () => t("conn.okModels", { n: models.length }) }
  } catch (e) {
    const err = e as Error
    return { ok: false, message: err?.name === "TimeoutError" ? () => t("conn.timeout", { s: TIMEOUT_MS / 1000 }) : String(err?.message ?? e) }
  }
}

/** Saved model if the provider has it; else the provider's preferred, the first tool model, the first model. */
export function pickModel(models: ModelInfo[], keep: string | undefined, preferred: string | undefined): string {
  const ids = models.map((m) => m.id)
  return [keep, preferred, models.find((m) => m.tools)?.id, ids[0]].find((id) => id && ids.includes(id)) ?? ""
}
