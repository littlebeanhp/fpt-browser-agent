// Tools for files and testing: upload_file, downloads, viewport, network.
import * as B from "@/browser"
import { guardReview, type ToolContext } from "@/agent/guard"
import type { ToolResult } from "@/agent/tool-executor"

type Args = Record<string, unknown>

export const EXTRA_TOOL_NAMES = new Set(["upload_file", "downloads", "viewport", "network"])

/** Attached files by name (exact, else case-insensitive, else a unique partial match). */
function pickFiles(ctx: ToolContext | undefined, names: unknown): B.UploadFile[] {
  const all = ctx?.attachments?.() ?? []
  if (!all.length) throw new Error("The user has not attached any file. Ask them to attach it with the + button next to the input box.")
  const wanted = (Array.isArray(names) ? names : [names]).map((n) => String(n ?? "").trim()).filter(Boolean)
  if (!wanted.length) throw new Error(`files is required. Attached: ${all.map((f) => f.name).join(", ")}`)
  return wanted.map((w) => {
    const lw = w.toLowerCase()
    const hit = all.find((f) => f.name === w) ?? all.find((f) => f.name.toLowerCase() === lw) ?? (all.filter((f) => f.name.toLowerCase().includes(lw)).length === 1 ? all.find((f) => f.name.toLowerCase().includes(lw)) : undefined)
    if (!hit) throw new Error(`No attached file "${w}". Attached: ${all.map((f) => f.name).join(", ")}`)
    return hit
  })
}

export async function executeExtraTool(tabId: number, name: string, a: Args, ctx?: ToolContext): Promise<ToolResult> {
  switch (name) {
    case "upload_file": {
      const files = pickFiles(ctx, a.files)
      await guardReview(ctx, tabId, "upload_file", files.map((f) => f.name).join(", "))
      return { text: await B.uploadFiles(tabId, Number(a.ref), files), untrusted: true }
    }
    case "downloads": {
      const since = ctx?.runStart ?? Date.now() - 30 * 60_000
      const started = await B.downloadsSince(since)
      if (!started.length) return { text: "No file was downloaded during this request." }
      const wait = Math.min(60, Math.max(0, Number(a.wait_seconds ?? 10) || 0)) * 1000
      const done = await B.settleDownloads(started, wait)
      // File names and types come from the site.
      return { text: done.map(B.describeDownload).join("\n"), untrusted: true }
    }
    case "viewport":
      return { text: await B.setViewport(tabId, { preset: typeof a.preset === "string" ? a.preset : undefined, width: num(a.width), height: num(a.height) }) }
    case "network":
      return networkTool(tabId, a, ctx)
    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined)

async function networkTool(tabId: number, a: Args, ctx?: ToolContext): Promise<ToolResult> {
  switch (a.action) {
    case "log":
      await B.startMonitor(tabId)
      return { text: B.networkLog(tabId, { failedOnly: a.failed_only === true, filter: typeof a.filter === "string" ? a.filter : "" }), untrusted: true }
    case "clear":
      await B.startMonitor(tabId)
      B.clearLog(tabId)
      return { text: "Network log cleared; recording goes on." }
    case "fault": {
      const kind = a.fault === "fail" || a.fault === "delay" ? a.fault : "status"
      const pattern = String(a.url_pattern ?? "").trim()
      await guardReview(ctx, tabId, "network fault", `${kind} ${pattern}`)
      return { text: await B.addFault(tabId, { pattern, kind, status: num(a.status), error: typeof a.error === "string" ? a.error : undefined, delayMs: num(a.delay_ms) }) }
    }
    case "throttle":
      await guardReview(ctx, tabId, "network throttle", String(a.preset ?? ""))
      return { text: await B.throttle(tabId, String(a.preset ?? "")) }
    case "reset":
      return { text: await B.resetNetwork(tabId) }
    default:
      throw new Error('action must be "log", "clear", "fault", "throttle" or "reset".')
  }
}
