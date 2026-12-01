// Low-level browser control: Chrome DevTools Protocol (chrome.debugger) for real mouse/keyboard input and
// screenshots, chrome.scripting for the page snapshot and the visible agent cursor.

const PROTOCOL = "1.3"
const MAX_SHOT_WIDTH = 1280
const attached = new Set()
/** Per tab: image px per CSS px of the last screenshot, and the last cursor position (CSS px). */
const shotScale = new Map()
const cursorPos = new Map()

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId !== undefined) attached.delete(source.tabId)
})

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Resolves to undefined when the promise takes longer than ms. */
export function withTimeout(promise, ms) {
  let timer
  return Promise.race([promise, new Promise((r) => (timer = setTimeout(() => r(undefined), ms)))]).finally(() =>
    clearTimeout(timer),
  )
}

export async function attach(tabId) {
  if (attached.has(tabId)) return
  try {
    await chrome.debugger.attach({ tabId }, PROTOCOL)
  } catch (e) {
    const msg = String(e?.message ?? e)
    if (!/already attached/i.test(msg)) {
      throw new Error(`Không gắn được debugger vào tab (trang chrome:// hoặc Web Store không cho phép): ${msg}`)
    }
  }
  attached.add(tabId)
  await cdp(tabId, "Page.enable").catch(() => {})
  // The side panel holds the window's focus while the agent works; without this the page sees no focus and
  // typed text never reaches the focused input.
  await cdp(tabId, "Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {})
}

export async function detach(tabId) {
  if (!attached.has(tabId)) return
  attached.delete(tabId)
  await chrome.debugger.detach({ tabId }).catch(() => {})
}

export async function detachAll() {
  for (const tabId of [...attached]) await detach(tabId)
}

export async function cdp(tabId, method, params = {}) {
  await attachIfNeeded(tabId, method)
  return chrome.debugger.sendCommand({ tabId }, method, params)
}

async function attachIfNeeded(tabId, method) {
  if (method !== "Page.enable" && !attached.has(tabId)) await attach(tabId)
}

async function inPage(tabId, func, args = []) {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func, args })
  return res?.result
}

// ---------------------------------------------------------------------------------------------------------------
// Waiting for the page

export async function waitForLoad(tabId, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  await sleep(250)
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined)
    if (!tab) return
    if (tab.status === "complete") return
    await sleep(200)
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Screenshot

export async function screenshot(tabId) {
  await attach(tabId)
  const metrics = await cdp(tabId, "Page.getLayoutMetrics")
  const vp = metrics.cssVisualViewport ?? metrics.visualViewport
  const vw = Math.round(vp.clientWidth)
  const vh = Math.round(vp.clientHeight)
  // Hide the cursor overlay's glow while capturing so the model sees the page as it is.
  await setOverlayVisible(tabId, false)
  let dataUrl
  try {
    // CDP's capture waits for a new frame, which never comes while the tab isn't being painted (a hidden or
    // occluded window). Fall back to the window capture, which needs the tab to be the active one.
    const shot = await withTimeout(cdp(tabId, "Page.captureScreenshot", { format: "png", captureBeyondViewport: false }), 5000)
    if (shot) dataUrl = `data:image/png;base64,${shot.data}`
    else dataUrl = await captureByActivating(tabId)
  } finally {
    await setOverlayVisible(tabId, true)
  }
  const blob = await (await fetch(dataUrl)).blob()
  const bmp = await createImageBitmap(blob)
  const scale = Math.min(1, MAX_SHOT_WIDTH / vw)
  const w = Math.round(vw * scale)
  const h = Math.round(vh * scale)
  const canvas = new OffscreenCanvas(w, h)
  canvas.getContext("2d").drawImage(bmp, 0, 0, w, h)
  const out = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.75 })
  shotScale.set(tabId, scale)
  return { dataUrl: await blobToDataUrl(out), width: w, height: h }
}

// Several sessions may need the window capture at once; it only sees the active tab, so take turns.
let captureLock = Promise.resolve()

function captureByActivating(tabId) {
  const job = captureLock.then(async () => {
    const tab = await chrome.tabs.get(tabId)
    const [prev] = await chrome.tabs.query({ active: true, windowId: tab.windowId })
    if (!tab.active) await chrome.tabs.update(tabId, { active: true })
    await sleep(300)
    try {
      const url = await withTimeout(chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }), 5000)
      if (!url) throw new Error("Chụp màn hình bị quá thời gian (tab không hiển thị?)")
      return url
    } finally {
      // Give the user back the tab they were looking at.
      if (prev && prev.id !== tabId) await chrome.tabs.update(prev.id, { active: true }).catch(() => {})
    }
  })
  captureLock = job.catch(() => {})
  return job
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(blob)
  })
}

/** Screenshot pixel coordinates → CSS pixels for Input.dispatchMouseEvent. */
export function fromShot(tabId, x, y) {
  const s = shotScale.get(tabId) ?? 1
  return { x: x / s, y: y / s }
}

// ---------------------------------------------------------------------------------------------------------------
// Page snapshot: interactive elements with numeric refs

export async function snapshot(tabId, maxItems = 250) {
  try {
    return await inPage(tabId, snapshotInPage, [maxItems])
  } catch (e) {
    return `Không đọc được trang: ${e?.message ?? e}`
  }
}

/** Runs in the page (isolated world). Self-contained. */
function snapshotInPage(maxItems) {
  const refs = (globalThis.__fptAgentRefs = new Map())
  const TAGS = new Set(["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY"])
  const ROLES = new Set([
    "button", "link", "checkbox", "radio", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option",
    "switch", "textbox", "combobox", "searchbox", "slider", "spinbutton", "treeitem", "listbox", "gridcell",
  ])
  const POINTER_TAGS = new Set(["DIV", "SPAN", "LI", "IMG", "SVG", "TD", "I", "P", "H1", "H2", "H3", "H4", "LABEL"])
  const vw = innerWidth
  const vh = innerHeight
  const clean = (s, n = 80) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n)

  const isVisible = (el, r) => {
    if (r.width < 2 || r.height < 2) return false
    const s = getComputedStyle(el)
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05
  }
  const roleOf = (el) => {
    const r = el.getAttribute("role")
    if (r) return r
    const t = el.tagName
    if (t === "A") return "link"
    if (t === "BUTTON" || t === "SUMMARY") return "button"
    if (t === "SELECT") return "select"
    if (t === "TEXTAREA") return "textbox"
    if (t === "INPUT") {
      const ty = (el.type || "text").toLowerCase()
      return (
        { checkbox: "checkbox", radio: "radio", button: "button", submit: "button", reset: "button", range: "slider",
          search: "searchbox", file: "file-upload", image: "button" }[ty] ?? `textbox(${ty})`
      )
    }
    if (el.isContentEditable) return "textbox(rich)"
    return "clickable"
  }
  const nameOf = (el) => {
    const label = el.getAttribute("aria-label")
    if (label) return clean(label)
    const by = el.getAttribute("aria-labelledby")
    if (by) {
      const t = by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ")
      if (clean(t)) return clean(t)
    }
    if (el.labels?.length) {
      // A wrapping <label> also contains the control's own text (a select's options): drop it.
      const own = el.textContent ?? ""
      const t = clean([...el.labels].map((l) => (l.textContent ?? "").replace(own, "")).join(" "))
      if (t) return t
    }
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      return clean(el.placeholder || el.title || el.name || el.id)
    }
    const text = clean(el.innerText || el.textContent)
    if (text) return text
    const img = el.querySelector?.("img[alt]")
    return clean(el.title || el.getAttribute("alt") || img?.alt || el.getAttribute("name") || "")
  }
  const interactive = (el) => {
    if (TAGS.has(el.tagName)) return !(el.tagName === "INPUT" && el.type === "hidden")
    const r = el.getAttribute("role")
    if (r && ROLES.has(r)) return true
    if (el.getAttribute("contenteditable") === "true" || el.getAttribute("contenteditable") === "") return true
    if (el.hasAttribute("onclick")) return true
    const ti = el.getAttribute("tabindex")
    return ti !== null && Number(ti) >= 0 && el.tagName !== "BODY"
  }
  const pointerish = (el) => {
    if (!POINTER_TAGS.has(el.tagName.toUpperCase())) return false
    const parent = el.parentElement
    if (getComputedStyle(el).cursor !== "pointer") return false
    if (parent && getComputedStyle(parent).cursor === "pointer") return false
    return !el.closest("a,button,[role=button],[role=link],input,select,textarea,label")
  }

  const found = []
  let walked = 0
  const walk = (root) => {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT)
    let el
    while ((el = tw.nextNode()) && walked < 20000) {
      walked++
      if (el.shadowRoot) walk(el.shadowRoot)
      if (el.id === "__fpt_agent_overlay") continue
      if (interactive(el) || pointerish(el)) {
        const r = el.getBoundingClientRect()
        if (!isVisible(el, r)) continue
        const inView = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw
        found.push({ el, inView })
      }
    }
  }
  walk(document)

  const ordered = [...found.filter((f) => f.inView), ...found.filter((f) => !f.inView)].slice(0, maxItems)
  const lines = []
  let id = 0
  for (const { el, inView } of ordered) {
    id++
    refs.set(id, el)
    const role = roleOf(el)
    let line = `[${id}] ${role} "${nameOf(el)}"`
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      if (el.type === "checkbox" || el.type === "radio") line += el.checked ? " (checked)" : " (unchecked)"
      else if (el.value) {
        const ac = (el.getAttribute("autocomplete") || "").toLowerCase()
        const secret = el.type === "password" || /password|one-time-code|^cc-(number|csc|exp)/.test(ac)
        line += secret ? ' value="••••"' : ` value="${clean(el.value, 60)}"`
      }
    }
    if (el.tagName === "SELECT") {
      const opts = [...el.options].slice(0, 15).map((o) => clean(o.text, 30))
      line += ` selected="${clean(el.selectedOptions[0]?.text, 40)}" options=[${opts.join(" | ")}]`
    }
    if (el.getAttribute("aria-expanded")) line += ` expanded=${el.getAttribute("aria-expanded")}`
    if (el.getAttribute("aria-checked")) line += ` checked=${el.getAttribute("aria-checked")}`
    if (el.disabled || el.getAttribute("aria-disabled") === "true") line += " (disabled)"
    if (el.tagName === "A" && el.getAttribute("href") && !el.getAttribute("href").startsWith("javascript")) {
      line += ` href="${clean(el.getAttribute("href"), 70)}"`
    }
    if (!inView) line += " (ngoài màn hình)"
    lines.push(line)
  }

  const iframes = [...document.querySelectorAll("iframe")].filter((f) => {
    const r = f.getBoundingClientRect()
    return r.width > 50 && r.height > 50
  }).length
  const se = document.scrollingElement || document.documentElement
  const head = [
    `URL: ${location.href}`,
    `Tiêu đề: ${document.title}`,
    `Viewport: ${vw}x${vh} CSS px, cuộn dọc ${Math.round(se.scrollTop)}/${Math.max(0, se.scrollHeight - vh)}`,
    iframes ? `Có ${iframes} iframe (phần tử bên trong iframe không có ref; hãy dùng screenshot + toạ độ).` : "",
    `Phần tử tương tác (${found.length} tổng, hiển thị ${ordered.length}):`,
  ].filter(Boolean)
  return [...head, ...lines].join("\n")
}

export async function pageText(tabId, maxChars = 12000) {
  try {
    return await inPage(
      tabId,
      (max) => {
        const t = (document.body?.innerText ?? "").replace(/\n{3,}/g, "\n\n").trim()
        return `URL: ${location.href}\nTiêu đề: ${document.title}\n\n${t.slice(0, max)}${t.length > max ? "\n…(đã cắt bớt)" : ""}`
      },
      [maxChars],
    )
  } catch (e) {
    return `Không đọc được trang: ${e?.message ?? e}`
  }
}

/** Scrolls the ref'd element into view and returns its centre in CSS px. */
export async function resolveRef(tabId, ref) {
  const res = await inPage(
    tabId,
    (id) => {
      const el = globalThis.__fptAgentRefs?.get(id)
      if (!el || !el.isConnected) return { error: `ref [${id}] không còn tồn tại — hãy gọi read_page lại.` }
      el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" })
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, tag: el.tagName }
    },
    [ref],
  )
  if (!res) throw new Error(`Không tìm thấy ref [${ref}]`)
  if (res.error) throw new Error(res.error)
  return res
}

/**
 * If the focused field holds a secret (password, OTP, card number/CVC), returns a short description of it;
 * otherwise "". Looks through open shadow roots.
 */
export async function focusedFieldKind(tabId) {
  try {
    return (
      (await inPage(tabId, () => {
        let el = document.activeElement
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
        if (!el || (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA")) return ""
        const type = (el.getAttribute("type") || "").toLowerCase()
        const ac = (el.getAttribute("autocomplete") || "").toLowerCase()
        const hint = `${el.name} ${el.id} ${el.getAttribute("aria-label") || ""} ${el.placeholder || ""}`.toLowerCase()
        if (type === "password") return "ô mật khẩu"
        if (/current-password|new-password/.test(ac)) return "ô mật khẩu"
        if (ac === "one-time-code" || /\b(otp|2fa|mfa)\b/.test(hint)) return "ô mã OTP/2FA"
        if (/^cc-(number|csc|exp)/.test(ac) || /card.?number|cvv|cvc|security.?code/.test(hint)) return "ô thông tin thẻ thanh toán"
        return ""
      })) ?? ""
    )
  } catch {
    return "" // restricted page: CDP input is all we have; nothing to inspect
  }
}

export async function selectOption(tabId, ref, value) {
  const res = await inPage(
    tabId,
    (id, wanted) => {
      const el = globalThis.__fptAgentRefs?.get(id)
      if (!el || el.tagName !== "SELECT") return { error: `ref [${id}] không phải <select>.` }
      const w = String(wanted).trim().toLowerCase()
      const opt =
        [...el.options].find((o) => o.value.toLowerCase() === w || o.text.trim().toLowerCase() === w) ??
        [...el.options].find((o) => o.text.trim().toLowerCase().includes(w))
      if (!opt) return { error: `Không có option "${wanted}". Các option: ${[...el.options].map((o) => o.text.trim()).join(" | ")}` }
      el.value = opt.value
      el.dispatchEvent(new Event("input", { bubbles: true }))
      el.dispatchEvent(new Event("change", { bubbles: true }))
      return { selected: opt.text.trim() }
    },
    [ref, value],
  )
  if (res?.error) throw new Error(res.error)
  return res
}

// ---------------------------------------------------------------------------------------------------------------
// Visible agent cursor + glowing border (pointer-events: none, so it never intercepts input)

async function overlay(tabId, op) {
  try {
    await inPage(tabId, overlayInPage, [op])
  } catch {
    // Restricted pages: no overlay, input still works through CDP.
  }
}

function overlayInPage(op) {
  const ID = "__fpt_agent_overlay"
  let host = document.getElementById(ID)
  if (op.type === "remove") {
    host?.remove()
    return
  }
  if (!host) {
    host = document.createElement("div")
    host.id = ID
    host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;"
    const root = host.attachShadow({ mode: "open" })
    const style = document.createElement("style")
    style.textContent = `
      .glow{position:fixed;inset:0;box-shadow:inset 0 0 0 3px rgba(255,122,24,.9),inset 0 0 28px rgba(255,122,24,.45);
        animation:p 2s ease-in-out infinite}
      @keyframes p{50%{box-shadow:inset 0 0 0 3px rgba(255,122,24,.6),inset 0 0 14px rgba(255,122,24,.25)}}
      .cur{position:fixed;left:0;top:0;width:26px;height:26px;transform:translate(-4px,-3px);
        transition:left .4s cubic-bezier(.4,0,.2,1),top .4s cubic-bezier(.4,0,.2,1);filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
      .ring{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid #ff7a18;
        animation:r .5s ease-out forwards}
      @keyframes r{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}
      .hidden{display:none}`
    const glow = document.createElement("div")
    glow.className = "glow"
    const NS = "http://www.w3.org/2000/svg"
    const svg = document.createElementNS(NS, "svg")
    svg.setAttribute("viewBox", "0 0 24 24")
    svg.setAttribute("class", "cur")
    const path = document.createElementNS(NS, "path")
    path.setAttribute("d", "M4 2.5 L19.5 11 L12.5 13 L9 20.5 Z")
    path.setAttribute("fill", "#ff7a18")
    path.setAttribute("stroke", "#fff")
    path.setAttribute("stroke-width", "1.6")
    path.setAttribute("stroke-linejoin", "round")
    svg.append(path)
    root.append(style, glow, svg)
    document.documentElement.append(host)
    if (op.from) {
      svg.style.transition = "none"
      svg.style.left = `${op.from.x}px`
      svg.style.top = `${op.from.y}px`
      svg.getBoundingClientRect()
      svg.style.transition = ""
    }
  }
  const root = host.shadowRoot
  if (op.type === "visible") {
    host.style.display = op.visible ? "" : "none"
    return
  }
  const cur = root.querySelector(".cur")
  if (op.type === "move") {
    cur.style.left = `${op.x}px`
    cur.style.top = `${op.y}px`
  }
  if (op.type === "click") {
    const ring = document.createElement("div")
    ring.className = "ring"
    ring.style.left = `${op.x}px`
    ring.style.top = `${op.y}px`
    root.append(ring)
    setTimeout(() => ring.remove(), 600)
  }
}

async function setOverlayVisible(tabId, visible) {
  await overlay(tabId, { type: "visible", visible })
}

export async function removeOverlay(tabId) {
  await overlay(tabId, { type: "remove" })
}

export async function showOverlay(tabId) {
  const from = cursorPos.get(tabId)
  await overlay(tabId, { type: "visible", visible: true, from })
}

// ---------------------------------------------------------------------------------------------------------------
// Mouse

async function moveTo(tabId, x, y, buttons = 0) {
  const from = cursorPos.get(tabId) ?? { x: x - 120, y: y - 80 }
  await overlay(tabId, { type: "move", x, y, from })
  // A real pointer path, so hover menus and drag targets see the movement.
  const steps = 8
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const e = t * t * (3 - 2 * t)
    await cdp(tabId, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: from.x + (x - from.x) * e,
      y: from.y + (y - from.y) * e,
      buttons,
      button: buttons ? "left" : "none",
    })
    await sleep(40)
  }
  cursorPos.set(tabId, { x, y })
}

export async function hover(tabId, x, y) {
  await attach(tabId)
  await moveTo(tabId, x, y)
}

export async function click(tabId, x, y, { button = "left", clickCount = 1, modifiers = 0 } = {}) {
  await attach(tabId)
  await moveTo(tabId, x, y)
  await overlay(tabId, { type: "click", x, y })
  const mask = { left: 1, right: 2, middle: 4 }[button] ?? 1
  for (let i = 1; i <= clickCount; i++) {
    await cdp(tabId, "Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, buttons: mask, clickCount: i, modifiers })
    await sleep(30)
    await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, buttons: 0, clickCount: i, modifiers })
    await sleep(50)
  }
}

export async function drag(tabId, from, to) {
  await attach(tabId)
  await moveTo(tabId, from.x, from.y)
  await cdp(tabId, "Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 })
  await sleep(80)
  await moveTo(tabId, to.x, to.y, 1)
  await sleep(80)
  await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 })
}

export async function scroll(tabId, x, y, deltaX, deltaY) {
  await attach(tabId)
  await moveTo(tabId, x, y)
  await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX, deltaY })
  await sleep(400)
}

export async function viewportCenter(tabId) {
  const m = await cdp(tabId, "Page.getLayoutMetrics")
  const vp = m.cssVisualViewport ?? m.visualViewport
  return { x: vp.clientWidth / 2, y: vp.clientHeight / 2 }
}

// ---------------------------------------------------------------------------------------------------------------
// Keyboard

const KEYS = {
  enter: { key: "Enter", code: "Enter", keyCode: 13, text: "\r" },
  tab: { key: "Tab", code: "Tab", keyCode: 9 },
  escape: { key: "Escape", code: "Escape", keyCode: 27 },
  esc: { key: "Escape", code: "Escape", keyCode: 27 },
  backspace: { key: "Backspace", code: "Backspace", keyCode: 8 },
  delete: { key: "Delete", code: "Delete", keyCode: 46 },
  space: { key: " ", code: "Space", keyCode: 32, text: " " },
  arrowup: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  arrowdown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  arrowleft: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  arrowright: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  up: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  down: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  left: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  right: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  home: { key: "Home", code: "Home", keyCode: 36 },
  end: { key: "End", code: "End", keyCode: 35 },
  pageup: { key: "PageUp", code: "PageUp", keyCode: 33 },
  pagedown: { key: "PageDown", code: "PageDown", keyCode: 34 },
}
for (let i = 1; i <= 12; i++) KEYS[`f${i}`] = { key: `F${i}`, code: `F${i}`, keyCode: 111 + i }

const MODS = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, command: 4, shift: 8 }
const EDIT_COMMANDS = { a: "selectAll", c: "copy", v: "paste", x: "cut", z: "undo", y: "redo" }

function keyDef(name) {
  const k = KEYS[name.toLowerCase()]
  if (k) return k
  if (name.length === 1) {
    const upper = name.toUpperCase()
    const isLetter = /[a-z]/i.test(name)
    const isDigit = /[0-9]/.test(name)
    return {
      key: name,
      code: isLetter ? `Key${upper}` : isDigit ? `Digit${name}` : "",
      keyCode: isLetter || isDigit ? upper.charCodeAt(0) : 0,
      text: name,
    }
  }
  throw new Error(`Phím không hỗ trợ: ${name}`)
}

/** Presses one combo such as "Enter", "ctrl+a", "shift+Tab". */
export async function pressKey(tabId, combo) {
  await attach(tabId)
  const parts = combo.split("+").map((p) => p.trim()).filter(Boolean)
  const main = parts.pop()
  let modifiers = 0
  for (const m of parts) {
    const bit = MODS[m.toLowerCase()]
    if (bit === undefined) throw new Error(`Modifier không hỗ trợ: ${m}`)
    modifiers |= bit
  }
  const def = keyDef(main)
  const withCmd = modifiers & (2 | 4) && EDIT_COMMANDS[main.toLowerCase()]
  const base = { modifiers, key: def.key, code: def.code, windowsVirtualKeyCode: def.keyCode, nativeVirtualKeyCode: def.keyCode }
  const text = modifiers & (1 | 2 | 4) ? undefined : def.text
  await cdp(tabId, "Input.dispatchKeyEvent", {
    ...base,
    type: text ? "keyDown" : "rawKeyDown",
    text,
    unmodifiedText: text,
    commands: withCmd ? [EDIT_COMMANDS[main.toLowerCase()]] : undefined,
  })
  await sleep(20)
  await cdp(tabId, "Input.dispatchKeyEvent", { ...base, type: "keyUp" })
  await sleep(30)
}

export async function typeText(tabId, text) {
  await attach(tabId)
  // insertText fires real input events (works with React, Vue, contenteditable, IME-heavy sites).
  for (const chunk of text.match(/[\s\S]{1,40}/g) ?? []) {
    await cdp(tabId, "Input.insertText", { text: chunk })
    await sleep(30)
  }
}
