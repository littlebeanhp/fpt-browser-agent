// Firefox has no chrome.debugger (CDP). This module answers the small set of CDP commands the agent uses with
// DOM events dispatched in the page (scripting.executeScript) and tabs.captureTab for screenshots.
// Events made this way are untrusted (isTrusted = false): most sites accept them, a few strict ones do not.

type Params = Record<string, unknown>

type PageOp =
  | { kind: "mouse"; type: string; x: number; y: number; button: string; clickCount: number; deltaX: number; deltaY: number }
  | { kind: "key"; type: string; key: string; code: string; keyCode: number; modifiers: number; text?: string; commands?: string[] }
  | { kind: "text"; text: string }
  | { kind: "metrics" }

async function inPage<R>(tabId: number, op: PageOp): Promise<R | undefined> {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: pageInput, args: [op] })
  return res?.result as R | undefined
}

/** CDP-shaped answers for the commands used in src/browser. Unknown commands are a no-op. */
export async function firefoxSend(tabId: number, method: string, params: Params = {}): Promise<unknown> {
  switch (method) {
    case "Input.dispatchMouseEvent":
      return inPage(tabId, {
        kind: "mouse",
        type: String(params.type),
        x: Number(params.x) || 0,
        y: Number(params.y) || 0,
        button: String(params.button ?? "left"),
        clickCount: Number(params.clickCount) || 1,
        deltaX: Number(params.deltaX) || 0,
        deltaY: Number(params.deltaY) || 0,
      })
    case "Input.dispatchKeyEvent":
      return inPage(tabId, {
        kind: "key",
        type: String(params.type),
        key: String(params.key ?? ""),
        code: String(params.code ?? ""),
        keyCode: Number(params.windowsVirtualKeyCode) || 0,
        modifiers: Number(params.modifiers) || 0,
        text: typeof params.text === "string" ? params.text : undefined,
        commands: Array.isArray(params.commands) ? (params.commands as string[]) : undefined,
      })
    case "Input.insertText":
      return inPage(tabId, { kind: "text", text: String(params.text ?? "") })
    case "Page.getLayoutMetrics": {
      const m = await inPage<{ w: number; h: number }>(tabId, { kind: "metrics" })
      const vp = { clientWidth: m?.w ?? 1280, clientHeight: m?.h ?? 800 }
      return { cssVisualViewport: vp, visualViewport: vp }
    }
    case "Page.captureScreenshot": {
      // Firefox-only: captures a tab even when it is not the active one.
      const captureTab = (chrome.tabs as unknown as { captureTab?: (id: number, o: object) => Promise<string> }).captureTab
      if (!captureTab) return undefined
      const url = await captureTab(tabId, { format: "png" })
      return { data: url.slice(url.indexOf(",") + 1) }
    }
    default:
      return {}
  }
}

/** Runs in the page (isolated world). Self-contained. */
function pageInput(op: PageOp): unknown {
  const deepActive = (): Element | null => {
    let el = document.activeElement
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
    return el
  }
  const deepAt = (x: number, y: number): Element | null => {
    let el = document.elementFromPoint(x, y)
    while (el?.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y)
      if (!inner || inner === el) break
      el = inner
    }
    return el
  }
  const isEditable = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement | HTMLElement =>
    !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(button|submit|reset|checkbox|radio|file|image|range|color)$/i.test((el as HTMLInputElement).type)) || (el as HTMLElement).isContentEditable)

  if (op.kind === "metrics") {
    const vv = window.visualViewport
    return { w: vv?.width ?? document.documentElement.clientWidth, h: vv?.height ?? document.documentElement.clientHeight }
  }

  if (op.kind === "mouse") {
    const { x, y } = op
    const target = deepAt(x, y)
    if (!target) return false
    const btn = { left: 0, middle: 1, right: 2 }[op.button] ?? 0
    const base = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x + window.screenX, screenY: y + window.screenY, button: btn }
    const fire = (type: string, init: object = {}) => {
      const isPointer = type.startsWith("pointer")
      const Ctor = isPointer ? PointerEvent : MouseEvent
      return target.dispatchEvent(new Ctor(type, { ...base, ...(isPointer ? { pointerId: 1, pointerType: "mouse", isPrimary: true } : {}), ...init }))
    }
    const g = window as unknown as { __fptHover?: Element }
    if (op.type === "mouseMoved") {
      if (g.__fptHover !== target) {
        if (g.__fptHover?.isConnected) {
          g.__fptHover.dispatchEvent(new PointerEvent("pointerout", { ...base, relatedTarget: target }))
          g.__fptHover.dispatchEvent(new MouseEvent("mouseout", { ...base, relatedTarget: target }))
        }
        fire("pointerover")
        fire("pointerenter", { bubbles: false })
        fire("mouseover")
        fire("mouseenter", { bubbles: false })
        g.__fptHover = target
      }
      fire("pointermove")
      fire("mousemove")
      return true
    }
    if (op.type === "mousePressed") {
      fire("pointerdown", { buttons: 1 << btn })
      if (fire("mousedown", { buttons: 1 << btn, detail: op.clickCount })) {
        // Default action of mousedown: focus the nearest focusable element.
        const focusable = target.closest("input,textarea,select,button,a[href],[tabindex],[contenteditable=''],[contenteditable=true]") as HTMLElement | null
        if (focusable) focusable.focus({ preventScroll: true })
        else (document.activeElement as HTMLElement | null)?.blur?.()
      }
      return true
    }
    if (op.type === "mouseReleased") {
      fire("pointerup")
      fire("mouseup", { detail: op.clickCount })
      if (btn === 2) fire("contextmenu")
      else if (btn === 0) {
        // click() runs the element's default action too (follow links, toggle checkboxes, submit forms).
        const el = target as HTMLElement
        if (typeof el.click === "function" && op.clickCount === 1) el.click()
        else fire("click", { detail: op.clickCount })
        if (op.clickCount === 2) {
          fire("dblclick", { detail: 2 })
          if (isEditable(target) && "select" in target) (target as HTMLInputElement).select()
        }
      } else fire("auxclick")
      return true
    }
    if (op.type === "mouseWheel") {
      const wheelOk = target.dispatchEvent(new WheelEvent("wheel", { ...base, deltaX: op.deltaX, deltaY: op.deltaY, deltaMode: 0 }))
      if (!wheelOk) return true
      // Scroll the nearest scrollable ancestor, else the page.
      let el: Element | null = target
      while (el && el !== document.documentElement) {
        const s = getComputedStyle(el)
        const canY = /(auto|scroll|overlay)/.test(s.overflowY) && el.scrollHeight > el.clientHeight
        const canX = /(auto|scroll|overlay)/.test(s.overflowX) && el.scrollWidth > el.clientWidth
        if ((op.deltaY && canY) || (op.deltaX && canX)) {
          el.scrollBy({ left: op.deltaX, top: op.deltaY, behavior: "instant" })
          return true
        }
        el = el.parentElement ?? ((el.getRootNode() as ShadowRoot).host || null)
      }
      window.scrollBy({ left: op.deltaX, top: op.deltaY, behavior: "instant" })
      return true
    }
    return false
  }

  const insert = (text: string): boolean => {
    const el = deepActive()
    if (!el || !isEditable(el)) return false
    // execCommand fires real beforeinput/input events and keeps undo history (inputs, textareas, contenteditable).
    if (document.execCommand("insertText", false, text)) return true
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      const f = el as HTMLInputElement
      const start = f.selectionStart ?? f.value.length
      const end = f.selectionEnd ?? f.value.length
      f.setRangeText(text, start, end, "end")
      f.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: text }))
      return true
    }
    return false
  }

  if (op.kind === "text") return insert(op.text)

  // Keyboard
  const target = deepActive() ?? document.body
  const mods = { altKey: !!(op.modifiers & 1), ctrlKey: !!(op.modifiers & 2), metaKey: !!(op.modifiers & 4), shiftKey: !!(op.modifiers & 8) }
  const init = { bubbles: true, cancelable: true, composed: true, key: op.key, code: op.code, keyCode: op.keyCode, which: op.keyCode, ...mods }
  if (op.type === "keyUp") {
    target.dispatchEvent(new KeyboardEvent("keyup", init))
    return true
  }
  if (!target.dispatchEvent(new KeyboardEvent("keydown", init))) return true // the page handled it
  if (op.text && op.text !== "\r") target.dispatchEvent(new KeyboardEvent("keypress", { ...init, charCode: op.text.charCodeAt(0) }))

  for (const cmd of op.commands ?? []) {
    if (cmd === "selectAll" && target && "select" in target && isEditable(target)) (target as HTMLInputElement).select()
    else document.execCommand(cmd)
  }
  if (op.commands?.length) return true

  // Default actions a real key press would have.
  switch (op.key) {
    case "Enter": {
      if (target.tagName === "TEXTAREA" || (target as HTMLElement).isContentEditable) {
        document.execCommand("insertLineBreak") || insert("\n")
      } else if (target.tagName === "INPUT") {
        const form = (target as HTMLInputElement).form
        if (form) form.requestSubmit()
      } else if (target instanceof HTMLElement && /^(A|BUTTON|SUMMARY)$/.test(target.tagName)) target.click()
      return true
    }
    case " ":
      if (isEditable(target)) insert(" ")
      else if (target instanceof HTMLElement && (/^(BUTTON|SUMMARY)$/.test(target.tagName) || (target as HTMLInputElement).type === "checkbox" || (target as HTMLInputElement).type === "radio")) target.click()
      else window.scrollBy({ top: (mods.shiftKey ? -0.85 : 0.85) * innerHeight, behavior: "instant" })
      return true
    case "Backspace":
      if (isEditable(target)) document.execCommand("delete")
      return true
    case "Delete":
      if (isEditable(target)) document.execCommand("forwardDelete")
      return true
    case "Tab": {
      const all = [...document.querySelectorAll<HTMLElement>("input,textarea,select,button,a[href],[tabindex]:not([tabindex='-1']),[contenteditable=true]")].filter(
        (e) => !(e as HTMLInputElement).disabled && e.getClientRects().length > 0,
      )
      const i = all.indexOf(target as HTMLElement)
      const next = all[(i + (mods.shiftKey ? -1 : 1) + all.length) % all.length]
      next?.focus()
      return true
    }
    case "PageDown":
    case "PageUp":
      if (!isEditable(target)) window.scrollBy({ top: (op.key === "PageDown" ? 0.85 : -0.85) * innerHeight, behavior: "instant" })
      return true
    case "Home":
    case "End":
      if (!isEditable(target)) window.scrollTo({ top: op.key === "End" ? document.documentElement.scrollHeight : 0, behavior: "instant" })
      return true
    case "ArrowDown":
    case "ArrowUp":
      if (!isEditable(target) && target.tagName !== "SELECT") window.scrollBy({ top: op.key === "ArrowDown" ? 40 : -40, behavior: "instant" })
      return true
    case "Escape":
      return true
  }
  if (op.text && !(op.modifiers & 7) && isEditable(target)) insert(op.text)
  return true
}
