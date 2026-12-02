// The tabs one session owns: its working tab, its tab group, the tabs it opened, and the tabs it touched.
import * as B from "@/browser"
import { safeUrl } from "@/agent/security"

export type GroupColor = `${chrome.tabGroups.Color}`

export class SessionTabs {
  tabId: number | undefined
  private windowId: number | undefined
  private groupId: number | undefined
  /** Tabs the agent touched this session: released (debugger, overlay) when a run ends. */
  readonly used = new Set<number>()
  /** Tabs the agent itself created: the only ones it may close. */
  readonly opened = new Set<number>()

  constructor(
    readonly label: string,
    readonly color: GroupColor,
    readonly isTabTaken: (tabId: number) => boolean = () => false,
  ) {}

  /**
   * Start of a user turn: the session's tab, or (first use, or the tab was closed since) the active tab if no
   * other session owns it, otherwise a new tab.
   */
  async acquire(): Promise<chrome.tabs.Tab> {
    if (this.tabId !== undefined) {
      const tab = await chrome.tabs.get(this.tabId).catch(() => undefined)
      if (tab) return tab
    }
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true })
    // Check and claim with no await in between: two sessions started together must not share a tab.
    if (active?.id !== undefined && !this.isTabTaken(active.id)) {
      await this.adopt(active)
      return active
    }
    const tab = await chrome.tabs.create({ url: "about:blank", active: true, windowId: active?.windowId })
    this.opened.add(tab.id!)
    await this.adopt(tab)
    return tab
  }

  /**
   * During a run: the session's tab, never a substitute. If the user closed it, the tool fails and the model
   * decides (open a new tab or ask), instead of silently acting on whatever tab is in front.
   */
  async current(): Promise<number> {
    if (this.tabId === undefined) throw new Error('This session has no tab yet. Use tabs action="new" to open one.')
    const tab = await chrome.tabs.get(this.tabId).catch(() => undefined)
    if (!tab) {
      this.tabId = undefined
      throw new Error('The session tab was closed. Use tabs action="new" to open a new one, or stop and ask the user.')
    }
    return tab.id!
  }

  private async adopt(tab: chrome.tabs.Tab): Promise<void> {
    const prev = this.tabId
    this.tabId = tab.id // claimed synchronously (see acquire)
    if (prev !== undefined && prev !== tab.id) await B.removeOverlay(prev)
    this.windowId = tab.windowId
    this.used.add(tab.id!)
    await this.group(tab.id!)
  }

  private async group(tabId: number): Promise<void> {
    if (!chrome.tabGroups) return
    try {
      const tab = await chrome.tabs.get(tabId)
      if (this.groupId !== undefined) {
        try {
          if (tab.groupId !== this.groupId) await chrome.tabs.group({ tabIds: tabId, groupId: this.groupId })
          return
        } catch {
          this.groupId = undefined // the group was closed; make a new one
        }
      }
      if (tab.groupId !== -1) return // the user's own group: leave it alone
      this.groupId = await chrome.tabs.group({ tabIds: tabId, createProperties: { windowId: tab.windowId } })
      await chrome.tabGroups.update(this.groupId, { title: `🤖 ${this.label}`, color: this.color as chrome.tabGroups.Color })
    } catch {
      // Grouping is cosmetic.
    }
  }

  async list(): Promise<string> {
    const tabs = await chrome.tabs.query(this.windowId !== undefined ? { windowId: this.windowId } : { currentWindow: true })
    const rows = tabs.map((t) => {
      const mark = t.id === this.tabId ? "*" : this.isTabTaken(t.id!) ? "x" : " "
      return `${mark} id=${t.id} "${t.title}" ${t.url}`
    })
    return `${rows.join("\n")}\n(* = your tab, x = tab of another session, do not use)`
  }

  async switchTo(tabId: number): Promise<chrome.tabs.Tab> {
    if (!Number.isInteger(tabId)) throw new Error("tab_id is required.")
    if (this.isTabTaken(tabId)) throw new Error(`Tab ${tabId} belongs to another session.`)
    const tab = await chrome.tabs.update(tabId, { active: true })
    if (!tab) throw new Error(`Could not switch to tab ${tabId}.`)
    await this.adopt(tab)
    return tab
  }

  async open(url: unknown): Promise<chrome.tabs.Tab> {
    const tab = await chrome.tabs.create({ url: safeUrl(url), active: true, windowId: this.windowId })
    this.opened.add(tab.id!)
    await this.adopt(tab)
    await B.waitForLoad(tab.id!)
    return chrome.tabs.get(tab.id!)
  }

  async close(tabId: number): Promise<void> {
    if (!this.opened.has(tabId)) {
      throw new Error(`You can only close tabs you opened. Tab ${tabId} belongs to the user or another session.`)
    }
    await B.detach(tabId)
    await chrome.tabs.remove(tabId)
    this.opened.delete(tabId)
    this.used.delete(tabId)
    if (tabId === this.tabId) this.tabId = undefined
  }

  /** Debugger + overlay off every tab this session touched. */
  async release(): Promise<void> {
    for (const id of this.used) {
      await B.removeOverlay(id)
      await B.detach(id)
    }
  }
}
