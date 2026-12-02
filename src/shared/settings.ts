// Settings: stored in chrome.storage.local only. Each provider keeps its own key (keys[providerId]).
import { PROVIDERS, providerById, toChatUrl, type ProviderId } from "@/shared/providers"

export const DEFAULT_MAX_STEPS = 200
export const MIN_STEPS = 5
export const MAX_STEPS = 200

/** What is written to storage. */
export interface StoredSettings {
  provider: ProviderId
  customEndpoint: string
  keys: Record<string, string>
  model: string
  manualModel: boolean
  /** From /models metadata: false = text-only, undefined = unknown (trust the user's vision checkbox). */
  modelVision?: boolean
  vision: boolean
  autoScreenshot: boolean
  maxSteps: number
}

/** Stored settings resolved for use: the active endpoint and key filled in. */
export interface Settings extends StoredSettings {
  endpoint: string
  apiKey: string
}

const FALLBACK: StoredSettings = {
  provider: PROVIDERS[0].id,
  customEndpoint: "",
  keys: {},
  model: "Qwen3.8-27B",
  manualModel: false,
  vision: true,
  autoScreenshot: true,
  maxSteps: DEFAULT_MAX_STEPS,
}

// Optional public/config.js may change defaults, but never the API key.
let defaultsPromise: Promise<StoredSettings> | undefined
function loadDefaults(): Promise<StoredSettings> {
  defaultsPromise ??= import(/* @vite-ignore */ chrome.runtime.getURL("config.js"))
    .then((m: { DEFAULTS?: Record<string, unknown> }) => {
      const { apiKey: _ignored, keys: _keys, ...rest } = m.DEFAULTS ?? {}
      return { ...FALLBACK, ...rest } as StoredSettings
    })
    .catch(() => FALLBACK)
  return defaultsPromise
}

export function clampSteps(raw: unknown): number {
  const n = Math.round(Number(raw))
  return Number.isFinite(n) && n > 0 ? Math.max(MIN_STEPS, Math.min(MAX_STEPS, n)) : DEFAULT_MAX_STEPS
}

/** Stored + defaults; migrates the pre-provider format (keys by endpoint URL, a single apiKey). */
export function resolveSettings(stored: Record<string, unknown> | undefined, defaults: StoredSettings): Settings {
  const s = { ...defaults, ...(stored ?? {}) } as StoredSettings & { endpoint?: string; apiKey?: string }
  const keys: Record<string, string> = {}
  for (const [k, v] of Object.entries(s.keys ?? {})) keys[PROVIDERS.find((p) => p.url && p.url === k)?.id ?? k] = v
  if (stored && !stored.provider) {
    s.provider = PROVIDERS.find((p) => p.url && p.url === stored.endpoint)?.id ?? s.provider
    if (typeof stored.apiKey === "string" && keys[s.provider] === undefined) keys[s.provider] = stored.apiKey
  }
  const p = providerById(s.provider) ?? PROVIDERS[0]
  return {
    provider: p.id,
    customEndpoint: String(s.customEndpoint ?? ""),
    keys,
    model: String(s.model ?? ""),
    manualModel: !!s.manualModel,
    modelVision: typeof s.modelVision === "boolean" ? s.modelVision : undefined,
    vision: s.vision !== false,
    autoScreenshot: s.autoScreenshot !== false,
    maxSteps: clampSteps(s.maxSteps),
    endpoint: p.id === "custom" ? toChatUrl(s.customEndpoint) : p.url,
    apiKey: keys[p.id] ?? "",
  }
}

/** Settings as shown in ⚙ (the vision checkbox as the user set it). */
export async function getRawSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get("settings")
  return resolveSettings(settings as Record<string, unknown> | undefined, await loadDefaults())
}

/** Settings for the agent: text-only models never receive screenshots. */
export async function getSettings(): Promise<Settings> {
  const s = await getRawSettings()
  return { ...s, vision: s.vision && s.modelVision !== false }
}

export async function saveSettings(s: StoredSettings): Promise<void> {
  await chrome.storage.local.set({ settings: s })
}

export function isConfigured(s: Settings): boolean {
  const p = providerById(s.provider)
  return !!s.endpoint && !!s.model && (!!s.apiKey || p?.keyRequired === false)
}

export function onSettingsChanged(cb: () => void): () => void {
  const listener = (changes: Record<string, unknown>, area: string) => {
    if (area === "local" && "settings" in changes) cb()
  }
  chrome.storage.onChanged.addListener(listener)
  return () => chrome.storage.onChanged.removeListener(listener)
}
