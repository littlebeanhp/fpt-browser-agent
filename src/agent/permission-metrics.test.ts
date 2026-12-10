import { describe, expect, it } from "vitest"
import { permissionOf, withPermission } from "@/shared/permission"
import { resolveSettings, type StoredSettings } from "@/shared/settings"
import { MetricsRecorder } from "@/agent/run-metrics"
import { toolsFor } from "@/agent/tool-schemas"
import { attachmentNotice } from "@/agent/attachments"

const defaults = {
  provider: "token-factory", customEndpoint: "", keys: {}, model: "m", manualModel: false, vision: true, autoScreenshot: true, maxSteps: 40,
  permission: "auto", confirmRisky: true, qaTools: false, redactUrls: true, stopButton: true, notify: true, saveChats: true, dialogTool: true,
  handoffTool: true, saveFiles: true, blockedHosts: [], allowedHosts: [], goalMaxTurns: 20,
} as StoredSettings

describe("permission levels", () => {
  it("migrates the old risky-action switch", () => {
    expect(permissionOf({ confirmRisky: false })).toBe("turbo")
    expect(permissionOf({})).toBe("auto")
    expect(resolveSettings({ confirmRisky: false }, defaults).permission).toBe("turbo")
    expect(resolveSettings({ permission: "review" }, defaults)).toMatchObject({ permission: "review", confirmRisky: true })
    expect(resolveSettings(undefined, defaults).permission).toBe("auto")
  })
  it("a session level overrides the default", () => {
    const s = resolveSettings(undefined, defaults)
    expect(withPermission(s, "turbo")).toMatchObject({ permission: "turbo", confirmRisky: false })
    expect(withPermission(s, undefined).permission).toBe("auto")
  })
})

describe("run metrics", () => {
  it("counts duplicates, failures and recovery steps", () => {
    const m = new MetricsRecorder()
    m.step(100, { inputTokens: 10, outputTokens: 2 })
    expect(m.call("click", { ref: 3 })).toBeUndefined()
    m.result("click", { ref: 3 }, 50, false)
    m.step(80)
    expect(m.call("click", { ref: 3 })).toMatch(/already failed/)
    m.result("click", { ref: 3 }, 40, true)
    expect(m.call("read_page", {})).toBeUndefined()
    expect(m.call("read_page", {})).toBeUndefined()
    const s = m.snapshot()
    expect(s).toMatchObject({ steps: 2, llmMs: 180, toolMs: 90, failedCalls: 1, duplicates: 1, recoverySteps: 1, inputTokens: 10, outputTokens: 2, toolCalls: 2 })
  })
})

describe("tool gating", () => {
  const names = (o: Parameters<typeof toolsFor>[0]) => toolsFor(o).map((t) => t.function.name)
  it("offers testing tools and upload only when enabled", () => {
    expect(names({ vision: true })).not.toContain("network")
    expect(names({ vision: true })).not.toContain("upload_file")
    expect(names({ vision: true })).toContain("downloads")
    expect(names({ vision: true, qaTools: true, attachments: true })).toEqual(expect.arrayContaining(["network", "viewport", "upload_file"]))
  })
})

describe("attachments", () => {
  it("lists files and inlines text content", () => {
    const text = { name: "a.csv", type: "text/csv", size: 6, dataUrl: `data:text/csv;base64,${btoa("x,y\n1,2")}` }
    const bin = { name: "b.pdf", type: "application/pdf", size: 3, dataUrl: "data:application/pdf;base64,AAAA" }
    const n = attachmentNotice([text, bin])
    expect(n).toMatch(/"a.csv".*"b.pdf"/)
    expect(n).toContain("x,y\n1,2")
    expect(n).not.toContain("Content of \"b.pdf\"")
  })
})
