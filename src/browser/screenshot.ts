// Viewport screenshots (JPEG, ≤1280px wide) and screenshot-pixel → CSS-pixel conversion.
import { sleep, withTimeout } from "@/shared/async"
import { attach, cdp } from "@/browser/cdp"
import type { LayoutMetrics, Point } from "@/browser/mouse"
import { setOverlayVisible } from "@/browser/overlay"

const MAX_SHOT_WIDTH = 1280
/** Per tab: image px per CSS px of the last screenshot. */
const shotScale = new Map<number, number>()

export interface Shot {
  dataUrl: string
  width: number
  height: number
}

export async function screenshot(tabId: number): Promise<Shot> {
  await attach(tabId)
  const metrics = await cdp<LayoutMetrics>(tabId, "Page.getLayoutMetrics")
  const vp = metrics.cssVisualViewport ?? metrics.visualViewport
  const vw = Math.round(vp.clientWidth)
  const vh = Math.round(vp.clientHeight)
  // Hide the overlay's glow while capturing so the model sees the page as it is.
  await setOverlayVisible(tabId, false)
  let dataUrl: string
  try {
    // CDP's capture waits for a new frame, which never comes while the tab isn't painted (hidden or occluded
    // window). Fall back to the window capture, which needs the tab to be the active one.
    const shot = await withTimeout(cdp<{ data: string }>(tabId, "Page.captureScreenshot", { format: "png" }), 5000)
    dataUrl = shot ? `data:image/png;base64,${shot.data}` : await captureByActivating(tabId)
  } finally {
    await setOverlayVisible(tabId, true)
  }
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob())
  const scale = Math.min(1, MAX_SHOT_WIDTH / vw)
  const w = Math.round(vw * scale)
  const h = Math.round(vh * scale)
  const canvas = new OffscreenCanvas(w, h)
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const out = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.75 })
  shotScale.set(tabId, scale)
  return { dataUrl: await blobToDataUrl(out), width: w, height: h }
}

// Several sessions may need the window capture at once; it only sees the active tab, so take turns.
let captureLock: Promise<unknown> = Promise.resolve()

function captureByActivating(tabId: number): Promise<string> {
  const job = captureLock.then(async () => {
    const tab = await chrome.tabs.get(tabId)
    const [prev] = await chrome.tabs.query({ active: true, windowId: tab.windowId })
    if (!tab.active) await chrome.tabs.update(tabId, { active: true })
    await sleep(300)
    try {
      const url = await withTimeout(chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }), 5000)
      if (!url) throw new Error("Screenshot timed out (is the tab visible?)")
      return url
    } finally {
      // Give the user back the tab they were looking at.
      if (prev?.id !== undefined && prev.id !== tabId) await chrome.tabs.update(prev.id, { active: true }).catch(() => {})
    }
  })
  captureLock = job.catch(() => {})
  return job
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

/** Screenshot pixel coordinates → CSS pixels for Input.dispatchMouseEvent. */
export function fromShot(tabId: number, x: number, y: number): Point {
  const s = shotScale.get(tabId) ?? 1
  return { x: x / s, y: y / s }
}
