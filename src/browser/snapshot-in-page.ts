/**
 * Runs in the page (isolated world) through chrome.scripting: must stay self-contained (no imports, no outer
 * references). Lists interactive elements with numeric refs, stored in globalThis.__fptAgentRefs.
 * Refs are stable for the document's lifetime: an element keeps its number across snapshots, so a ref the
 * model read earlier can never silently point at a different element after the page re-renders.
 */
export function snapshotInPage(maxItems: number): string {
  const g = globalThis as unknown as { __fptAgentRefs?: Map<number, Element>; __fptAgentIds?: WeakMap<Element, number>; __fptAgentNext?: number }
  const refs = (g.__fptAgentRefs ??= new Map<number, Element>())
  const ids = (g.__fptAgentIds ??= new WeakMap<Element, number>())
  for (const [id, el] of refs) if (!el.isConnected) refs.delete(id)
  const refOf = (el: Element) => {
    let id = ids.get(el)
    if (id === undefined) {
      id = g.__fptAgentNext = (g.__fptAgentNext ?? 0) + 1
      ids.set(el, id)
    }
    refs.set(id, el)
    return id
  }
  const TAGS = new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY"])
  const ROLES = new Set([
    "button", "link", "checkbox", "radio", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option",
    "switch", "textbox", "combobox", "searchbox", "slider", "spinbutton", "treeitem", "listbox", "gridcell",
  ])
  const POINTER_TAGS = new Set(["DIV", "SPAN", "LI", "IMG", "SVG", "TD", "I", "P", "H1", "H2", "H3", "H4", "LABEL"])
  const INPUT_ROLES: Record<string, string> = {
    checkbox: "checkbox", radio: "radio", button: "button", submit: "button", reset: "button", range: "slider",
    search: "searchbox", file: "file-upload", image: "button",
  }
  const vw = innerWidth
  const vh = innerHeight
  const clean = (s: string | null | undefined, n = 80) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n)
  const cursor = new Map<Element, string>()
  const cursorOf = (el: Element) => {
    let c = cursor.get(el)
    if (c === undefined) cursor.set(el, (c = getComputedStyle(el).cursor))
    return c
  }

  const isVisible = (el: Element, r: DOMRect) => {
    if (r.width < 2 || r.height < 2) return false
    const s = getComputedStyle(el)
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05
  }
  const roleOf = (el: HTMLElement) => {
    const r = el.getAttribute("role")
    if (r) return r
    const t = el.tagName
    if (t === "A") return "link"
    if (t === "BUTTON" || t === "SUMMARY") return "button"
    if (t === "SELECT") return "select"
    if (t === "TEXTAREA") return "textbox"
    if (t === "INPUT") {
      const ty = ((el as HTMLInputElement).type || "text").toLowerCase()
      return INPUT_ROLES[ty] ?? `textbox(${ty})`
    }
    if (el.isContentEditable) return "textbox(rich)"
    return "clickable"
  }
  const nameOf = (el: HTMLElement) => {
    const label = el.getAttribute("aria-label")
    if (label) return clean(label)
    const by = el.getAttribute("aria-labelledby")
    if (by) {
      const t = clean(by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" "))
      if (t) return t
    }
    const labels = (el as HTMLInputElement).labels
    if (labels?.length) {
      // A wrapping <label> also contains the control's own text (a select's options): drop it.
      const own = el.textContent ?? ""
      const t = clean([...labels].map((l) => (l.textContent ?? "").replace(own, "")).join(" "))
      if (t) return t
    }
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      const i = el as HTMLInputElement
      return clean(i.placeholder || i.title || i.name || i.id)
    }
    const text = clean(el.innerText || el.textContent)
    if (text) return text
    const img = el.querySelector?.("img[alt]") as HTMLImageElement | null
    return clean(el.title || el.getAttribute("alt") || img?.alt || el.getAttribute("name") || "")
  }
  const interactive = (el: Element) => {
    if (TAGS.has(el.tagName)) return !(el.tagName === "INPUT" && (el as HTMLInputElement).type === "hidden")
    const r = el.getAttribute("role")
    if (r && ROLES.has(r)) return true
    const ce = el.getAttribute("contenteditable")
    if (ce === "true" || ce === "") return true
    if (el.hasAttribute("onclick")) return true
    const ti = el.getAttribute("tabindex")
    return ti !== null && Number(ti) >= 0 && el.tagName !== "BODY"
  }
  const pointerish = (el: Element) => {
    if (!POINTER_TAGS.has(el.tagName.toUpperCase()) || cursorOf(el) !== "pointer") return false
    if (el.parentElement && cursorOf(el.parentElement) === "pointer") return false
    return !el.closest("a,button,[role=button],[role=link],input,select,textarea,label")
  }

  // Same tests as focusInFrame in page-tools.ts (functions injected into pages can't share code).
  const isSecret = (i: HTMLInputElement) => {
    const ac = (i.getAttribute("autocomplete") || "").toLowerCase()
    const hint = `${i.name} ${i.id} ${i.getAttribute("aria-label") || ""} ${i.placeholder || ""}`.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()
    const word = (re: string) => new RegExp(`(^|[^a-z])(${re})([^a-z]|$)`).test(hint)
    return (
      i.type === "password" || /password|one-time-code|^cc-(number|csc|exp)/.test(ac) ||
      word("password|passwd|pwd|passcode|mật khẩu|otp|2fa|mfa|totp") || /card.?number|cc.?num|cvv|cvc|security.?code/.test(hint)
    )
  }

  const found: { el: HTMLElement; inView: boolean }[] = []
  let walked = 0
  const walk = (root: Node) => {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
    let el: Element | null
    while ((el = tw.nextNode() as Element | null) && walked < 20000) {
      walked++
      if (el.shadowRoot) walk(el.shadowRoot)
      if (el.id === "__fpt_agent_overlay") continue
      if (!interactive(el) && !pointerish(el)) continue
      const r = el.getBoundingClientRect()
      if (!isVisible(el, r)) continue
      found.push({ el: el as HTMLElement, inView: r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw })
    }
  }
  walk(document)

  const ordered = [...found.filter((f) => f.inView), ...found.filter((f) => !f.inView)].slice(0, maxItems)
  const lines = ordered.map(({ el, inView }) => {
    const id = refOf(el)
    let line = `[${id}] ${roleOf(el)} "${nameOf(el)}"`
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      const i = el as HTMLInputElement
      if (i.type === "checkbox" || i.type === "radio") line += i.checked ? " (checked)" : " (unchecked)"
      else if (i.value) line += isSecret(i) ? ' value="••••"' : ` value="${clean(i.value, 60)}"`
    }
    if (el.tagName === "SELECT") {
      const s = el as HTMLSelectElement
      const opts = [...s.options].slice(0, 15).map((o) => clean(o.text, 30))
      line += ` selected="${clean(s.selectedOptions[0]?.text, 40)}" options=[${opts.join(" | ")}]`
    }
    if (el.getAttribute("aria-expanded")) line += ` expanded=${el.getAttribute("aria-expanded")}`
    if (el.getAttribute("aria-checked")) line += ` checked=${el.getAttribute("aria-checked")}`
    if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") line += " (disabled)"
    const href = el.tagName === "A" ? el.getAttribute("href") : null
    if (href && !href.startsWith("javascript")) line += ` href="${clean(href, 70)}"`
    if (!inView) line += " (off-screen)"
    return line
  })

  const iframes = [...document.querySelectorAll("iframe")].filter((f) => {
    const r = f.getBoundingClientRect()
    return r.width > 50 && r.height > 50
  }).length
  const se = document.scrollingElement || document.documentElement
  const head = [
    `URL: ${location.href}`,
    `Title: ${document.title}`,
    `Viewport: ${vw}x${vh} CSS px, vertical scroll ${Math.round(se.scrollTop)}/${Math.max(0, se.scrollHeight - vh)}`,
    iframes ? `${iframes} iframe(s) on the page (elements inside iframes have no ref; use screenshot + coordinates).` : "",
    `Interactive elements (${found.length} total, ${ordered.length} shown):`,
  ].filter(Boolean)
  return [...head, ...lines].join("\n")
}
