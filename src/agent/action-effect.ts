// What an action actually did: navigation, a new tab, DOM updates, downloads, failed requests, or nothing.
// Reported in the tool result so the model verifies by evidence instead of assuming success.
import * as B from "@/browser"

export interface Before {
  mutations: number
  tabs: Set<number>
  netMark: number
  time: number
}

/** Runs in the page: counts DOM mutations (ignoring the agent's own overlay). -1 = counter just installed. */
function mutationCount(): number {
  const g = globalThis as unknown as { __fptAgentMut?: { n: number } }
  if (g.__fptAgentMut) return g.__fptAgentMut.n
  const box = (g.__fptAgentMut = { n: 0 })
  new MutationObserver((list) => {
    for (const m of list) {
      const t = m.target as Element
      const el = t.nodeType === 1 ? t : t.parentElement
      if (!el?.closest?.("#__fpt_agent_overlay")) box.n++
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  return -1
}

const count = (tabId: number) => B.inPage(tabId, mutationCount, []).catch(() => undefined)

export async function beforeAction(tabId: number): Promise<Before> {
  const mutations = (await count(tabId)) ?? 0
  const tabs = new Set((await chrome.tabs.query({})).map((t) => t.id!).filter((id) => id !== undefined))
  return { mutations: Math.max(0, mutations), tabs, netMark: B.logMark(tabId), time: Date.now() }
}

/** `expectChange`: say so when nothing at all happened (clicks, submits). */
export async function effectOf(tabId: number, before: Before, expectChange: boolean, signal?: AbortSignal): Promise<string> {
  const lines: string[] = []
  const now = await count(tabId)
  const opened = (await chrome.tabs.query({})).filter((t) => t.id !== undefined && !before.tabs.has(t.id) && t.openerTabId === tabId)
  // A fresh counter means a new document: the page navigated or reloaded.
  if (now === -1 || now === undefined) lines.push("Effect: the page navigated (new document).")
  else if (now > before.mutations) lines.push(`Effect: the page updated (${now - before.mutations} DOM changes).`)
  for (const t of opened) lines.push(`Effect: a new tab opened (id=${t.id}): use tabs action="switch" to work in it.`)
  const downloads = await B.downloadReport(before.time, 15_000, signal).catch(() => "")
  if (downloads) lines.push(`Downloads started:\n${downloads}`)
  if (B.isMonitoring(tabId)) {
    const failed = B.failuresSince(tabId, before.netMark)
    if (failed.length) lines.push(`Failed requests during the action:\n${failed.join("\n")}`)
  }
  if (!lines.length && expectChange) lines.push("Effect: NO change on the page (no navigation, no DOM update, no new tab, no download). The action may have missed or been ignored: check before retrying, and don't report success.")
  return lines.join("\n")
}
