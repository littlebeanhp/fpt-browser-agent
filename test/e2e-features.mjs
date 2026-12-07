// Safety and comfort features, driven through the panel's test hooks: risky-action confirmation, site rules,
// JS dialogs, hand-off, URL redaction.
import { check } from "./e2e-env.mjs"

export async function featureTests(panel, page, tabId) {
  await page.reload()
  await page.waitForFunction(() => document.readyState === "complete")
  await new Promise((r) => setTimeout(r, 400))
  const r = await panel.evaluate(async (tabId) => {
    const { B, Agent, executeTool } = globalThis.__fpt
    const refOf = (snap, label) => Number(snap.split("\n").find((l) => l.includes(label))?.match(/^\[(\d+)\]/)?.[1])
    const agent = new Agent({ getSettings: async () => ({}), onEvent: () => {} })
    agent.tabs.tabId = tabId
    const asked = []
    const mk = (answer, extra = {}) => ({
      settings: { confirmRisky: true, blockedHosts: [], allowedHosts: [], ...extra },
      confirm: async (req) => (asked.push(req), answer),
      handoff: async () => {},
    })
    const run = (name, args, ctx) => executeTool(agent.tabs, tabId, name, args, ctx).then((x) => `OK ${x.text}`, (e) => `ERR ${e.message}`)
    const out = {}
    const stamp = Date.now()
    let snap = await B.snapshot(tabId)
    const pay = refOf(snap, '"Thanh toán"')
    out.declined = await run("click", { ref: pay }, mk(false))
    out.afterDecline = await page_text("payOut", tabId)
    out.askedOnce = asked.length === 1 && asked[0].category === "purchase" && asked[0].label === "Thanh toán"
    snap = await B.snapshot(tabId)
    out.approved = await run("click", { ref: refOf(snap, '"Thanh toán"') }, mk(true))
    out.afterApprove = await page_text("payOut", tabId)
    snap = await B.snapshot(tabId)
    asked.length = 0
    out.harmless = await run("click", { ref: refOf(snap, '"Bấm vào tôi"') }, mk(false))
    out.harmlessAsked = asked.length
    snap = await B.snapshot(tabId)
    out.off = await run("click", { ref: refOf(snap, '"Thanh toán"') }, mk(false, { confirmRisky: false }))
    out.blockedSite = await run("read_page", {}, mk(true, { blockedHosts: ["127.0.0.1"] }))
    out.blockedNav = await run("navigate", { url: "https://example.org" }, mk(true, { allowedHosts: ["127.0.0.1"] }))
    // A JS dialog blocks the page until the dialog tool answers it.
    snap = await B.snapshot(tabId)
    await run("click", { ref: refOf(snap, '"Hỏi"') }, mk(true))
    await new Promise((r) => setTimeout(r, 400))
    out.dialogSeen = B.pendingDialog(tabId)?.message
    out.dialogAnswer = await run("dialog", { action: "accept" }, mk(true))
    out.dialogValue = await chrome.scripting.executeScript({ target: { tabId }, func: () => window.__answer, world: "MAIN" }).then((x) => x[0].result)
    out.handoff = await run("handoff", { message: "đăng nhập" }, mk(true))
    // Text typed into a field is not a button label: "send" in a search box + Enter must not ask.
    snap = await B.snapshot(tabId)
    asked.length = 0
    await run("type", { ref: refOf(snap, '"Họ tên'), text: "send", submit: true }, mk(false))
    out.typedSendAsked = asked.length
    // The Stop button on the page: first press arms it, second presses stop.
    // Files for the user: a text file and a screenshot land in Downloads.
    out.saveCsv = await run("save_file", { filename: `../e2e-${stamp} bang gia.csv`, content: "a,b\n1,2\n" }, mk(true))
    out.saveBad = await run("save_file", { filename: "x.exe", content: "x" }, mk(true))
    out.saveOff = await run("save_file", { filename: "x.txt", content: "x" }, mk(true, { saveFiles: false }))
    out.shot = await run("screenshot", { save: true, filename: `e2e-${stamp}-trang` }, mk(true))
    await new Promise((r) => setTimeout(r, 500))
    out.downloads = (await chrome.downloads.search({ orderBy: ["-startTime"], limit: 5 })).map((d) => `${d.filename.split(/[\\/]/).slice(-2).join("/")}:${d.state}:${d.bytesReceived || d.fileSize}`)
    // Leave no test files in the user's Downloads.
    for (const d of await chrome.downloads.search({ filenameRegex: `e2e-${stamp}` })) {
      await chrome.downloads.removeFile(d.id).catch(() => {})
      await chrome.downloads.erase({ id: d.id })
    }
    B.configureStopButton({ stop: "Stop", confirm: "Again", stopped: "Stopped" })
    await B.showOverlay(tabId)
    out.stopBtn = await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      const b = document.getElementById("__fpt_agent_overlay")?.shadowRoot?.querySelector(".stop")
      if (!b) return "missing"
      b.click()
      const armed = b.textContent
      b.click()
      return `${armed}|${b.textContent}`
    } }).then((x) => x[0].result)
    B.configureStopButton(undefined)
    await B.detachAll()
    return out
    async function page_text(id, tabId) {
      return (await chrome.scripting.executeScript({ target: { tabId }, func: (i) => document.getElementById(i).textContent, args: [id] }))[0].result
    }
  }, tabId)
  check("declined risky click is refused", r.declined.startsWith("ERR") && /declined/.test(r.declined), r.declined)
  check("declined click did not reach the page", r.afterDecline === "", r.afterDecline)
  check("user was asked once, with category and button label", r.askedOnce)
  check("approved risky click goes through", r.approved.startsWith("OK") && r.afterApprove === "đã thanh toán", `${r.approved} / ${r.afterApprove}`)
  check("harmless click does not ask", r.harmless.startsWith("OK") && r.harmlessAsked === 0, `asked ${r.harmlessAsked}`)
  check("confirmation off: risky click goes through", r.off.startsWith("OK"), r.off)
  check("blocked site refused", r.blockedSite.startsWith("ERR") && /blocked/.test(r.blockedSite), r.blockedSite)
  check("site outside the allow list refused", r.blockedNav.startsWith("ERR") && /allowed/.test(r.blockedNav), r.blockedNav)
  check("JS dialog is detected", r.dialogSeen === "Chắc chắn?", String(r.dialogSeen))
  check("dialog tool answers it", r.dialogAnswer.startsWith("OK") && r.dialogValue === true, `${r.dialogAnswer} / ${r.dialogValue}`)
  check("text typed into a field is not taken for a button label", r.typedSendAsked === 0, `asked ${r.typedSendAsked}`)
  check("save_file writes a csv to Downloads (path stripped)", r.saveCsv.startsWith("OK") && r.downloads.some((d) => / bang gia\.csv:complete/.test(d)) && /FPT Browser Agent\/e2e-\d+ bang gia\.csv/.test(r.saveCsv), `${r.saveCsv} / ${r.downloads}`)
  check("save_file refuses unknown extensions and honours the setting", r.saveBad.startsWith("ERR") && r.saveOff.startsWith("ERR"), `${r.saveBad} / ${r.saveOff}`)
  check("screenshot save=true writes an image", r.shot.startsWith("OK") && r.downloads.some((d) => /-trang\.(jpg|png):complete/.test(d)), `${r.shot} / ${r.downloads}`)
  check("on-page Stop button arms then stops", r.stopBtn === "Again|Stopped", String(r.stopBtn))
  check("handoff waits for the user then returns", r.handoff.startsWith("OK"), r.handoff)
}
