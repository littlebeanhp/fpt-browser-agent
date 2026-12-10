// Responsive testing: emulate a phone / tablet / desktop screen in the tab (CDP device metrics). The emulation
// ends when the debugger detaches (end of the request), so the user's tab is never left resized.
import { cdp } from "@/browser/cdp"

export const VIEWPORT_PRESETS = {
  mobile: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true },
  tablet: { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
} as const

export type ViewportPreset = keyof typeof VIEWPORT_PRESETS

export interface ViewportRequest {
  preset?: string
  width?: number
  height?: number
}

const clampDim = (v: unknown, fallback: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n > 0 ? Math.min(3840, Math.max(240, n)) : fallback
}

/** Applies a preset or a custom size; "reset" restores the real window. Returns a description. */
export async function setViewport(tabId: number, req: ViewportRequest): Promise<string> {
  if (req.preset === "reset") {
    await cdp(tabId, "Emulation.clearDeviceMetricsOverride")
    await cdp(tabId, "Emulation.setTouchEmulationEnabled", { enabled: false })
    return "Viewport reset to the real window size."
  }
  const base = VIEWPORT_PRESETS[(req.preset ?? "") as ViewportPreset]
  if (!base && req.width === undefined) throw new Error(`preset must be ${Object.keys(VIEWPORT_PRESETS).join(", ")} or reset; or give width and height.`)
  const m = { ...(base ?? VIEWPORT_PRESETS.desktop) }
  const width = clampDim(req.width, m.width)
  const height = clampDim(req.height, m.height)
  const mobile = base ? m.mobile : width < 768
  await cdp(tabId, "Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: base ? m.deviceScaleFactor : 1, mobile })
  await cdp(tabId, "Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 })
  return `Viewport set to ${width}x${height} CSS px (${mobile ? "mobile, touch" : "desktop"}) until the end of this request. Call read_page / screenshot to see the layout at this size.`
}
