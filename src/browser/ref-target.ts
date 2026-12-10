// Turns a ref into a point to act on, refusing when the agent cannot be sure what it would hit: a ref the model
// never saw in a listing, a disabled element, an element whose name no longer matches what the model expects,
// or one covered by something else (cookie banner, modal, sticky header).
import { PageDataError } from "@/agent/security"
import { inPage } from "@/browser/cdp"

export interface RefPoint {
  x: number
  y: number
  /** The element's visible name and role, for the tool result. */
  name: string
  role: string
}

export interface RefCheck {
  /** Text the element's name must contain (the model's expectation); refused when it does not. */
  expect?: string
  /** Also refuse disabled elements and elements covered by another one (clicks, typing). Default true. */
  strict?: boolean
}

type G = { __fptAgentRefs?: Map<number, Element>; __fptAgentShown?: Set<number> }

/** Runs in the page. Self-contained. */
function locate(id: number, expect: string, strict: boolean): RefPoint | { error: string; page?: boolean } {
  const g = globalThis as unknown as G
  const el = g.__fptAgentRefs?.get(id) as HTMLElement | undefined
  if (!el || !el.isConnected) return { error: `ref [${id}] no longer exists — call read_page again.` }
  if (g.__fptAgentShown && !g.__fptAgentShown.has(id)) {
    return { error: `ref [${id}] was never in a read_page listing, so its target is unknown. Find it with read_page filter="<its text>" (or page=2, 3…) and use the ref listed there.` }
  }
  const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim()
  const name = clean(el.getAttribute("aria-label")) || clean(el.innerText || el.textContent).slice(0, 120) ||
    clean((el as HTMLInputElement).placeholder || el.getAttribute("title") || (el as HTMLInputElement).value || el.getAttribute("alt")).slice(0, 120)
  const role = el.getAttribute("role") || el.tagName.toLowerCase()
  const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/\s+/g, " ").trim()
  if (expect && !fold(`${name} ${el.getAttribute("title") ?? ""} ${(el as HTMLInputElement).value ?? ""}`).includes(fold(expect))) {
    return { error: `ref [${id}] is now "${name.slice(0, 80)}", not "${expect}". The page changed: call read_page and pick the right ref.`, page: true }
  }
  if (strict && ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true")) {
    return { error: `ref [${id}] "${name.slice(0, 60)}" is disabled: complete what it needs first (required fields, a choice) or wait, then read_page.`, page: true }
  }
  el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" })
  const r = el.getBoundingClientRect()
  // Hidden now (closed menu, collapsed panel): clicking its centre would hit whatever is at (0, 0).
  if (r.width < 1 || r.height < 1) return { error: `ref [${id}] is hidden — open the part that contains it or call read_page again.` }
  // Offset of the element's (same-origin) frame in the top page.
  let ox = 0, oy = 0
  for (let w: Window | null = el.ownerDocument.defaultView; w && w !== w.parent && w.frameElement; w = w.parent) {
    const f = w.frameElement as HTMLElement
    const fr = f.getBoundingClientRect()
    ox += fr.left + f.clientLeft
    oy += fr.top + f.clientTop
  }
  // Points inside the element, centre first: the first one that really lands on it wins.
  const pts: [number, number][] = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75], [0.15, 0.2], [0.85, 0.8]]
  const root = el.getRootNode() as Document | ShadowRoot
  const owns = (hit: Element | null) =>
    !!hit && (hit === el || el.contains(hit) || hit.contains(el) || (hit as HTMLLabelElement).control === el || (el as HTMLInputElement).labels?.length && [...(el as HTMLInputElement).labels!].some((l) => l.contains(hit)))
  const fw = el.ownerDocument.defaultView ?? window
  let cover: Element | null = null
  for (const [fx, fy] of pts) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy
    if (x < 0 || y < 0 || x > fw.innerWidth || y > fw.innerHeight) continue
    const hit = root.elementFromPoint?.(x, y) ?? el.ownerDocument.elementFromPoint(x, y)
    if (!strict || owns(hit) || hit?.id === "__fpt_agent_overlay") return { x: x + ox, y: y + oy, name, role }
    cover ??= hit
  }
  if (!cover) return { x: r.left + r.width / 2 + ox, y: r.top + r.height / 2 + oy, name, role }
  const what = `<${cover.tagName.toLowerCase()}> "${clean((cover as HTMLElement).innerText || cover.getAttribute("aria-label")).slice(0, 60)}"`
  return { error: `ref [${id}] "${name.slice(0, 60)}" is covered by ${what}: a click would land on that instead. Close it first (its close/accept button, or Escape), then try again.`, page: true }
}

/** Scrolls the ref'd element into view and returns a point on it in CSS px (of the top page). */
export async function resolveRef(tabId: number, ref: number, check: RefCheck = {}): Promise<RefPoint> {
  const res = await inPage(tabId, locate, [ref, String(check.expect ?? "").trim(), check.strict !== false])
  if (!res) throw new Error(`ref [${ref}] not found`)
  // Names quoted from the page reach the model as untrusted data.
  if ("error" in res) throw res.page ? new PageDataError(res.error) : new Error(res.error)
  return res
}
