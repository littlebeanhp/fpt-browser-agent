// Conversations kept in chrome.storage.local (if "save chats" is on), so closing the panel does not lose them.
import type { Entry } from "@/agent/history"
import { textOf } from "@/shared/i18n"
import type { Item, SessionView } from "@/sidepanel/store/session-reducer"

const KEY = "chats"
const MAX_ITEMS = 100
const MAX_ENTRIES = 120
const MAX_TEXT = 20_000

export interface SavedSession {
  n: number
  color: string
  items: Item[]
  entries: Entry[]
}

const cut = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}…` : s)

/** Items without screenshots (large) or live-only state, newest MAX_ITEMS. */
export function slimItems(items: Item[]): Item[] {
  return items.slice(-MAX_ITEMS).map((it): Item => {
    if (it.kind === "activity") {
      return { ...it, done: true, steps: it.steps.map((st) => (st.kind === "tool" ? { ...st, image: undefined, text: st.text && cut(st.text), status: st.status === "running" ? "fail" : st.status } : st)) }
    }
    // A notice may be a function (translated on every render): storage keeps only data, so freeze it to text.
    if (it.kind === "notice") return { ...it, text: textOf(it.text) }
    return it.kind === "user" || it.kind === "assistant" || it.kind === "error" ? { ...it, text: cut(it.text) } : it
  })
}

/** Model history without screenshots, cut at a user turn so no tool result is left without its call. */
export function slimEntries(entries: readonly Entry[]): Entry[] {
  let e = entries.filter((x) => x.kind !== "system" && x.kind !== "screenshot").map((x) => (x.kind === "tool" ? { ...x, text: cut(x.text) } : x))
  while (e.length > MAX_ENTRIES) {
    const i = e.findIndex((x, j) => j > 0 && x.kind === "user")
    if (i < 0) break
    e = e.slice(i)
  }
  return e
}

export async function saveChats(sessions: readonly SessionView[], history: (n: number) => readonly Entry[]): Promise<void> {
  const kept = sessions.filter((s) => s.items.length > 0)
  if (!kept.length) return void (await chrome.storage.local.remove(KEY))
  const data: SavedSession[] = kept.map((s) => ({ n: s.n, color: s.color, items: slimItems(s.items), entries: slimEntries(history(s.n)) }))
  await chrome.storage.local.set({ [KEY]: data })
}

export async function loadChats(): Promise<SavedSession[]> {
  const stored = (await chrome.storage.local.get(KEY))[KEY]
  return Array.isArray(stored) ? (stored as SavedSession[]).filter((s) => s && Number.isInteger(s.n) && Array.isArray(s.items) && Array.isArray(s.entries)) : []
}

export const forgetChats = () => chrome.storage.local.remove(KEY)
