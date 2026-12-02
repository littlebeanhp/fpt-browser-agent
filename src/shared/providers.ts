// LLM providers: all speak the OpenAI-compatible chat/completions API.

export type ProviderId = "token-factory" | "mkp" | "openrouter" | "custom"

export interface Provider {
  id: ProviderId
  label: string
  /** chat/completions URL; empty for Custom (the user types it). */
  url: string
  /** Model to preselect when the provider lists it. */
  preferred?: string
  /** Validates the key when /models does not (OpenRouter lists models for anyone). */
  keyCheckUrl?: string
  /** Only list models whose metadata says they support tools (OpenRouter's metadata is reliable). */
  toolsOnly?: boolean
  keyRequired: boolean
  keyPlaceholder: string
}

export const PROVIDERS: readonly Provider[] = [
  {
    id: "token-factory",
    label: "FPT AI Token Factory",
    url: "https://token-api.fpt.ai/v1/chat/completions",
    preferred: "Qwen3.8-27B",
    keyRequired: true,
    keyPlaceholder: "sk-…",
  },
  {
    id: "mkp",
    label: "FPT Cloud Marketplace (MKP)",
    url: "https://mkp-api.fptcloud.com/v1/chat/completions",
    preferred: "Qwen3.8-27B",
    keyRequired: true,
    keyPlaceholder: "sk-…",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    url: "https://openrouter.ai/api/v1/chat/completions",
    keyCheckUrl: "https://openrouter.ai/api/v1/key",
    toolsOnly: true,
    keyRequired: true,
    keyPlaceholder: "sk-or-v1-…",
  },
  { id: "custom", label: "Custom (OpenAI-compatible)", url: "", keyRequired: false, keyPlaceholder: "sk-… (tuỳ chọn)" },
]

export const providerById = (id: string | undefined): Provider | undefined => PROVIDERS.find((p) => p.id === id)

export const modelsUrl = (chatUrl: string): string => chatUrl.replace(/\/chat\/completions\/?$/, "/models")

/** "https://host/v1" or "https://host/v1/chat/completions" → the chat/completions URL. */
export function toChatUrl(raw: unknown): string {
  const s = String(raw ?? "").trim().replace(/\/+$/, "")
  if (!s) return ""
  return /\/chat\/completions$/.test(s) ? s : `${s}/chat/completions`
}

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"]

/** "" when the API key may be sent to this URL; otherwise why not. */
export function endpointProblem(url: string): string {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return "Endpoint không phải URL hợp lệ"
  }
  const local = LOCAL_HOSTS.includes(u.hostname)
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return "Endpoint phải dùng https:// (http chỉ cho localhost)"
  if (u.username || u.password) return "Không đặt thông tin đăng nhập trong URL endpoint"
  if (u.search || u.hash) return "Endpoint không được chứa ?query hoặc #hash"
  return ""
}

/** Provider-specific request headers. */
export function extraHeaders(url: string): Record<string, string> {
  // OpenRouter attribution: shows the app name in the user's OpenRouter activity.
  if (/^https:\/\/openrouter\.ai\//.test(url)) return { "X-Title": "FPT Browser Agent" }
  return {}
}

export function authHeaders(apiKey: string, endpoint: string): Record<string, string> {
  return { ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}), ...extraHeaders(endpoint) }
}
