// Sessions: each = one Agent (conversation) on its own tab + tab group. They run in parallel.
import { useSyncExternalStore } from "react"
import { Agent } from "@/agent/agent"
import type { GroupColor } from "@/agent/session-tabs"
import { getSettings } from "@/shared/settings"
import { addUserMessage, emptySession, reduce, type SessionView } from "@/sidepanel/store/session-reducer"
import { EventType } from "@/agent/agui"

/** Events after which the session's tab (title, URL) may have changed. */
const REFRESH_TAB = new Set<EventType>([EventType.STEP_STARTED, EventType.TOOL_CALL_RESULT, EventType.RUN_FINISHED, EventType.RUN_ERROR])

const COLORS: GroupColor[] = ["orange", "blue", "green", "purple", "pink", "cyan", "red", "yellow", "grey"]

interface State {
  sessions: SessionView[]
  active: number
}

class SessionStore {
  private agents = new Map<number, Agent>()
  private state: State = { sessions: [], active: 0 }
  private listeners = new Set<() => void>()
  private seq = 0

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
  getState = () => this.state

  private set(next: State) {
    this.state = next
    this.listeners.forEach((cb) => cb())
  }

  private update(n: number, fn: (s: SessionView) => SessionView) {
    this.set({ ...this.state, sessions: this.state.sessions.map((s) => (s.n === n ? fn(s) : s)) })
  }

  agent(n: number): Agent | undefined {
    return this.agents.get(n)
  }

  /** Session owning a tab, if any. */
  ownerOf(tabId: number): number | undefined {
    for (const [n, a] of this.agents) if (a.tabs.tabId === tabId) return n
    return undefined
  }

  create(): number {
    const n = ++this.seq
    const color = COLORS[(n - 1) % COLORS.length]
    const agent = new Agent({
      getSettings,
      label: String(n),
      color,
      onEvent: (ev) => {
        this.update(n, (s) => reduce(s, ev))
        if (REFRESH_TAB.has(ev.type)) void this.refreshTab(n)
      },
      isTabTaken: (tabId) => [...this.agents].some(([m, a]) => m !== n && a.tabs.tabId === tabId),
    })
    this.agents.set(n, agent)
    this.set({ sessions: [...this.state.sessions, emptySession(n, color)], active: n })
    return n
  }

  select(n: number, focusTab = false) {
    if (!this.agents.has(n)) return
    this.set({ ...this.state, active: n })
    const tabId = this.agents.get(n)!.tabs.tabId
    if (focusTab && tabId !== undefined) chrome.tabs.update(tabId, { active: true }).catch(() => {})
  }

  async close(n: number) {
    const agent = this.agents.get(n)
    if (!agent) return
    this.agents.delete(n)
    const sessions = this.state.sessions.filter((s) => s.n !== n)
    this.set({ sessions, active: this.state.active === n ? (sessions.at(-1)?.n ?? 0) : this.state.active })
    if (!sessions.length) this.create()
    await agent.dispose()
  }

  send(n: number, text: string) {
    const agent = this.agents.get(n)
    text = text.trim()
    if (!agent || !text || agent.running) return
    this.update(n, (s) => addUserMessage(s, text))
    void agent.run(text)
  }

  stop(n: number) {
    this.agents.get(n)?.stop()
  }

  clear(n: number) {
    const agent = this.agents.get(n)
    if (!agent || agent.running) return
    agent.reset()
    this.update(n, (s) => ({ ...emptySession(s.n, s.color), tab: s.tab }))
  }

  async refreshTab(n: number) {
    const id = this.agents.get(n)?.tabs.tabId
    const tab = id !== undefined ? await chrome.tabs.get(id).catch(() => undefined) : undefined
    this.update(n, (s) => ({ ...s, tab: tab ? { id: tab.id!, title: tab.title || tab.url || "", url: tab.url ?? "" } : undefined }))
  }

  refreshAllTabs() {
    for (const n of this.agents.keys()) void this.refreshTab(n)
  }

  disposeAll() {
    for (const a of this.agents.values()) void a.dispose()
  }
}

export const store = new SessionStore()

export function useSessions(): State {
  return useSyncExternalStore(store.subscribe, store.getState)
}

/** Tab events: keep chip titles fresh; looking at a session's tab selects that session. */
export async function wireTabEvents(): Promise<void> {
  const [current] = await chrome.tabs.query({ active: true, currentWindow: true })
  const myWindow = current?.windowId
  chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
    if (windowId !== myWindow) return
    const n = store.ownerOf(tabId)
    if (n !== undefined && n !== store.getState().active) store.select(n)
  })
  chrome.tabs.onRemoved.addListener(() => store.refreshAllTabs())
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    const n = store.ownerOf(tabId)
    if (n !== undefined && (info.title || info.url)) void store.refreshTab(n)
  })
}
