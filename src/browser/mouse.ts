// Real mouse input through CDP: a smooth pointer path, then press/release.
import { attach, cdp, pause } from "@/browser/cdp"
import { clickOverlay, cursorPos, moveOverlay } from "@/browser/overlay"

export type Point = { x: number; y: number }
type Button = "left" | "right" | "middle"

const mouse = (tabId: number, params: object) => cdp(tabId, "Input.dispatchMouseEvent", params)

async function moveTo(tabId: number, x: number, y: number, buttons = 0): Promise<void> {
  const from = cursorPos.get(tabId) ?? { x: x - 120, y: y - 80 }
  await moveOverlay(tabId, x, y, from)
  // A real pointer path, so hover menus and drag targets see the movement.
  const steps = 8
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const e = t * t * (3 - 2 * t)
    await mouse(tabId, {
      type: "mouseMoved",
      x: from.x + (x - from.x) * e,
      y: from.y + (y - from.y) * e,
      buttons,
      button: buttons ? "left" : "none",
    })
    await pause(tabId, 40)
  }
  cursorPos.set(tabId, { x, y })
}

export async function hover(tabId: number, x: number, y: number): Promise<void> {
  await attach(tabId)
  await moveTo(tabId, x, y)
}

export async function click(tabId: number, x: number, y: number, opts: { button?: Button; clickCount?: number } = {}): Promise<void> {
  const button = opts.button ?? "left"
  const clickCount = opts.clickCount ?? 1
  await attach(tabId)
  await moveTo(tabId, x, y)
  await clickOverlay(tabId, x, y)
  const mask = { left: 1, right: 2, middle: 4 }[button] ?? 1
  for (let i = 1; i <= clickCount; i++) {
    await mouse(tabId, { type: "mousePressed", x, y, button, buttons: mask, clickCount: i })
    await pause(tabId, 30)
    await mouse(tabId, { type: "mouseReleased", x, y, button, buttons: 0, clickCount: i })
    await pause(tabId, 50)
  }
}

export async function drag(tabId: number, from: Point, to: Point): Promise<void> {
  await attach(tabId)
  await moveTo(tabId, from.x, from.y)
  await mouse(tabId, { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 })
  try {
    await pause(tabId, 80)
    await moveTo(tabId, to.x, to.y, 1)
    await pause(tabId, 80)
  } finally {
    // Never leave the button held down, even when the drag is cancelled.
    await chrome.debugger
      .sendCommand({ tabId }, "Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 })
      .catch(() => {})
  }
}

export async function scroll(tabId: number, x: number, y: number, deltaX: number, deltaY: number): Promise<void> {
  await attach(tabId)
  await moveTo(tabId, x, y)
  await mouse(tabId, { type: "mouseWheel", x, y, deltaX, deltaY })
  await pause(tabId, 400)
}

export async function viewportCenter(tabId: number): Promise<Point> {
  const m = await cdp<LayoutMetrics>(tabId, "Page.getLayoutMetrics")
  const vp = m.cssVisualViewport ?? m.visualViewport
  return { x: vp.clientWidth / 2, y: vp.clientHeight / 2 }
}

export interface LayoutMetrics {
  cssVisualViewport?: { clientWidth: number; clientHeight: number }
  visualViewport: { clientWidth: number; clientHeight: number }
}
