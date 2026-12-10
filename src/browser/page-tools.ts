// Reading the page (snapshot, text), refs, <select>, and the secret-field guard.
import { PageDataError } from "@/agent/security"
import { checkAborted, inPage } from "@/browser/cdp"
import { snapshotInPage } from "@/browser/snapshot-in-page"

type Refs = { __fptAgentRefs?: Map<number, Element> }

export const SNAPSHOT_PAGE = 250

/** Interactive elements, SNAPSHOT_PAGE per page (page 1: those in view first); filter = text to search for. */
export async function snapshot(tabId: number, opts: { page?: number; filter?: string; maxItems?: number } = {}): Promise<string> {
  try {
    return (await inPage(tabId, snapshotInPage, [opts.maxItems ?? SNAPSHOT_PAGE, opts.page ?? 1, opts.filter ?? ""])) ?? "Could not read the page."
  } catch (e) {
    checkAborted(tabId)
    return `Could not read the page: ${(e as Error)?.message ?? e}`
  }
}

/** Visible text of the page from character `from`, up to maxChars; says where the next part starts. */
export async function pageText(tabId: number, from = 0, maxChars = 12000): Promise<string> {
  try {
    const text = await inPage(
      tabId,
      (start: number, max: number) => {
        const t = (document.body?.innerText ?? "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
        const a = Math.min(Math.max(0, Math.floor(start) || 0), t.length)
        // End the part at a line break near the limit rather than mid-sentence.
        let b = Math.min(t.length, a + max)
        if (b < t.length) {
          const nl = t.lastIndexOf("\n", b)
          if (nl > a + max * 0.7) b = nl
        }
        const where = a > 0 || b < t.length ? `Characters ${a}–${b} of ${t.length}.${b < t.length ? ` More: get_text from=${b}.` : " End of the page."}\n` : ""
        return `URL: ${location.href}\nTitle: ${document.title}\n${where}\n${t.slice(a, b)}`
      },
      [from, maxChars],
    )
    return text ?? "Could not read the page."
  } catch (e) {
    checkAborted(tabId)
    return `Could not read the page: ${(e as Error)?.message ?? e}`
  }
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

export interface TargetInfo {
  name: string
  role: string
  /** Host of the page the target is on. */
  host: string
}

type Where = { ref: number } | { x: number; y: number } | { focused: true }

/**
 * What an action is about to land on: the name and role of the button/link under a ref, a point, or the focus
 * (for Enter/Space: the focused button, or the submit button of the focused field's form).
 */
export async function describeTarget(tabId: number, where: Where): Promise<TargetInfo> {
  const res = await inPage(
    tabId,
    (w: Where) => {
      const refs = (globalThis as Refs).__fptAgentRefs
      let el: Element | null | undefined
      if ("ref" in w) el = refs?.get(w.ref)
      else if ("x" in w) el = document.elementFromPoint(w.x, w.y)
      else {
        el = document.activeElement
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
      }
      const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 120)
      const isButtonInput = (e: Element) => e.tagName === "INPUT" && /^(submit|button|reset|image)$/.test((e as HTMLInputElement).type)
      // A text field's value is what the user typed, not a label: only buttons are named by their value.
      const nameOf = (e: Element) =>
        clean(e.getAttribute("aria-label")) ||
        clean(e.tagName === "INPUT" || e.tagName === "TEXTAREA" ? "" : (e as HTMLElement).innerText || e.textContent) ||
        clean(isButtonInput(e) ? (e as HTMLInputElement).value : "") ||
        clean(e.getAttribute("title")) ||
        clean(e.getAttribute("placeholder")) ||
        clean(e.querySelector("img")?.getAttribute("alt"))
      const SELECTOR = "button,a,[role=button],[role=link],[role=menuitem],input[type=submit],input[type=button],summary,label"
      const host = location.hostname.toLowerCase()
      if (!el) return { name: "", role: "", host }
      let hit: Element = el.closest(SELECTOR) ?? el
      if ("focused" in w && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !isButtonInput(el)) {
        // Enter in a field submits its form: what matters is the form's submit button.
        const submit = (el as HTMLInputElement).form?.querySelector("button:not([type=button]):not([type=reset]),input[type=submit]")
        hit = submit ?? el
      }
      const tag = hit.tagName
      const role = hit.getAttribute("role") || (tag === "A" ? "link" : tag === "BUTTON" || tag === "SUMMARY" || /^(submit|button)$/.test((hit as HTMLInputElement).type) ? "button" : "other")
      return { name: nameOf(hit), role, host }
    },
    [where],
  )
  return res ?? { name: "", role: "", host: "" }
}
