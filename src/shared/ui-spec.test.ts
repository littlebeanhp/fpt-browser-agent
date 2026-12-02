import { describe, expect, it } from "vitest"
import { parseUiSpec, safeUrl } from "@/shared/ui-spec"

describe("parseUiSpec", () => {
  it("keeps valid blocks, trims text, drops unsafe links and empty fields", () => {
    const spec = parseUiSpec({
      title: "  Tin AI  ",
      blocks: [
        { type: "cards", items: [{ title: "Ergo", url: "https://techcrunch.com/a", source: "TechCrunch", tags: ["AI", ""] }, { url: "https://x.y" }] },
        { type: "table", columns: ["Hãng", "Vốn"], align: ["left", "right"], rows: [["Soket", 27], ["A"]] },
        { type: "stats", items: [{ label: "Tài khoản", value: "21 triệu" }] },
        { type: "links", items: [{ title: "ok", url: "http://a.vn" }, { title: "x", url: "javascript:alert(1)" }, { title: "y", url: "https://u:p@b.vn" }] },
        { type: "callout", tone: "danger", text: "x".repeat(700) },
      ],
    })
    if (typeof spec === "string") throw new Error(spec)
    expect(spec.title).toBe("Tin AI")
    expect(spec.blocks[0]).toEqual({ type: "cards", items: [{ title: "Ergo", url: "https://techcrunch.com/a", source: "TechCrunch", tags: ["AI"] }] })
    expect(spec.blocks[1]).toEqual({ type: "table", columns: ["Hãng", "Vốn"], align: ["left", "right"], rows: [["Soket", "27"], ["A", ""]] })
    expect(spec.blocks[3]).toEqual({ type: "links", items: [{ title: "ok", url: "http://a.vn/" }] })
    const callout = spec.blocks[4]
    expect(callout.type === "callout" && [callout.tone, callout.text.length]).toEqual(["info", 600])
  })

  it("explains what is wrong so the model can retry", () => {
    expect(parseUiSpec({})).toMatch(/non-empty blocks/)
    expect(parseUiSpec({ blocks: [{ type: "chart" }] })).toMatch(/blocks\[0\]\.type must be one of/)
    expect(parseUiSpec({ blocks: [{ type: "links", items: [{ url: "file:///etc/passwd" }] }] })).toMatch(/http\(s\) url/)
  })

  it("safeUrl", () => {
    expect(safeUrl("ftp://a")).toBeUndefined()
    expect(safeUrl("https://a.vn/x?y=1")).toBe("https://a.vn/x?y=1")
  })
})
