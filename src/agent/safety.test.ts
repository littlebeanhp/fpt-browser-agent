import { describe, expect, it } from "vitest"
import { classify, matches, normalize } from "@/agent/hitl"
import { redactUrl, redactUrlsIn } from "@/agent/security"
import { checkSite } from "@/agent/site-policy"
import { mimeOf, safeFilename } from "@/agent/save-file"
import { parseHosts } from "@/shared/settings"

describe("hitl", () => {
  it("normalizes diacritics and đ", () => expect(normalize("Thanh toán  ĐƠN-hàng!")).toBe("thanh toan don hang"))
  it("matches whole-word runs, and whole labels for =phrases", () => {
    expect(matches("thanh toán", "Thanh toán ngay")).toBe(true)
    expect(matches("=gửi", "Gửi")).toBe(true)
    expect(matches("=gửi", "Gửi ngay cho tôi")).toBe(false)
    expect(matches("pay", "Payment history")).toBe(false)
  })
  it.each([
    ["Đặt hàng", "shop.vn", "purchase"],
    ["Send", "mail.example.com", "send_message"],
    ["Xóa vĩnh viễn", "x.com", "delete"],
    ["Đổi mật khẩu", "x.com", "account_change"],
  ])("asks for %s", (name, host, category) => expect(classify({ name, role: "button" }, host)).toBe(category))
  it("asks for any button on a bank, but not for its text fields", () => {
    expect(classify({ name: "Xem sao kê", role: "button" }, "ebank.vietcombank.com.vn")).toBe("sensitive_site")
    expect(classify({ name: "Số tài khoản", role: "textbox(text)" }, "ebank.vietcombank.com.vn")).toBeUndefined()
  })
  it("lets ordinary buttons through", () => expect(classify({ name: "Tìm kiếm", role: "button" }, "google.com")).toBeUndefined())
})

describe("redaction", () => {
  it("masks secret params, credentials and fragment tokens", () => {
    const u = redactUrl("https://u:p@a.com/x?token=abc&q=hello&session_id=9#access_token=zzz")
    expect(u).not.toMatch(/abc|zzz|u:p|=9/)
    expect(u).toContain("q=hello")
  })
  it("leaves clean URLs untouched and handles URLs inside text", () => {
    expect(redactUrl("https://a.com/x?q=1")).toBe("https://a.com/x?q=1")
    expect(redactUrlsIn('link href="https://a.com/cb?code=SECRET" ok')).not.toContain("SECRET")
  })
})

describe("site policy", () => {
  const rules = { blockedHosts: ["bad.com"], allowedHosts: [] as string[] }
  it("blocks a host and its subdomains", () => {
    expect(() => checkSite("https://a.bad.com/x", rules)).toThrow(/blocked/)
    expect(() => checkSite("https://notbad.com", rules)).not.toThrow()
  })
  it("an allow list is exclusive", () => {
    const only = { blockedHosts: [], allowedHosts: ["ok.com"] }
    expect(() => checkSite("https://www.ok.com", only)).not.toThrow()
    expect(() => checkSite("https://other.com", only)).toThrow(/allowed/)
  })
  it("ignores non-web URLs and parses host lists", () => {
    expect(() => checkSite("about:blank", { blockedHosts: [], allowedHosts: ["ok.com"] })).not.toThrow()
    expect(parseHosts("https://A.com/x, *.b.com\nA.com")).toEqual(["a.com", "b.com"])
  })
})

describe("save file names", () => {
  it("keeps files inside the folder and under a known extension", () => {
    expect(safeFilename("../../etc/passwd.txt")).toBe("passwd.txt")
    expect(safeFilename("C:\\Users\\x\\báo cáo.md")).toBe("báo cáo.md")
    expect(safeFilename(".hidden.csv")).toBe("hidden.csv")
    expect(safeFilename("notes")).toBe("notes.txt")
    expect(() => safeFilename("run.exe")).toThrow(/Cannot save/)
    expect(() => safeFilename("  ")).toThrow()
  })
  it("knows its mime types", () => {
    expect(mimeOf("a.csv")).toBe("text/csv")
    expect(mimeOf("a.md")).toBe("text/markdown")
  })
})
