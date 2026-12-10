// Network monitoring and fault injection on the agent's tab (CDP Network + Fetch domains), for testing how a site
// handles errors: HTTP 500/503, failed or slow requests, offline / slow 3G. Everything is per tab and ends when
// the debugger detaches (end of the request): the user's browsing is never left broken.
import { cdp } from "@/browser/cdp"

interface Req {
  id: string
  method: string
  url: string
  type: string
  start: number
  status?: number
  error?: string
  ms?: number
  fault?: string
}

export type FaultKind = "status" | "fail" | "delay"
export interface FaultRule {
  pattern: string
  kind: FaultKind
  status?: number
  error?: string
  delayMs?: number
}

const MAX_LOG = 300
const ERRORS = ["Failed", "TimedOut", "ConnectionRefused", "ConnectionReset", "InternetDisconnected", "NameNotResolved", "AccessDenied", "BlockedByClient"]
export const THROTTLE = {
  offline: { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
  "slow-3g": { offline: false, latency: 2000, downloadThroughput: 50_000, uploadThroughput: 50_000 },
  "fast-3g": { offline: false, latency: 560, downloadThroughput: 180_000, uploadThroughput: 84_000 },
  none: { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
} as const

const state = new Map<number, { log: Req[]; byId: Map<string, Req>; rules: FaultRule[] }>()
const of = (tabId: number) => {
  let s = state.get(tabId)
  if (!s) state.set(tabId, (s = { log: [], byId: new Map(), rules: [] }))
  return s
}

/** CDP URL pattern (* any run, ? one char) as a RegExp. */
const globRe = (p: string) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`)

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId !== undefined) state.delete(source.tabId)
})

chrome.debugger.onEvent.addListener((source, method, params) => {
  const tabId = source.tabId
  if (tabId === undefined || !state.has(tabId)) return
  const s = of(tabId)
  const p = params as Record<string, any>
  if (method === "Network.requestWillBeSent") {
    const r: Req = { id: p.requestId, method: p.request?.method ?? "GET", url: String(p.request?.url ?? ""), type: p.type ?? "", start: Date.now() }
    s.byId.set(r.id, r)
    s.log.push(r)
    if (s.log.length > MAX_LOG) s.byId.delete(s.log.shift()!.id)
  } else if (method === "Network.responseReceived") {
    const r = s.byId.get(p.requestId)
    if (r) r.status = p.response?.status
  } else if (method === "Network.loadingFinished" || method === "Network.loadingFailed") {
    const r = s.byId.get(p.requestId)
    if (!r) return
    r.ms = Date.now() - r.start
    if (method === "Network.loadingFailed" && !p.canceled) r.error = String(p.errorText ?? "failed")
  } else if (method === "Fetch.requestPaused") void applyFault(tabId, s.rules, p)
})

async function applyFault(tabId: number, rules: FaultRule[], p: Record<string, any>): Promise<void> {
  const url = String(p.request?.url ?? "")
  const rule = rules.find((r) => globRe(r.pattern).test(url))
  const id = p.requestId
  try {
    if (!rule) return void (await cdp(tabId, "Fetch.continueRequest", { requestId: id }))
    const mark = (f: string) => {
      const req = lastByUrl(tabId, url)
      if (req) req.fault = f
    }
    if (rule.kind === "delay") {
      mark(`delayed ${rule.delayMs}ms`)
      await new Promise((r) => setTimeout(r, rule.delayMs ?? 3000))
      await cdp(tabId, "Fetch.continueRequest", { requestId: id })
    } else if (rule.kind === "fail") {
      mark(`injected ${rule.error}`)
      await cdp(tabId, "Fetch.failRequest", { requestId: id, errorReason: rule.error ?? "Failed" })
    } else {
      mark(`injected HTTP ${rule.status}`)
      const body = btoa(JSON.stringify({ error: `Injected fault: HTTP ${rule.status}` }))
      await cdp(tabId, "Fetch.fulfillRequest", { requestId: id, responseCode: rule.status ?? 500, responseHeaders: [{ name: "Content-Type", value: "application/json" }], body })
    }
  } catch {
    // Tab closed or detached meanwhile: nothing to answer.
  }
}

const lastByUrl = (tabId: number, url: string) => [...(state.get(tabId)?.log ?? [])].reverse().find((r) => r.url === url)

/** Starts recording the tab's requests (idempotent). */
export async function startMonitor(tabId: number): Promise<void> {
  if (state.has(tabId)) return
  of(tabId)
  await cdp(tabId, "Network.enable", { maxPostDataSize: 0 })
}

export const isMonitoring = (tabId: number) => state.has(tabId)

/** Index into the log, to report only what happened after it (e.g. during one action). */
export const logMark = (tabId: number) => state.get(tabId)?.log.at(-1)?.start ?? 0

const bad = (r: Req) => !!r.error || (r.status ?? 0) >= 400 || !!r.fault
const line = (r: Req) => {
  const u = r.url.length > 140 ? `${r.url.slice(0, 140)}…` : r.url
  const res = r.error ? `FAILED ${r.error}` : r.status !== undefined ? String(r.status) : "pending"
  return `${r.method} ${u} → ${res}${r.ms !== undefined ? ` ${r.ms}ms` : ""}${r.type ? ` [${r.type}]` : ""}${r.fault ? ` (${r.fault})` : ""}`
}

/** Failed / faulted requests since a log mark, for an action's result. */
export function failuresSince(tabId: number, mark: number): string[] {
  return (state.get(tabId)?.log ?? []).filter((r) => r.start > mark && bad(r)).slice(-8).map(line)
}

export function networkLog(tabId: number, opts: { failedOnly?: boolean; filter?: string; limit?: number } = {}): string {
  const s = state.get(tabId)
  if (!s) return "Network monitoring was not started."
  const f = (opts.filter ?? "").toLowerCase()
  const rows = s.log.filter((r) => (!opts.failedOnly || bad(r)) && (!f || r.url.toLowerCase().includes(f)))
  const shown = rows.slice(-(opts.limit ?? 40))
  const failed = s.log.filter(bad).length
  const rules = s.rules.map((r) => `${r.kind} ${r.pattern}${r.status ? ` ${r.status}` : ""}${r.error ? ` ${r.error}` : ""}${r.delayMs ? ` ${r.delayMs}ms` : ""}`)
  return [`${s.log.length} request(s) recorded, ${failed} failed or faulted; showing ${shown.length}.`, rules.length ? `Active faults: ${rules.join("; ")}` : "", ...shown.map(line)].filter(Boolean).join("\n")
}

export function clearLog(tabId: number): void {
  const s = state.get(tabId)
  if (s) (s.log.length = 0), s.byId.clear()
}

/** Adds a fault rule (requests matching the pattern fail / get a status / are delayed). */
export async function addFault(tabId: number, rule: FaultRule): Promise<string> {
  await startMonitor(tabId)
  if (!rule.pattern.trim()) throw new Error("url_pattern is required, e.g. *://*/api/* or *checkout*.")
  if (rule.kind === "fail" && !ERRORS.includes(rule.error ?? "Failed")) throw new Error(`error must be one of ${ERRORS.join(", ")}.`)
  if (rule.kind === "status") rule.status = Math.min(599, Math.max(400, Math.round(rule.status ?? 500)))
  if (rule.kind === "delay") rule.delayMs = Math.min(30_000, Math.max(100, Math.round(rule.delayMs ?? 3000)))
  const s = of(tabId)
  s.rules.push(rule)
  await cdp(tabId, "Fetch.enable", { patterns: s.rules.map((r) => ({ urlPattern: r.pattern, requestStage: "Request" })) })
  return `Fault added: requests matching ${rule.pattern} will ${rule.kind === "status" ? `get HTTP ${rule.status}` : rule.kind === "fail" ? `fail with ${rule.error ?? "Failed"}` : `be delayed ${rule.delayMs}ms`} until reset or the end of this request.`
}

export async function throttle(tabId: number, preset: string): Promise<string> {
  const c = THROTTLE[preset as keyof typeof THROTTLE]
  if (!c) throw new Error(`preset must be ${Object.keys(THROTTLE).join(", ")}.`)
  await startMonitor(tabId)
  await cdp(tabId, "Network.emulateNetworkConditions", c)
  return preset === "none" ? "Network throttling off." : `Network set to ${preset} until reset or the end of this request.`
}

/** Removes every fault and the throttling (monitoring goes on). */
export async function resetNetwork(tabId: number): Promise<string> {
  const s = state.get(tabId)
  if (s) s.rules = []
  await cdp(tabId, "Fetch.disable").catch(() => {})
  await cdp(tabId, "Network.emulateNetworkConditions", THROTTLE.none).catch(() => {})
  return "Network faults and throttling removed."
}
