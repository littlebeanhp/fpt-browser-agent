// Browser primitives and the agent's security guards, driven through the panel's test hooks (window.__fpt).
import fs from "node:fs"
import path from "node:path"
import { check, outDir } from "./e2e-env.mjs"

export async function primitiveTests(panel, page, tabId) {
  const r = await panel.evaluate(async (tabId) => {
    const { B } = globalThis.__fpt
    const refOf = (snap, label) => Number(snap.split("\n").find((l) => l.includes(label))?.match(/^\[(\d+)\]/)?.[1])
    const snap = await B.snapshot(tabId)
    let p = await B.resolveRef(tabId, refOf(snap, '"Bấm vào tôi"'))
    await B.click(tabId, p.x, p.y)
    p = await B.resolveRef(tabId, refOf(snap, '"Họ tên'))
    await B.click(tabId, p.x, p.y)
    await B.typeText(tabId, "Tiến Nguyễn")
    await B.pressKey(tabId, "Enter")
    await B.pressKey(tabId, "ctrl+a")
    await B.pressKey(tabId, "Backspace")
    await B.typeText(tabId, "Lan")
    await B.selectOption(tabId, refOf(snap, "select"), "Đà Nẵng")
    const shot = await B.screenshot(tabId)
    // Refs are stable: a node inserted before the button doesn't renumber it; a hidden ref is refused.
    const btnRef = refOf(snap, '"Bấm vào tôi"')
    await chrome.scripting.executeScript({ target: { tabId }, func: () => document.body.prepend(Object.assign(document.createElement("button"), { id: "extraBtn", textContent: "Nút mới chèn" })) })
    const snap2 = await B.snapshot(tabId)
    await chrome.scripting.executeScript({ target: { tabId }, func: () => (document.getElementById("extraBtn").style.display = "none") })
    const hidden = await B.resolveRef(tabId, refOf(snap2, '"Nút mới chèn"')).then(() => "OK", (e) => e.message)
    await chrome.scripting.executeScript({ target: { tabId }, func: () => document.getElementById("extraBtn").remove() })
    const stable = { before: btnRef, after: refOf(snap2, '"Bấm vào tôi"'), extra: refOf(snap2, '"Nút mới chèn"'), hidden }
    return { snap, shot: shot.dataUrl, w: shot.width, h: shot.height, stable }
  }, tabId)
  fs.writeFileSync(path.join(outDir, "shot1.jpg"), Buffer.from(r.shot.split(",")[1], "base64"))
  const state = () => page.evaluate(() => ({ log: window.__log, btn: btnOut.textContent, name: nameOut.textContent, zone: zone.textContent, cv: cvOut.textContent, far: farOut.textContent, city: city.value }))
  let s = await state()
  check("snapshot lists refs (in-page function survives the bundler)", /^\[1\] /m.test(r.snap), r.snap.split("\n").slice(0, 3).join(" / "))
  check("click is a trusted mouse event", s.btn === "đã bấm (trusted=true)", s.btn)
  check("typing Vietnamese + Enter", s.log.includes("enter:Tiến Nguyễn"), JSON.stringify(s.log))
  check("ctrl+a Backspace clears, retype", s.name === "Xin chào Lan", s.name)
  check("select option", s.city === "Đà Nẵng")
  check("refs stay stable across snapshots", r.stable.after === r.stable.before && r.stable.extra > r.stable.before, JSON.stringify(r.stable))
  check("hidden ref refused instead of clicking (0,0)", /is hidden/.test(r.stable.hidden), r.stable.hidden)
  check("screenshot size", r.w > 600, `${r.w}x${r.h}`)

  await panel.evaluate(async (tabId) => {
    const { B } = globalThis.__fpt
    const refOf = (snap, label) => Number(snap.split("\n").find((l) => l.includes(label))?.match(/^\[(\d+)\]/)?.[1])
    const [{ result: q }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      const c = cv.getBoundingClientRect(), b = box.getBoundingClientRect(), z = zone.getBoundingClientRect()
      return { cx: c.left + 170, cy: c.top + 50, bx: b.left + 40, by: b.top + 40, zx: z.left + 80, zy: z.top + 60 }
    } })
    await B.click(tabId, q.cx, q.cy)
    await B.drag(tabId, { x: q.bx, y: q.by }, { x: q.zx, y: q.zy })
    const c = await B.viewportCenter(tabId)
    await B.scroll(tabId, c.x, c.y, 0, 1500)
    const snap = await B.snapshot(tabId)
    const p = await B.resolveRef(tabId, refOf(snap, "Nút ở cuối trang"))
    await B.click(tabId, p.x, p.y)
    await B.detachAll()
  }, tabId)
  s = await state()
  check("canvas click by coordinates", s.cv === "TRÚNG ô đỏ", s.cv)
  check("drag and drop", s.zone === "ĐÃ THẢ ✓", s.zone)
  check("scroll + click off-screen element", s.far === "đã bấm nút cuối", s.far)
}

export async function securityTests(panel, page, tabId, pageUrl) {
  await page.reload()
  await page.waitForFunction(() => document.getElementById("frm").contentWindow && document.readyState === "complete")
  await new Promise((r) => setTimeout(r, 500))
  const sec = await panel.evaluate(async (tabId) => {
    const { B, Agent, executeTool } = globalThis.__fpt
    const refOf = (snap, label) => Number(snap.split("\n").find((l) => l.includes(label))?.match(/^\[(\d+)\]/)?.[1])
    const agent = new Agent({ getSettings: async () => ({}), onEvent: () => {} })
    agent.tabs.tabId = tabId
    const tryIt = (name, args) => executeTool(agent.tabs, tabId, name, args).then((r) => `OK${r.untrusted ? " [untrusted]" : ""} ${r.text}`, (e) => `ERR ${e.message}`)
    const out = { nav: {} }
    for (const url of ["javascript:alert(1)", "data:text/html,<b>x</b>", "file:///C:/Windows/win.ini", "chrome://settings", "chrome-extension://abc/x.html", "https://u:p@example.com"]) {
      out.nav[url] = await tryIt("navigate", { url })
    }
    out.newTabJs = await tryIt("tabs", { action: "new", url: "javascript:alert(1)" })
    const snap = await B.snapshot(tabId)
    out.pw = await tryIt("type", { ref: refOf(snap, '"Mật khẩu'), text: "hunter2" })
    out.pwKeys = await tryIt("key", { keys: "a b c" })
    out.otp = await tryIt("type", { ref: refOf(snap, '"Mã OTP'), text: "123456" })
    out.name = await tryIt("type", { ref: refOf(snap, '"Họ tên'), text: "An" })
    out.long = await tryIt("type", { text: "x".repeat(6000) })
    out.jsType = await tryIt("type", { ref: refOf(snap, '"Họ tên'), text: "javascript:alert(1)" })
    out.readPage = await tryIt("read_page", {})
    const fresh = await B.snapshot(tabId) // read_page above renumbered the refs
    out.badOption = await executeTool(agent.tabs, tabId, "select_option", { ref: refOf(fresh, "select"), value: "Huế" }).then(() => null, (e) => !!e.untrusted)
    // Fields inside a cross-origin iframe: click into them by coordinates, then type without a ref.
    const [{ result: f }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      const r = frm.getBoundingClientRect()
      return { x: r.left + 108, y: r.top + 23, y2: r.top + 61 }
    } })
    await B.click(tabId, f.x, f.y)
    out.framePw = await tryIt("type", { text: "hunter2" })
    await B.click(tabId, f.x, f.y2)
    out.frameName = await tryIt("type", { text: "Bình" })
    // Closing a tab the agent did not open (the user's test tab).
    out.closeUser = await tryIt("tabs", { action: "close", tab_id: tabId })
    // Stop cancels a running tool at once.
    const c = new AbortController()
    B.bindSignal(tabId, c.signal)
    const t0 = Date.now()
    setTimeout(() => c.abort(new DOMException("stopped", "AbortError")), 300)
    out.abort = await executeTool(agent.tabs, tabId, "wait", { seconds: 10 }).then(() => "finished", (e) => e.name)
    out.abortMs = Date.now() - t0
    B.bindSignal(tabId, undefined)
    await B.detachAll()
    return out
  }, tabId)
  for (const [url, res] of Object.entries(sec.nav)) check(`navigate blocked: ${url}`, res.startsWith("ERR"), res)
  check("tabs new blocks javascript:", sec.newTabJs.startsWith("ERR"), sec.newTabJs)
  check("type into password field blocked", sec.pw.startsWith("ERR"), sec.pw)
  check("key presses into password field blocked", sec.pwKeys.startsWith("ERR"), sec.pwKeys)
  check("type into OTP field blocked", sec.otp.startsWith("ERR"), sec.otp)
  check("type into normal field still works", sec.name.startsWith("OK"), sec.name)
  check("over-long text rejected", sec.long.startsWith("ERR"), sec.long)
  check("typing a javascript: URL rejected", sec.jsType.startsWith("ERR"), sec.jsType)
  check("read_page result marked untrusted", sec.readPage.startsWith("OK [untrusted]"))
  check("select_option error with page text marked untrusted", sec.badOption === true)
  check("password field inside cross-origin iframe blocked", sec.framePw.startsWith("ERR"), sec.framePw)
  check("normal field inside iframe still typeable", sec.frameName.startsWith("OK"), sec.frameName)
  check("agent can't close a tab it didn't open", sec.closeUser.startsWith("ERR"), sec.closeUser)
  check("stop aborts a running tool", sec.abort === "AbortError" && sec.abortMs < 2000, `${sec.abort} after ${sec.abortMs}ms`)
  const s = await page.evaluate(() => ({ url: location.href, pw: pw.value, otp: otp.value, }))
  check("page not navigated, secrets untouched", s.url === pageUrl && s.pw === "" && s.otp === "", JSON.stringify(s))

  const masked = await panel.evaluate(async (tabId) => {
    await chrome.scripting.executeScript({ target: { tabId }, func: () => { pw.value = "s3cret"; otp.value = "987654" } })
    return globalThis.__fpt.B.snapshot(tabId)
  }, tabId)
  check("read_page masks password/OTP values", !masked.includes("s3cret") && !masked.includes("987654"))
}
