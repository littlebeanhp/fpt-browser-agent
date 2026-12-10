// Settings: stored in chrome.storage.local only. Each provider keeps its own key (keys[providerId]).
import { PROVIDERS, providerById, toChatUrl, type ProviderId } from "@/shared/providers"
import { isPermissionLevel, permissionOf, type PermissionLevel } from "@/shared/permission"

export const DEFAULT_MAX_STEPS = 200
export const MIN_STEPS = 5
export const MAX_STEPS = 200
export const DEFAULT_GOAL_TURNS = 20
export const MAX_GOAL_TURNS = 100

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
  /** /goal: how many maxSteps-long turns the agent may chain before it gives up. */
  goalMaxTurns: number
  /** Default permission level of a new session (the composer can change it per session). */
  permission: PermissionLevel
  /** Derived from permission (not turbo): kept for older code paths and stored settings. */
  confirmRisky: boolean
  /** Testing tools: viewport emulation, network log, fault injection and throttling. Off by default. */
  qaTools: boolean
  redactUrls: boolean
  stopButton: boolean
  notify: boolean
  saveChats: boolean
  dialogTool: boolean
  handoffTool: boolean
  /** The agent may write files (and save screenshots) to the Downloads folder. */
  saveFiles: boolean
  /** Host names (a host also covers its subdomains). Blocked: never used. Allowed, if not empty: the only ones. */
  blockedHosts: string[]
  allowedHosts: string[]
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
  goalMaxTurns: DEFAULT_GOAL_TURNS,
  permission: "auto",
  confirmRisky: true,
  qaTools: false,
  redactUrls: true,
  stopButton: true,
  notify: true,
  saveChats: true,
  dialogTool: true,
  handoffTool: true,
  saveFiles: true,
  blockedHosts: [],
  allowedHosts: [],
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

export function clampGoalTurns(raw: unknown): number {
  const n = Math.round(Number(raw))
  return Number.isFinite(n) && n > 0 ? Math.min(MAX_GOAL_TURNS, n) : DEFAULT_GOAL_TURNS
}

/** Host list from storage or from the ⚙ textarea (one per line, commas also split): lower-case bare host names. */
export function parseHosts(raw: unknown): string[] {
  const parts = Array.isArray(raw) ? raw : String(raw ?? "").split(/[\s,;]+/)
  const hosts = parts.map((h) => String(h).trim().toLowerCase().replace(/^\w+:\/\//, "").replace(/[/:?#].*$/, "").replace(/^\*?\./, "")).filter(Boolean)
  return [...new Set(hosts)]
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
  // Stored level; else the old "ask before risky actions" switch; else the default.
  const permission = isPermissionLevel(stored?.permission) || stored?.confirmRisky !== undefined ? permissionOf(stored!) : permissionOf(defaults)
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
    goalMaxTurns: clampGoalTurns(s.goalMaxTurns),
    permission,
    confirmRisky: permission !== "turbo",
    qaTools: s.qaTools === true,
    redactUrls: s.redactUrls !== false,
    stopButton: s.stopButton !== false,
    notify: s.notify !== false,
    saveChats: s.saveChats !== false,
    dialogTool: s.dialogTool !== false,
    handoffTool: s.handoffTool !== false,
    saveFiles: s.saveFiles !== false,
    blockedHosts: parseHosts(s.blockedHosts),
    allowedHosts: parseHosts(s.allowedHosts),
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

/** Switches the model from the composer (a model of the current provider's list). */
export async function setModel(model: string, vision?: boolean): Promise<void> {
  const { settings } = await chrome.storage.local.get("settings")
  await chrome.storage.local.set({ settings: { ...((settings as object | undefined) ?? {}), model, manualModel: false, modelVision: vision } })
}
