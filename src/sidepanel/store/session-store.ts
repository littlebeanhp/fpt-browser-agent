// Sessions: each = one Agent (conversation) on its own tab + tab group. They run in parallel.
import { useSyncExternalStore } from "react"
import { Agent } from "@/agent/agent"
import type { GroupColor } from "@/agent/session-tabs"
import { getSettings } from "@/shared/settings"
import { withPermission, type PermissionLevel } from "@/shared/permission"
import { MAX_ATTACH_BYTES, MAX_ATTACHMENTS, type Attachment } from "@/agent/attachments"
import { t } from "@/shared/i18n"
import { addUserMessage, emptySession, reduce, type Pending, type SessionView } from "@/sidepanel/store/session-reducer"
import { EventType, type AgentEvent } from "@/agent/agui"
import { parseGoalCommand } from "@/agent/goal"
import { forgetChats, loadChats, saveChats, type SavedSession } from "@/sidepanel/lib/chat-storage"
import { notifyIfAway } from "@/sidepanel/lib/notify"

/** Events after which the session's tab (title, URL) may have changed. */
const REFRESH_TAB = new Set<EventType>([EventType.STEP_STARTED, EventType.TOOL_CALL_RESULT, EventType.RUN_FINISHED, EventType.RUN_ERROR])

const COLORS: GroupColor[] = ["blue","green", "purple", "pink", "cyan", "red", "yellow", "grey"]

interface State {
  sessions: SessionView[]
  active: number
}

/** Tell the user (if they are elsewhere) that a run ended. */
function notifyEnd(ev: AgentEvent) {
  if (ev.type === EventType.RUN_ERROR) void notifyIfAway(t("notify.error"), ev.message)
  else if (ev.type === EventType.RUN_FINISHED && (ev.result as { reason?: string } | undefined)?.reason !== "stopped") void notifyIfAway(t("notify.done"), t("notify.doneBody"))
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

class SessionStore {
  private agents = new Map<number, Agent>()
  /** Answer callbacks of the question each session is waiting on (approve / hand-off). */
  private answers = new Map<number, (ok: boolean) => void>()
  private persistTimer: ReturnType<typeof setTimeout> | undefined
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
    clearTimeout(this.persistTimer)
    this.persistTimer = setTimeout(() => void this.persist(), 1000)
  }

  /** Keeps the conversations in storage, or removes them when "save chats" is off. */
  private async persist() {
    const settings = await getSettings()
    if (!settings.saveChats) return forgetChats()
    await saveChats(this.state.sessions, (n) => this.agents.get(n)?.history ?? [])
  }

  /** Puts a question to the user and waits for the answer. Rejects when the run is stopped meanwhile. */
  private ask(n: number, pending: Pending, signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(signal.reason)
      const end = () => {
        this.answers.delete(n)
        this.update(n, (s) => ({ ...s, pending: undefined }))
      }
      this.answers.set(n, (ok) => (end(), resolve(ok)))
      signal.addEventListener("abort", () => (end(), reject(signal.reason)), { once: true })
      this.update(n, (s) => ({ ...s, pending }))
      void notifyIfAway(t("notify.needsYou"), pending.kind === "confirm" ? pending.label || pending.host : pending.message)
    })
  }

  /** The user's answer to the session's pending question. */
  answer(n: number, ok: boolean) {
    this.answers.get(n)?.(ok)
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

  create(saved?: SavedSession): number {
    const n = saved ? saved.n : ++this.seq
    this.seq = Math.max(this.seq, n)
    const color = (saved?.color as GroupColor | undefined) ?? COLORS[(n - 1) % COLORS.length]
    const agent = new Agent({
      // The level picked in this session's composer overrides the ⚙ default.
      getSettings: async () => withPermission(await getSettings(), this.state.sessions.find((s) => s.n === n)?.permission),
      label: String(n),
      color,
      onEvent: (ev) => {
        this.update(n, (s) => reduce(s, ev))
        if (REFRESH_TAB.has(ev.type)) void this.refreshTab(n)
        notifyEnd(ev)
      },
      confirm: (req, signal) => this.ask(n, { kind: "confirm", ...req }, signal),
      handoff: async (message, signal) => {
        if (!(await this.ask(n, { kind: "handoff", message }, signal))) throw new Error("The user cancelled this step. Stop and tell them what is left to do.")
      },
      isTabTaken: (tabId) => [...this.agents].some(([m, a]) => m !== n && a.tabs.tabId === tabId),
    })
    this.agents.set(n, agent)
    if (saved) agent.restore(saved.entries)
    const view = saved ? { ...emptySession(n, color), items: saved.items } : emptySession(n, color)
    this.set({ sessions: [...this.state.sessions, view], active: n })
    return n
  }

  /** First start of the panel: the saved conversations (if kept), else one empty session. */
  async restore() {
    if ((await getSettings()).saveChats) for (const saved of await loadChats().catch(() => [])) this.create(saved)
    if (!this.state.sessions.length) this.create()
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
    if (!agent || !text) return
    const cmd = parseGoalCommand(text)
    if (cmd.kind === "clear") return agent.stop()
    if (agent.running) return
    if (cmd.kind === "help") {
      this.update(n, (s) => ({ ...s, items: [...s.items, { kind: "notice", id: `h${Date.now()}`, text: () => t("composer.goalHint") }] }))
      return
    }
    const goal = cmd.kind === "set" ? cmd.goal : undefined
    const task = goal ?? text
    const files = this.state.sessions.find((s) => s.n === n)?.attachments ?? []
    const shown = files.length ? `${text}\n\n📎 ${files.map((f) => f.name).join(", ")}` : text
    this.update(n, (s) => ({ ...addUserMessage(s, shown, goal), attachments: [] }))
    void agent.run(task, goal, files)
  }

  setPermission(n: number, permission: PermissionLevel | undefined) {
    this.update(n, (s) => ({ ...s, permission }))
  }

  /** Adds files for the next request. Returns an error message when some were refused. */
  async attach(n: number, list: FileList | File[]): Promise<string | undefined> {
    const current = this.state.sessions.find((s) => s.n === n)?.attachments ?? []
    const added: Attachment[] = []
    let refused = ""
    for (const file of [...list]) {
      if (current.length + added.length >= MAX_ATTACHMENTS) refused = t("attach.tooMany", { n: MAX_ATTACHMENTS })
      else if (file.size > MAX_ATTACH_BYTES) refused = t("attach.tooBig", { name: file.name, mb: MAX_ATTACH_BYTES / 1_000_000 })
      else added.push({ name: file.name, type: file.type || "application/octet-stream", size: file.size, dataUrl: await readDataUrl(file) })
    }
    if (added.length) this.update(n, (s) => ({ ...s, attachments: [...s.attachments, ...added] }))
    return refused || undefined
  }

  detachFile(n: number, name: string) {
    this.update(n, (s) => ({ ...s, attachments: s.attachments.filter((f) => f.name !== name) }))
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
  // The Stop button the agent draws on its page (only this extension's own scripts can send this).
  chrome.runtime.onMessage.addListener((msg: { op?: string }, sender) => {
    if (sender.id !== chrome.runtime.id || msg?.op !== "stop-pressed" || sender.tab?.id === undefined) return
    const n = store.ownerOf(sender.tab.id)
    if (n !== undefined) store.stop(n)
  })
  chrome.tabs.onRemoved.addListener(() => store.refreshAllTabs())
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    const n = store.ownerOf(tabId)
    if (n !== undefined && (info.title || info.url)) void store.refreshTab(n)
  })
}
