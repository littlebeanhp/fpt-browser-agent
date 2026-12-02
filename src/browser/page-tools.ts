// Reading the page (snapshot, text), refs, <select>, and the secret-field guard.
import { PageDataError } from "@/agent/security"
import { checkAborted, inPage } from "@/browser/cdp"
import { snapshotInPage } from "@/browser/snapshot-in-page"

type Refs = { __fptAgentRefs?: Map<number, Element> }

export async function snapshot(tabId: number, maxItems = 250): Promise<string> {
  try {
    return (await inPage(tabId, snapshotInPage, [maxItems])) ?? "Could not read the page."
  } catch (e) {
    checkAborted(tabId)
    return `Could not read the page: ${(e as Error)?.message ?? e}`
  }
}

export async function pageText(tabId: number, maxChars = 12000): Promise<string> {
  try {
    const text = await inPage(
      tabId,
      (max: number) => {
        const t = (document.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n").trim()
        return `URL: ${location.href}\nTitle: ${document.title}\n\n${t.slice(0, max)}${t.length > max ? "\n…(truncated)" : ""}`
      },
      [maxChars],
    )
    return text ?? "Could not read the page."
  } catch (e) {
    checkAborted(tabId)
    return `Could not read the page: ${(e as Error)?.message ?? e}`
  }
}

/** Scrolls the ref'd element into view and returns its centre in CSS px. */
export async function resolveRef(tabId: number, ref: number): Promise<{ x: number; y: number }> {
  const res = await inPage(
    tabId,
    (id: number) => {
      const el = (globalThis as Refs).__fptAgentRefs?.get(id)
      if (!el || !el.isConnected) return { error: `ref [${id}] no longer exists — call read_page again.` }
      el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" })
      const r = el.getBoundingClientRect()
      // Hidden now (closed menu, collapsed panel): clicking its centre would hit whatever is at (0, 0).
      if (r.width < 1 || r.height < 1) return { error: `ref [${id}] is hidden — open the part that contains it or call read_page again.` }
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    },
    [ref],
  )
  if (!res) throw new Error(`ref [${ref}] not found`)
  if ("error" in res) throw new Error(res.error)
  return res
}

export async function selectOption(tabId: number, ref: number, value: string): Promise<{ selected: string }> {
  const res = await inPage(
    tabId,
    (id: number, wanted: string) => {
      const el = (globalThis as Refs).__fptAgentRefs?.get(id)
      if (!el || el.tagName !== "SELECT") return { error: `ref [${id}] is not a <select>.`, page: false }
      const sel = el as HTMLSelectElement
      const w = String(wanted).trim().toLowerCase()
      const opt =
        [...sel.options].find((o) => o.value.toLowerCase() === w || o.text.trim().toLowerCase() === w) ??
        [...sel.options].find((o) => o.text.trim().toLowerCase().includes(w))
      if (!opt) {
        const all = [...sel.options].map((o) => o.text.trim()).join(" | ")
        return { error: `No option "${wanted}". Options: ${all}`, page: true }
      }
      sel.value = opt.value
      sel.dispatchEvent(new Event("input", { bubbles: true }))
      sel.dispatchEvent(new Event("change", { bubbles: true }))
      return { selected: opt.text.trim() }
    },
    [ref, value],
  )
  if (!res) throw new Error(`ref [${ref}] not found`)
  // The option list is page text: it must reach the model as untrusted data.
  if ("error" in res) throw res.page ? new PageDataError(res.error) : new Error(res.error)
  return res
}

interface FrameFocus {
  top: boolean
  /** The focused element of this document is an <iframe> (focus is inside a child frame). */
  inChild: boolean
  kind: string
}

/**
 * Runs in every frame. Self-contained (keep the secret tests in sync with snapshot-in-page.ts).
 * camelCase names are split first, so "otpCode" and "user_password" match too.
 */
function focusInFrame(): FrameFocus {
  let el = document.activeElement
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
  const top = window === window.top
  const inChild = el?.tagName === "IFRAME" || el?.tagName === "FRAME"
  if (!el || (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA")) return { top, inChild, kind: "" }
  const i = el as HTMLInputElement
  const type = (i.getAttribute("type") || "").toLowerCase()
  const ac = (i.getAttribute("autocomplete") || "").toLowerCase()
  const hint = `${i.name} ${i.id} ${i.getAttribute("aria-label") || ""} ${i.placeholder || ""}`.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()
  const word = (re: string) => new RegExp(`(^|[^a-z])(${re})([^a-z]|$)`).test(hint)
  let kind = ""
  if (type === "password" || /current-password|new-password/.test(ac) || word("password|passwd|pwd|passcode|mật khẩu")) kind = "a password field"
  else if (ac === "one-time-code" || word("otp|2fa|mfa|totp")) kind = "an OTP/2FA field"
  else if (/^cc-(number|csc|exp)/.test(ac) || /card.?number|cc.?num|cvv|cvc|security.?code/.test(hint)) kind = "a payment card field"
  return { top, inChild, kind }
}

const RESTRICTED = /^(chrome|chrome-extension|chrome-untrusted|devtools|edge|view-source|about):|^https:\/\/chromewebstore\.google\.com\//

/**
 * If the focused field holds a secret (password, OTP, card number/CVC), a short description of it; else "".
 * Checks every frame: login and payment fields usually live in iframes (SSO, Stripe Elements, bank gateways).
 */
export async function focusedFieldKind(tabId: number): Promise<string> {
  let frames: FrameFocus[]
  try {
    const res = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: focusInFrame })
    frames = res.map((r) => r.result).filter((r): r is FrameFocus => !!r)
  } catch {
    // Restricted pages (chrome://, Web Store) can't be inspected, nor typed into by script anyway. Anything
    // else (a frame navigating or removed mid-check) fails closed.
    const tab = await chrome.tabs.get(tabId).catch(() => undefined)
    return RESTRICTED.test(tab?.url ?? "") ? "" : "a field that could not be checked (page still loading?)"
  }
  const top = frames.find((f) => f.top)
  if (!top) return "a field that could not be checked"
  if (!top.inChild) return top.kind
  const children = frames.filter((f) => !f.top)
  // Focus is inside a frame we could not inspect: refuse rather than type blind into it.
  if (!children.length) return "a field inside an iframe that could not be checked"
  return children.find((f) => f.kind)?.kind ?? ""
}
