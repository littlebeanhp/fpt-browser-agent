import { describe, expect, it } from "vitest"
import { parseModels, pickModel } from "@/sidepanel/lib/connection-check"
import { endpointProblem, extraHeaders, toChatUrl } from "@/shared/providers"
import { clampSteps, resolveSettings, type StoredSettings } from "@/shared/settings"

const defaults: StoredSettings = {
  provider: "token-factory", customEndpoint: "", keys: {}, model: "Qwen3.8-27B", manualModel: false,
  vision: true, autoScreenshot: true, maxSteps: 40,
  permission: "auto", confirmRisky: true, qaTools: false, redactUrls: true, stopButton: true, notify: true, saveChats: true, dialogTool: true, handoffTool: true, saveFiles: true,
  blockedHosts: [], allowedHosts: [], goalMaxTurns: 20,
}

describe("providers", () => {
  it("normalizes endpoints", () => {
    expect(toChatUrl("https://h/v1/")).toBe("https://h/v1/chat/completions")
    expect(toChatUrl("https://h/v1/chat/completions")).toBe("https://h/v1/chat/completions")
  })
  it("only sends keys over https (http for localhost)", () => {
    expect(endpointProblem("http://evil.example/v1")).toMatch(/https/)
    expect(endpointProblem("http://localhost:11434/v1")).toBe("")
    expect(endpointProblem("https://u:p@h/v1")).toMatch(/đăng nhập/)
    expect(endpointProblem("https://h/v1?x=1")).toMatch(/query/)
  })
  it("adds the OpenRouter header only for OpenRouter", () => {
    expect(extraHeaders("https://openrouter.ai/api/v1/chat/completions")).toHaveProperty("X-Title")
    expect(extraHeaders("https://openrouter.ai.evil.com/x")).toEqual({})
  })
})

describe("settings", () => {
  it("migrates pre-provider settings (keys by URL)", () => {
    const url = "https://mkp-api.fptcloud.com/v1/chat/completions"
    const s = resolveSettings({ endpoint: url, keys: { [url]: "old" } }, defaults)
    expect(s.provider).toBe("mkp")
    expect(s.apiKey).toBe("old")
  })
  it("clamps steps", () => {
    expect(clampSteps(999)).toBe(200)
    expect(clampSteps(1)).toBe(5)
    expect(clampSteps("abc")).toBe(200)
  })
  it("keeps unknown vision as undefined", () => {
    expect(resolveSettings({ provider: "custom", customEndpoint: "https://h/v1" }, defaults).modelVision).toBeUndefined()
  })
})

describe("model list", () => {
  it("tells unknown vision apart from text-only, drops non-chat models", () => {
    const models = parseModels([
      { id: "a" },
      { id: "b", architecture: { input_modalities: ["text"] }, supported_parameters: ["tools"] },
      { id: "c", architecture: { input_modalities: ["image", "text"] }, supported_parameters: ["temperature"] },
      { id: "text-embedding-3" },
    ])
    expect(models.map((m) => [m.id, m.vision, m.tools])).toEqual([["a", undefined, true], ["b", false, true], ["c", true, false]])
    expect(parseModels([{ id: "c", supported_parameters: [] }], true)).toEqual([])
    expect(pickModel(models, "zzz", "b")).toBe("b")
  })
})
