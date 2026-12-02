// chrome.debugger (Chrome DevTools Protocol) sessions, script injection, and per-tab cancellation.
import { sleep } from "../shared/async"

export { sleep, withTimeout } from "../shared/async"

const PROTOCOL = "1.3"
const attached = new Set<number>()
const listeners = new Set<(tabIds: number[]) => void>()
/** The signal of the tool call currently driving each tab: every CDP command checks it first. */
const signals = new Map<number, AbortSignal>()

const notify = () => listeners.forEach((cb) => cb([...attached]))

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId !== undefined && attached.delete(source.tabId)) notify()
})

/** Called with the attached tab ids whenever they change (the background detaches them if the panel dies). */
export function onAttachedChange(cb: (tabIds: number[]) => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function bindSignal(tabId: number, signal: AbortSignal | undefined): void {
  if (signal) signals.set(tabId, signal)
  else signals.delete(tabId)
}

export function checkAborted(tabId: number): void {
  signals.get(tabId)?.throwIfAborted()
}

/** Pause on behalf of a tab's current tool call (aborts with it). */
export const pause = (tabId: number, ms: number) => sleep(ms, signals.get(tabId))

export async function attach(tabId: number): Promise<void> {
  // A cancelled tool must not re-attach a tab the session has already released.
  checkAborted(tabId)
  if (attached.has(tabId)) return
  try {
    await chrome.debugger.attach({ tabId }, PROTOCOL)
  } catch (e) {
    const msg = String((e as Error)?.message ?? e)
    if (!/already attached/i.test(msg)) {
      throw new Error(`Cannot attach the debugger to this tab (chrome:// pages and the Web Store do not allow it): ${msg}`)
    }
  }
  attached.add(tabId)
  notify()
  await send(tabId, "Page.enable").catch(() => {})
  // The side panel holds the window's focus; without this the page sees no focus and typed text is lost.
  await send(tabId, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {})
}

export async function detach(tabId: number): Promise<void> {
  if (!attached.has(tabId)) return
  attached.delete(tabId)
  notify()
  await chrome.debugger.detach({ tabId }).catch(() => {})
}

export async function detachAll(): Promise<void> {
  for (const tabId of [...attached]) await detach(tabId)
}

function send<T = unknown>(tabId: number, method: string, params: object = {}): Promise<T> {
  return chrome.debugger.sendCommand({ tabId }, method, params) as Promise<T>
}

/** One CDP command; attaches on first use and honours the tab's abort signal. */
export async function cdp<T = unknown>(tabId: number, method: string, params: object = {}): Promise<T> {
  await attach(tabId)
  return send<T>(tabId, method, params)
}

/** Runs a self-contained function in the tab's top frame (isolated world) and returns its result. */
export async function inPage<A extends unknown[], R>(tabId: number, func: (...args: A) => R, args: A): Promise<R | undefined> {
  checkAborted(tabId)
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func, args })
  return res?.result as R | undefined
}

export async function waitForLoad(tabId: number, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  await pause(tabId, 250)
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined)
    if (!tab || tab.status === "complete") return
    await pause(tabId, 200)
  }
}
