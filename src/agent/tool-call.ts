// One tool call on a session's tab: cancelled by Stop or after TOOL_TIMEOUT_MS, then followed by a load wait and
// (with vision) an automatic screenshot.
import * as B from "@/browser"
import type { ToolContext } from "@/agent/guard"
import type { SessionTabs } from "@/agent/session-tabs"
import { executeTool, type ToolResult } from "@/agent/tool-executor"
import { ACTIONS, OBSERVED } from "@/agent/tool-schemas"
import { beforeAction, effectOf, type Before } from "@/agent/action-effect"
import type { Settings } from "@/shared/settings"

const TOOL_TIMEOUT_MS = 45_000
/** After a cancel, how long to wait for the cancelled tool to notice before moving on. */
const SETTLE_MS = 3_000

export { TOOL_TIMEOUT_MS }

/** Actions followed by a load wait and an automatic screenshot ("tabs list" only reads). */
const changesPage = (name: string, args: Record<string, unknown>) => ACTIONS.has(name) && !(name === "tabs" && args.action === "list")

/** Actions whose consequence is reported; `expect` = they should visibly change something. */
function observed(name: string, args: Record<string, unknown>): { expect: boolean } | undefined {
  if (!OBSERVED.has(name) || (name === "type" && !args.submit)) return undefined
  return { expect: name === "click" || name === "type" || name === "drag" || (name === "key" && /enter|return/i.test(String(args.keys ?? ""))) }
}

/**
 * One tool call, cancelled by Stop or after TOOL_TIMEOUT_MS. The call's signal stays bound to its tabs
 * until the call has really finished: every CDP command and pause checks it, so a cancelled tool stops
 * sending input instead of running on next to the following one.
 */
export async function runToolCall(tabs: SessionTabs, name: string, args: Record<string, unknown>, settings: Settings, runSignal: AbortSignal, ctx: ToolContext): Promise<ToolResult> {
  // The tool's clock stops while the user is being asked (confirm / handoff): that is not the tool hanging.
  const limit = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const arm = () => {
    clearTimeout(timer)
    timer = setTimeout(() => limit.abort(new DOMException("timeout", "TimeoutError")), TOOL_TIMEOUT_MS)
  }
  const unclocked = <A extends unknown[], R>(f: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
    clearTimeout(timer)
    try {
      return await f(...args)
    } finally {
      arm()
    }
  }
  ctx = { ...ctx, confirm: unclocked(ctx.confirm), handoff: unclocked(ctx.handoff) }
  arm()
  const signal = AbortSignal.any([runSignal, limit.signal])
  const bound = new Set<number>()
  const bind = (id: number) => {
    bound.add(id)
    B.bindSignal(id, signal)
  }
  const run = async () => {
    const tabId = name === "tabs" ? (tabs.tabId ?? -1) : await tabs.current()
    if (tabId >= 0) bind(tabId)
    const watch = tabId >= 0 ? observed(name, args) : undefined
    const before: Before | undefined = watch ? await beforeAction(tabId).catch(() => undefined) : undefined
    const result = await executeTool(tabs, tabId, name, args, ctx)
    if (changesPage(name, args) && tabs.tabId !== undefined) {
      const now = tabs.tabId
      bind(now)
      await B.pause(now, 400)
      await B.waitForLoad(now, 8000)
      if (now !== tabId) await B.showOverlay(now)
      // An open JS dialog freezes the page: say so, and skip the screenshot that would hang on it.
      const dialog = B.pendingDialog(now)
      if (dialog) result.text += `\nA ${dialog.type} dialog is open and blocks the page: "${dialog.message}". Answer it with the dialog tool.`
      else {
        if (before && watch) {
          // Clicking into a field only focuses it: no visible change is expected.
          const field = /^Clicked ref \[\d+\] (input|textarea|select|textbox|combobox|searchbox|spinbutton)\b/.test(result.text)
          const effect = await effectOf(tabId, before, watch.expect && !field, signal).catch(() => "")
          if (effect) result.text += `\n${effect}`
          // Download names and request URLs come from the site.
          if (/Downloads started|Failed requests/.test(effect)) result.untrusted = true
        }
        if (settings.vision && settings.autoScreenshot) result.image = await B.screenshot(now).catch(() => undefined)
      }
    }
    return result
  }
  const task = run()
  try {
    // A hung browser API must not hang the loop: give up when the signal fires.
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
    ])
  } finally {
    await Promise.race([task.catch(() => {}), B.sleep(SETTLE_MS)])
    clearTimeout(timer)
    for (const id of bound) B.bindSignal(id, undefined)
  }
}
