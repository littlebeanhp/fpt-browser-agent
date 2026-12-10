// Smart DOM pagination, action confidence (never-listed / covered / changed refs), action effects, upload,
// network monitoring + fault injection, viewport emulation and permission levels.
import { check } from "./e2e-env.mjs"

export async function newFeatureTests(panel, page, tabId) {
  await page.reload()
  await page.waitForFunction(() => document.readyState === "complete")
  // A big page: 600 extra buttons, a file input, a button hidden under a banner.
  await page.evaluate(() => {
    const box = document.createElement("div")
    for (let i = 1; i <= 600; i++) box.insertAdjacentHTML("beforeend", `<button class="many" onclick="this.textContent='done ${i}'">Mục ${i}</button>`)
    box.insertAdjacentHTML("beforeend", `<input type="file" id="up" multiple><span id="upOut"></span>
      <button id="noop">Không làm gì</button><div style="position:relative"><button id="under">Nút bị che</button><div id="cover" style="position:absolute;inset:-10px;background:#fff;z-index:9">Banner cookie</div></div>`)
    document.body.append(box)
    up.onchange = () => (upOut.textContent = [...up.files].map((f) => `${f.name}:${f.size}`).join(","))
  })
  const r = await panel.evaluate(async (tabId) => {
    const { B, Agent, executeTool, runToolCall } = globalThis.__fpt
    const agent = new Agent({ getSettings: async () => ({}), onEvent: () => {} })
    agent.tabs.tabId = tabId
    const file = { name: "hoa-don.txt", type: "text/plain", size: 5, dataUrl: "data:text/plain;base64,SGVsbG8=" }
    const ctx = (extra = {}) => ({ settings: { confirmRisky: false, blockedHosts: [], allowedHosts: [], ...extra }, confirm: async () => true, handoff: async () => {}, attachments: () => [file], runStart: Date.now() })
    const run = (name, args, c = ctx()) => executeTool(agent.tabs, tabId, name, args, c).then((x) => `OK ${x.text}`, (e) => `ERR ${e.message}`)
    const refOf = (snap, label) => Number(snap.split("\n").find((l) => l.startsWith("[") && l.includes(label))?.match(/^\[(\d+)\]/)?.[1])
    const out = {}
    const p1 = await B.snapshot(tabId)
    out.header = p1.split("\n").find((l) => l.startsWith("Interactive elements"))
    out.p1Has590 = p1.includes('"Mục 590"')
    // A ref that exists in the page but was never listed is refused.
    const all = await B.inPage(tabId, () => [...globalThis.__fptAgentRefs.keys()].length, [])
    const filtered = await B.snapshot(tabId, { filter: "Mục 590" })
    out.filtered = filtered.split("\n").filter((l) => l.startsWith("[")).length
    const ref590 = refOf(filtered, '"Mục 590"')
    out.click590 = await run("click", { ref: ref590, expect: "Mục 590" })
    out.wrongExpect = await run("click", { ref: ref590, expect: "Xoá tất cả" })
    out.never = await run("click", { ref: ref590 + 1000 })
    out.page2 = (await B.snapshot(tabId, { page: 2 })).split("\n").find((l) => l.startsWith("Interactive elements"))
    const under = refOf(await B.snapshot(tabId, { filter: "Nút bị che" }), "Nút bị che")
    out.covered = await run("click", { ref: under })
    // Effects: a click that changes the page vs one that changes nothing.
    const settings = { vision: false, autoScreenshot: false }
    const call = (name, args) => runToolCall(agent.tabs, name, args, settings, new AbortController().signal, ctx()).then((x) => x.text, (e) => `ERR ${e.message}`)
    const snap = await B.snapshot(tabId, { filter: "Mục 12" })
    out.effectChange = await call("click", { ref: refOf(snap, '"Mục 12"') })
    out.effectNone = await call("click", { ref: refOf(await B.snapshot(tabId, { filter: "Không làm gì" }), "Không làm gì") })
    out.effectField = await call("click", { ref: refOf(await B.snapshot(tabId, { filter: "Họ tên" }), "Họ tên") })
    // Upload an attached file into the file input.
    const upRef = refOf(await B.snapshot(tabId, { filter: "file-upload" }), "file-upload")
    out.upload = await run("upload_file", { ref: upRef, files: ["hoa-don"] })
    out.uploadMissing = await run("upload_file", { ref: upRef, files: ["khong-co.pdf"] })
    // Network: fault injection on matching requests, and the log.
    out.fault = await run("network", { action: "fault", url_pattern: "*fault-probe*", fault: "status", status: 503 })
    out.probe = await B.inPage(tabId, () => fetch("/fault-probe?x=1").then((r) => r.status, (e) => String(e)), [])
    out.log = await run("network", { action: "log", failed_only: true })
    out.reset = await run("network", { action: "reset" })
    out.afterReset = await B.inPage(tabId, () => fetch("/fault-probe?x=2").then((r) => r.status, (e) => String(e)), [])
    // Viewport emulation.
    out.vp = await run("viewport", { preset: "mobile" })
    out.vpWidth = await B.inPage(tabId, () => screen.width, [])
    await run("viewport", { preset: "reset" })
    out.vpBack = await B.inPage(tabId, () => screen.width, [])
    // Permission levels: review asks before typing/navigation; turbo never asks.
    const asked = []
    const ask = (level) => ({ ...ctx({ permission: level, confirmRisky: level !== "turbo" }), confirm: async (q) => (asked.push(`${level}:${q.category}:${q.tool}`), false) })
    out.review = await run("type", { text: "x", ref: refOf(await B.snapshot(tabId, { filter: "Họ tên" }), "Họ tên") }, ask("review"))
    const pay = () => B.snapshot(tabId, { filter: "Thanh toán" }).then((s) => refOf(s, "Thanh toán"))
    out.turbo = await run("click", { ref: await pay() }, ask("turbo"))
    out.asked = asked
    out.all = all
    return out
  }, tabId)
  check("read_page pages a big page and says how to see more", /total; showing 1–250 \(page 1\/3\)\. More: read_page page=2/.test(r.header ?? ""), r.header)
  check("page 2 continues the listing", /showing 251–500 \(page 2\/3\)/.test(r.page2 ?? ""), r.page2)
  check("filter finds an element beyond page 1", !r.p1Has590 && r.filtered === 1, `p1Has590=${r.p1Has590} filtered=${r.filtered}`)
  check("click with matching expect goes through", r.click590.startsWith('OK Clicked ref') && r.click590.includes("Mục 590"), r.click590)
  check("click refused when the ref names something else", /is now "done 590", not "Xoá tất cả"/.test(r.wrongExpect), r.wrongExpect)
  check("unknown / never-listed ref refused", /^ERR ref \[\d+\] (no longer exists|was never in a read_page listing)/.test(r.never), r.never)
  check("covered element refused, naming the cover", /covered by <div> "Banner cookie"/.test(r.covered), r.covered)
  check("action reports its effect", /Effect: the page updated/.test(r.effectChange), r.effectChange.replace(/\n/g, " / "))
  check("click with no effect says NO change", /Effect: NO change/.test(r.effectNone), r.effectNone.replace(/\n/g, " / ").slice(0, 120))
  check("clicking into a text field is not reported as NO change", !/NO change/.test(r.effectField), r.effectField.replace(/\n/g, " / "))
  check("upload_file puts an attached file into the input", r.upload.startsWith('OK Put "hoa-don.txt"') && (await page.$eval("#upOut", (e) => e.textContent)) === "hoa-don.txt:5", r.upload)
  check("upload_file names the attached files when one is missing", /No attached file "khong-co.pdf". Attached: hoa-don.txt/.test(r.uploadMissing), r.uploadMissing)
  check("network fault injects HTTP 503", r.fault.startsWith("OK Fault added") && r.probe === 503, `${r.fault} / ${r.probe}`)
  check("network log lists the faulted request", /fault-probe\?x=1 → 503.*injected HTTP 503/.test(r.log), r.log.slice(0, 300))
  check("network reset removes the fault", r.afterReset !== 503, String(r.afterReset))
  check("viewport emulates mobile and resets", r.vpWidth === 390 && r.vpBack !== 390, `${r.vp} / ${r.vpWidth} → ${r.vpBack}`)
  check("review level asks before typing", r.review.startsWith("ERR The user declined") && r.asked.includes("review:review_action:type"), `${r.review} ${r.asked}`)
  check("turbo level never asks, even for payments", r.turbo.startsWith("OK Clicked") && !r.asked.some((a) => a.startsWith("turbo")), r.turbo)
}
