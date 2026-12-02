// UI language: Vietnamese, English, Japanese. A module-level current language (non-React code — agent errors,
// connection checks — translates at the moment it creates a message) plus a subscription for React.
import { en } from "@/shared/i18n/en"
import { ja } from "@/shared/i18n/ja"
import { vi, type MessageKey, type Messages } from "@/shared/i18n/vi"

export type { MessageKey }
export type Lang = "vi" | "en" | "ja"

export const LANGS: readonly { id: Lang; label: string }[] = [
  { id: "vi", label: "Tiếng Việt" },
  { id: "en", label: "English" },
  { id: "ja", label: "日本語" },
]

const DICTS: Record<Lang, Messages> = { vi, en, ja }
const STORAGE_KEY = "language"
const listeners = new Set<() => void>()
let current: Lang = "vi"

export const isLang = (v: unknown): v is Lang => v === "vi" || v === "en" || v === "ja"
export const getLang = (): Lang => current

type Params = Record<string, string | number>

/** A message kept as a function is translated again on every render, so it follows a language switch. */
export type Text = string | (() => string)
export const textOf = (text: Text): string => (typeof text === "function" ? text() : text)

export function t(key: MessageKey, params?: Params): string {
  const dict = DICTS[current]
  const text = (params?.n === 1 && dict[`${key}_one`]) || dict[key] || vi[key]
  return params ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : text
}

/** Browser UI language → one we support (anything else falls back to English). */
export function detectLang(ui: string): Lang {
  const l = ui.toLowerCase()
  return l.startsWith("vi") ? "vi" : l.startsWith("ja") ? "ja" : "en"
}

function apply(lang: Lang) {
  if (typeof document !== "undefined") document.documentElement.lang = lang
  if (lang === current) return
  current = lang
  listeners.forEach((cb) => cb())
}

/** Stored choice, else the browser's language; follows changes made in other windows. */
export async function initLang(): Promise<void> {
  const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]
  apply(isLang(stored) ? stored : detectLang(chrome.i18n?.getUILanguage?.() ?? navigator.language))
  chrome.storage.onChanged.addListener((changes, area) => {
    const next = changes[STORAGE_KEY]?.newValue
    if (area === "local" && isLang(next)) apply(next)
  })
}

export async function setLang(lang: Lang): Promise<void> {
  apply(lang)
  await chrome.storage.local.set({ [STORAGE_KEY]: lang })
}

export function subscribeLang(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
