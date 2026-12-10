// Executes one tool call on a session's tab.
import * as B from "@/browser"
import { checkTypedText, keysWriteText, safeUrl } from "@/agent/security"
import { saveDataUrl, saveText } from "@/agent/save-file"
import { guardAction, guardReview, guardSite, type ToolContext } from "@/agent/guard"
import { executeExtraTool, EXTRA_TOOL_NAMES } from "@/agent/tool-executor-extra"
import type { SessionTabs } from "@/agent/session-tabs"

export interface ToolResult {
  text: string
  image?: B.Shot
  /** The text comes from the page (or its title/URL): sent to the model as untrusted data. */
  untrusted?: boolean
}

type Args = Record<string, unknown>

async function saveShot(ctx: ToolContext | undefined, dataUrl: string, filename: unknown): Promise<string> {
  if (ctx?.settings.saveFiles === false) return " Saving files is turned off in the user's settings, so it was not saved."
  return ` Saved to the Downloads folder: ${await saveDataUrl(filename, dataUrl)}.`
}

/** The URL a navigate/new-tab call would open, when it is a plain web URL (other cases fail in safeUrl). */
const urlTarget = (raw: unknown): string | undefined => {
  if (/^\s*(back|forward|reload)\s*$/.test(String(raw))) return undefined
  try {
    return safeUrl(raw)
  } catch {
    return undefined
  }
}

const has = (v: unknown) => v !== undefined && v !== null

/** Point for a tool's (ref | x,y) arguments, in CSS px. `strict`: refuse disabled / covered targets. */
async function pointOf(tabId: number, a: Args, prefix = "", strict = true): Promise<B.Point & { label?: string }> {
  const ref = a[`${prefix}ref`]
  if (has(ref)) {
    const p = await B.resolveRef(tabId, Number(ref), { expect: typeof a.expect === "string" && !prefix ? a.expect : undefined, strict })
    await B.pause(tabId, 150)
    return { x: p.x, y: p.y, label: `${p.role} "${p.name.slice(0, 60)}"` }
  }
  const x = a[`${prefix}x`]
  const y = a[`${prefix}y`]
  if (typeof x === "number" && typeof y === "number") return B.fromShot(tabId, x, y)
  throw new Error(`${prefix}ref or ${prefix}x,${prefix}y is required`)
}

async function refuseSecretField(tabId: number): Promise<void> {
  const field = await B.focusedFieldKind(tabId)
  if (field) throw new Error(`The focused field is ${field}. The agent must not type into it: ask the user to fill it in themselves and then say "continue".`)
}

export async function executeTool(tabs: SessionTabs, tabId: number, name: string, a: Args, ctx?: ToolContext): Promise<ToolResult> {
  if (name !== "handoff" && name !== "tabs") await guardSite(ctx, tabId, name === "navigate" ? urlTarget(a.url) : undefined)
  if (EXTRA_TOOL_NAMES.has(name)) return executeExtraTool(tabId, name, a, ctx)
  switch (name) {
    case "read_page":
      return { text: await B.snapshot(tabId, { page: Number(a.page) || 1, filter: typeof a.filter === "string" ? a.filter : "" }), untrusted: true }
    case "get_text":
      return { text: await B.pageText(tabId, Number(a.from) || 0), untrusted: true }
    case "screenshot": {
      const image = await B.screenshot(tabId)
      const saved = a.save === true ? await saveShot(ctx, image.dataUrl, a.filename) : ""
      const seen = ctx?.settings.vision === false ? " It is shown to the user; you cannot see images." : " (image in the next message)."
      return { text: `Took a ${image.width}x${image.height}px screenshot.${seen}${saved}`, image }
    }
    case "click": {
      const p = await pointOf(tabId, a)
      await guardAction(ctx, tabId, "click", has(a.ref) ? { ref: Number(a.ref) } : { x: p.x, y: p.y })
      const button = a.button === "right" || a.button === "middle" ? a.button : "left"
      await B.click(tabId, p.x, p.y, { button, clickCount: a.double ? 2 : 1 })
      // The element's name is page text.
      return has(a.ref) ? { text: `Clicked ref [${a.ref}] ${p.label}.`, untrusted: true } : { text: `Clicked (${a.x}, ${a.y}).` }
    }
    case "hover": {
      const p = await pointOf(tabId, a, "", false)
      await B.hover(tabId, p.x, p.y)
      return { text: "Moved the mouse there." }
    }
    case "type": {
      const text = String(a.text ?? "")
      checkTypedText(text)
      await guardReview(ctx, tabId, "type", text.slice(0, 80))
      if (has(a.ref)) {
        const p = await pointOf(tabId, a)
        await B.click(tabId, p.x, p.y)
      }
      // Passwords, OTPs and card numbers are typed by the user, never by the agent (any frame).
      await refuseSecretField(tabId)
      if (a.clear) {
        await B.pressKey(tabId, "ctrl+a")
        await B.pressKey(tabId, "Backspace")
      }
      await B.typeText(tabId, text)
      if (a.submit) {
        await guardAction(ctx, tabId, "type", { focused: true })
        await B.pressKey(tabId, "Enter")
      }
      return { text: `Typed "${text.slice(0, 80)}"${a.submit ? " and pressed Enter" : ""}.` }
    }
    case "key": {
      const combos = String(a.keys ?? "").split(/\s+/).filter(Boolean)
      if (!combos.length) throw new Error("keys is required.")
      // Typing a password one key at a time (or pasting it) is still typing a password.
      if (keysWriteText(combos)) await refuseSecretField(tabId)
      if (combos.some((c) => /^(enter|return|space)$/i.test(c.split("+").pop() ?? ""))) await guardAction(ctx, tabId, "key", { focused: true })
      for (const combo of combos) await B.pressKey(tabId, combo)
      return { text: `Pressed ${combos.join(" ")}.` }
    }
    case "scroll": {
      const p = has(a.ref) || typeof a.x === "number" ? await pointOf(tabId, a, "", false) : await B.viewportCenter(tabId)
      const px = 300 * Math.min(20, Math.max(1, Number(a.amount) || 3))
      const dirs: Record<string, [number, number]> = { down: [0, px], up: [0, -px], right: [px, 0], left: [-px, 0] }
      const [dx, dy] = dirs[String(a.direction)] ?? dirs.down
      await B.scroll(tabId, p.x, p.y, dx, dy)
      return { text: `Scrolled ${a.direction} ${px}px.` }
    }
    case "drag": {
      const from = await pointOf(tabId, a, "from_")
      const to = await pointOf(tabId, a, "to_", false)
      await guardReview(ctx, tabId, "drag", "")
      await B.drag(tabId, from, to)
      return { text: "Dragged and dropped." }
    }
    case "select_option": {
      await guardReview(ctx, tabId, "select_option", String(a.value ?? ""))
      const r = await B.selectOption(tabId, Number(a.ref), String(a.value ?? ""))
      return { text: `Selected "${r.selected}".`, untrusted: true }
    }
    case "navigate": {
      const url = String(a.url ?? "").trim()
      await guardReview(ctx, tabId, "navigate", url.slice(0, 200))
      if (url === "back") await chrome.tabs.goBack(tabId).catch(() => {})
      else if (url === "forward") await chrome.tabs.goForward(tabId).catch(() => {})
      else if (url === "reload") await chrome.tabs.reload(tabId)
      else await chrome.tabs.update(tabId, { url: safeUrl(url) })
      await B.waitForLoad(tabId)
      const tab = await chrome.tabs.get(tabId)
      // Title and URL are set by the page.
      return { text: `Opened: "${tab.title}" ${tab.url}`, untrusted: true }
    }
    case "save_file": {
      if (ctx?.settings.saveFiles === false) throw new Error("Saving files is turned off in the user's settings. Give the content in the chat instead.")
      const where = await saveText(a.filename, a.content)
      return { text: `Saved to the Downloads folder: ${where}. Tell the user the file name.` }
    }
    case "tabs":
      if (a.action === "new") await guardSite(ctx, -1, urlTarget(a.url))
      if (a.action === "new" || a.action === "close") await guardReview(ctx, tabs.tabId ?? -1, `tabs ${a.action}`, String(a.url ?? a.tab_id ?? ""))
      return tabsTool(tabs, a)
    case "dialog": {
      const open = B.pendingDialog(tabId)
      await guardReview(ctx, tabId, "dialog", `${a.action}: ${open?.message ?? ""}`.slice(0, 120))
      await B.handleDialog(tabId, a.action === "accept", typeof a.text === "string" ? a.text : undefined)
      return { text: `${a.action === "accept" ? "Accepted" : "Dismissed"} the ${open?.type ?? ""} dialog.`.replace("  ", " ") }
    }
    case "handoff": {
      const message = String(a.message ?? "").trim()
      if (!message) throw new Error("message is required.")
      if (!ctx) throw new Error("handoff is not available.")
      await ctx.handoff(message)
      return { text: "The user says they are done. Call read_page to see the current state." }
    }
    case "wait": {
      const s = Math.min(10, Math.max(0, Number(a.seconds ?? 1) || 0))
      await B.pause(tabId, s * 1000)
      return { text: `Waited ${s}s.` }
    }
    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}

export async function tabsTool(tabs: SessionTabs, a: Args): Promise<ToolResult> {
  switch (a.action) {
    case "list":
      return { text: await tabs.list(), untrusted: true }
    case "switch": {
      const t = await tabs.switchTo(Number(a.tab_id))
      return { text: `Switched to tab id=${t.id} "${t.title}"`, untrusted: true }
    }
    case "new": {
      const t = await tabs.open(a.url)
      return { text: `Opened new tab id=${t.id} "${t.title}" ${t.url}`, untrusted: true }
    }
    case "close": {
      const id = Number(a.tab_id ?? tabs.tabId)
      await tabs.close(id)
      return { text: `Closed tab ${id}` }
    }
    default:
      throw new Error(`Invalid action: ${String(a.action)}`)
  }
}
