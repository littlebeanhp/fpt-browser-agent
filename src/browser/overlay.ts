// The visible agent cursor + glowing border (pointer-events: none, so it never intercepts input).
import { inPage } from "@/browser/cdp"

type Point = { x: number; y: number }
/** Labels of the on-page Stop button (translated by the panel: the page script cannot import them). */
export interface StopLabels {
  stop: string
  confirm: string
  stopped: string
}

type OverlayOp =
  | { type: "remove" }
  | { type: "visible"; visible: boolean; from?: Point; stop?: StopLabels }
  | { type: "move"; x: number; y: number; from?: Point }
  | { type: "click"; x: number; y: number }

/** Last cursor position per tab (CSS px), shared with the mouse module. */
/** Set while a run is on and the user wants the button; undefined = no button. */
let stopLabels: StopLabels | undefined
export const configureStopButton = (labels: StopLabels | undefined) => {
  stopLabels = labels
}

export const cursorPos = new Map<number, Point>()

async function overlay(tabId: number, op: OverlayOp): Promise<void> {
  try {
    await inPage(tabId, overlayInPage, [op])
  } catch {
    // Restricted pages: no overlay; CDP input still works.
  }
}

/** Runs in the page. Self-contained. */
function overlayInPage(op: OverlayOp): void {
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
      .glow{position:fixed;inset:0;box-shadow:inset 0 0 0 3px rgba(14,165,233,.9),inset 0 0 28px rgba(14,165,233,.45);
        animation:p 2s ease-in-out infinite}
      @keyframes p{50%{box-shadow:inset 0 0 0 3px rgba(14,165,233,.6),inset 0 0 14px rgba(14,165,233,.25)}}
      .cur{position:fixed;left:0;top:0;width:26px;height:26px;transform:translate(-4px,-3px);
        transition:left .4s cubic-bezier(.4,0,.2,1),top .4s cubic-bezier(.4,0,.2,1);filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
      .ring{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid #0ea5e9;
        animation:r .5s ease-out forwards}
      @keyframes r{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}
      .stop{position:fixed;right:14px;bottom:14px;pointer-events:auto;cursor:pointer;border:0;border-radius:999px;padding:8px 14px;
        font:600 13px/1 system-ui,sans-serif;color:#fff;background:#d92d20;box-shadow:0 2px 8px rgba(0,0,0,.35)}
      .stop[data-armed]{background:#912018}
      @media (prefers-reduced-motion:reduce){.glow,.ring{animation:none}.cur{transition:none}}`
    const glow = document.createElement("div")
    glow.className = "glow"
    const NS = "http://www.w3.org/2000/svg"
    const svg = document.createElementNS(NS, "svg")
    svg.setAttribute("viewBox", "0 0 24 24")
    svg.setAttribute("class", "cur")
    const path = document.createElementNS(NS, "path")
    path.setAttribute("d", "M4 2.5 L19.5 11 L12.5 13 L9 20.5 Z")
    path.setAttribute("fill", "#0ea5e9")
    path.setAttribute("stroke", "#fff")
    path.setAttribute("stroke-width", "1.6")
    path.setAttribute("stroke-linejoin", "round")
    svg.append(path)
    root.append(style, glow, svg)
    if (op.type === "visible" && op.stop) {
      const labels = op.stop
      const btn = document.createElement("button")
      btn.className = "stop"
      btn.type = "button"
      btn.textContent = labels.stop
      let timer: ReturnType<typeof setTimeout> | undefined
      btn.addEventListener("click", (e) => {
        e.stopPropagation()
        if (!btn.dataset.armed) {
          // First press only arms it, so a stray click on the page cannot stop the agent.
          btn.dataset.armed = "1"
          btn.textContent = labels.confirm
          timer = setTimeout(() => {
            delete btn.dataset.armed
            btn.textContent = labels.stop
          }, 3000)
          return
        }
        clearTimeout(timer)
        btn.disabled = true
        btn.textContent = labels.stopped
        chrome.runtime.sendMessage({ op: "stop-pressed" }).catch(() => {})
      })
      root.append(btn)
    }
    document.documentElement.append(host)
    const from = "from" in op ? op.from : undefined
    if (from) {
      svg.style.transition = "none"
      svg.style.left = `${from.x}px`
      svg.style.top = `${from.y}px`
      svg.getBoundingClientRect()
      svg.style.transition = ""
    }
  }
  const root = host.shadowRoot!
  if (op.type === "visible") {
    host.style.display = op.visible ? "" : "none"
    return
  }
  const cur = root.querySelector(".cur") as SVGElement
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

export const setOverlayVisible = (tabId: number, visible: boolean) => overlay(tabId, { type: "visible", visible })
export const removeOverlay = (tabId: number) => overlay(tabId, { type: "remove" })
export const showOverlay = (tabId: number) => overlay(tabId, { type: "visible", visible: true, from: cursorPos.get(tabId), stop: stopLabels })
export const moveOverlay = (tabId: number, x: number, y: number, from?: Point) => overlay(tabId, { type: "move", x, y, from })
export const clickOverlay = (tabId: number, x: number, y: number) => overlay(tabId, { type: "click", x, y })
