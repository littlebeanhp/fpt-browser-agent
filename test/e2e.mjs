// End-to-end: loads the built extension (dist-test, `npm run build:test`) in Chrome for Testing.
// Usage: node test/e2e.mjs [chrome-binary] [--llm]    (FPT_API_KEY / FPT_MODEL for --llm)
import fs from "node:fs"
import path from "node:path"
import { primitiveTests, securityTests } from "./e2e-browser.mjs"
import { check, extDir, failures, findChrome, launch, openPanel, outDir, root, startServer, wait } from "./e2e-env.mjs"
import { featureTests } from "./e2e-features.mjs"
import { newFeatureTests } from "./e2e-new-features.mjs"
import { settingsTests } from "./e2e-settings.mjs"
import { llmTest } from "./e2e-llm.mjs"

const args = process.argv.slice(2)
const withLlm = args.includes("--llm")
const apiKey = process.env.FPT_API_KEY ?? ""
fs.mkdirSync(outDir, { recursive: true })
const { server, base, pageUrl, mockCalls } = startServer()
const browser = await launch(findChrome(args.find((a) => !a.startsWith("--"))))

try {
  const sw = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"))
  const extId = new URL(sw.url()).host
  const page = (await browser.pages())[0]
  await page.goto(pageUrl)
  const panel = await openPanel(browser, extId)
  const pageErrors = []
  panel.on("pageerror", (e) => pageErrors.push(String(e)))

  const manifest = JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"))
  const locales = Object.fromEntries(["en", "vi", "ja"].map((l) => [l, JSON.parse(fs.readFileSync(path.join(extDir, "_locales", l, "messages.json"), "utf8"))]))
  check(
    "manifest localized (en/vi/ja), descriptions ≤ 132 chars",
    manifest.default_locale === "en" && manifest.description === "__MSG_appDesc__" && /^Automate/.test(locales.en.appDesc.message) &&
      Object.values(locales).every((m) => m.appDesc.message.length <= 132 && m.appName.message && m.actionTitle.message),
  )
  const cfg = path.join(root, "public", "config.js")
  check("config.js (if any) carries no API key", !fs.existsSync(cfg) || !/sk-[A-Za-z0-9]/.test(fs.readFileSync(cfg, "utf8")))
  check("production build has no test hooks", !fs.readdirSync(path.join(root, "dist", "assets")).some((f) => f.endsWith(".js") && fs.readFileSync(path.join(root, "dist", "assets", f), "utf8").match(/__fpt\b/)))

  // The panel follows the browser language; the assertions below read Vietnamese UI text.
  await panel.evaluate(() => chrome.storage.local.set({ language: "vi" }))
  await panel.waitForFunction(() => document.documentElement.lang === "vi")
  await settingsTests(panel, { base, apiKey })

  // The agent uses "the active tab of the current window"; point that at the test page.
  const tabId = await panel.evaluate(async (url) => {
    const [t] = await chrome.tabs.query({ url })
    const orig = chrome.tabs.query.bind(chrome.tabs)
    chrome.tabs.query = (q) => (q?.active && q?.currentWindow ? chrome.tabs.get(t.id).then((x) => [x]) : orig(q))
    return t.id
  }, pageUrl)

  // ------------------------------------------------------------ one agent turn through the Custom provider (mock)
  await panel.waitForSelector("#input")
  await panel.type("#input", "hello mock")
  await panel.keyboard.press("Enter")
  await panel.waitForFunction(() => !document.getElementById("stop") && document.querySelector('[data-kind="assistant"]'), { timeout: 30000 })
  const answer = await panel.evaluate(() => [...document.querySelectorAll('[data-kind="assistant"]')].map((e) => e.innerText).join(" | "))
  check("Custom provider: agent answer comes from the custom endpoint", answer.includes("MOCK_OK"), answer)
  // A chat that starts on the empty state must still scroll once messages arrive.
  const scroller = await panel.evaluate(() => getComputedStyle(document.querySelector(".thread").parentElement).overflowY)
  check("conversation scrolls after the first message", scroller === "auto", scroller)
  const call = mockCalls.at(-1)
  check("Custom provider: right model, key and tools sent", call?.model === "mock-model" && call?.auth === "Bearer good-key" && call?.tools > 5, JSON.stringify({ ...call, messages: undefined }))
  check("Custom provider: no OpenRouter header leaked", call?.title === undefined)
  const userMsg = call?.messages?.find((m) => m.role === "user")?.content ?? ""
  check("tab title/URL reach the model only as untrusted data", /<untrusted_web_content>\nCurrent tab: id=\d+ "Agent test page"/.test(userMsg), userMsg.slice(0, 160))
  check("tab chip shows the session's tab", (await panel.$eval("#tabChip", (e) => e.textContent)).includes("Agent test page"))
  check("run metrics (steps, time, tokens) shown after the turn", /\d+ bước · .*LLM.*5\/\d+ token/.test(await panel.$eval("#status", (e) => e.textContent)), await panel.$eval("#status", (e) => e.textContent))
  await panel.click("#clearChat")

  // ------------------------------------------------------------ generative UI (render_ui) through AG-UI events
  const callsBefore = mockCalls.length
  await panel.type("#input", "ui mock")
  await panel.keyboard.press("Enter")
  await panel.waitForFunction(() => !document.getElementById("stop") && document.querySelector('[data-kind="ui"]'), { timeout: 30000 })
  const genui = await panel.evaluate(() => {
    const el = document.querySelector('[data-kind="ui"]')
    return {
      text: el.innerText,
      cards: el.querySelectorAll('[data-ui="card"]').length,
      hrefs: [...el.querySelectorAll("a")].map((a) => a.getAttribute("href")),
      align: el.querySelector('[data-ui="table"] td:last-child')?.style.textAlign,
      answer: document.querySelector('[data-kind="assistant"]')?.innerText ?? "",
    }
  })
  check("render_ui: summary text and components shown", genui.answer.includes("UI_SUMMARY") && genui.text.includes("Mock UI") && genui.cards === 2 && genui.text.includes("42"), JSON.stringify(genui))
  check("render_ui: only safe links rendered", genui.hrefs.length === 1 && genui.hrefs[0] === "https://example.com/a", JSON.stringify(genui.hrefs))
  check("render_ui: table alignment kept", genui.align === "right", genui.align)
  check("render_ui: final reply ends the run (one LLM call)", mockCalls.length - callsBefore === 1, String(mockCalls.length - callsBefore))
  await panel.screenshot({ path: path.join(outDir, "panel-genui.png") })
  await panel.click("#clearChat")

  await primitiveTests(panel, page, tabId)
  await securityTests(panel, page, tabId, pageUrl)
  await featureTests(panel, page, tabId)
  await newFeatureTests(panel, page, tabId)

  // ------------------------------------------------------------ sessions and tab ownership
  const multi = await panel.evaluate(async (tabId) => {
    const { Agent } = globalThis.__fpt
    const agents = []
    const make = (label, color) => {
      const a = new Agent({ getSettings: async () => ({}), onEvent: () => {}, label, color, isTabTaken: (id) => agents.some((x) => x !== a && x.tabs.tabId === id) })
      agents.push(a)
      return a
    }
    const a1 = make("T1", "blue")
    const a2 = make("T2", "green")
    const t1 = await a1.tabs.acquire()
    const t2 = await a2.tabs.acquire()
    const switchErr = await a2.tabs.switchTo(t1.id).then(() => "OK", (e) => e.message)
    const closeErr = await a2.tabs.close(t1.id).then(() => "OK", (e) => e.message)
    const g1 = (await chrome.tabs.get(t1.id)).groupId
    const g2 = (await chrome.tabs.get(t2.id)).groupId
    await chrome.tabs.remove(t2.id) // the user closes session 2's tab mid-task
    const lost = await a2.tabs.current().then(() => "OK", (e) => e.message)
    return { t1: t1.id, t2: t2.id, switchErr, closeErr, g1, g2, lost, test: tabId, a2tab: a2.tabs.tabId ?? null }
  }, tabId)
  check("session 1 takes the active tab", multi.t1 === multi.test)
  check("session 2 gets its own new tab", multi.t2 !== multi.t1, JSON.stringify(multi))
  check("sessions get separate tab groups", multi.g1 !== multi.g2 && multi.g2 !== -1, `${multi.g1} / ${multi.g2}`)
  check("session can't switch to another session's tab", multi.switchErr !== "OK", multi.switchErr)
  check("session can't close another session's tab", multi.closeErr !== "OK", multi.closeErr)
  check("closed session tab → tool fails instead of using another tab", /was closed/.test(multi.lost) && multi.a2tab === null, multi.lost)

  const ui = await panel.evaluate(async () => {
    const n = () => document.querySelectorAll(".session-chip").length
    const a = n()
    document.getElementById("newSession").click()
    await new Promise((r) => setTimeout(r, 50))
    document.getElementById("newSession").click()
    await new Promise((r) => setTimeout(r, 50))
    const b = n()
    const views = document.querySelectorAll(".conversation").length
    document.querySelector(".session-chip:last-child .session-close").click()
    await new Promise((r) => setTimeout(r, 200))
    return { a, b, c: n(), views, active: document.querySelectorAll('.session-tab[aria-selected="true"]').length }
  })
  check("session chips add/close", ui.a === 1 && ui.b === 3 && ui.c === 2, JSON.stringify(ui))
  check("one conversation visible, one session selected", ui.views === 1 && ui.active === 1)
  await panel.screenshot({ path: path.join(outDir, "panel-ui.png") })

  // ------------------------------------------------------------ UI language (⚙ → language select, applies at once)
  await panel.click("#openSettings")
  await panel.waitForSelector("#language")
  const langUi = {}
  for (const lang of ["en", "ja", "vi"]) {
    await panel.evaluate((lang) => {
      const el = document.getElementById("language")
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, lang)
      el.dispatchEvent(new Event("change", { bubbles: true }))
    }, lang)
    await panel.waitForFunction((lang) => document.documentElement.lang === lang, {}, lang)
    if (lang !== "vi") await panel.screenshot({ path: path.join(outDir, `settings-${lang}.png`) })
    langUi[lang] = await panel.evaluate(async () => ({
      title: document.querySelector("#settings h2")?.textContent,
      header: document.getElementById("openSettings")?.getAttribute("aria-label"),
      stored: (await chrome.storage.local.get("language")).language,
    }))
  }
  check(
    "language select switches the UI (en / ja / vi) and is remembered",
    langUi.en.title === "Settings" && langUi.ja.title === "設定" && langUi.vi.title === "Cài đặt" && langUi.en.header === "Settings" && langUi.ja.stored === "ja",
    JSON.stringify(langUi),
  )
  await panel.click("#closeSettings")

  if (withLlm) await llmTest(panel, page, { apiKey, model: process.env.FPT_MODEL ?? "" })

  // ------------------------------------------------------------ closing the panel releases its tabs
  check("no uncaught errors in panel", pageErrors.length === 0, pageErrors.join(" | "))
  const held = await panel.evaluate(async (tabId) => {
    await globalThis.__fpt.B.attach(tabId)
    await globalThis.__fpt.B.showOverlay(tabId)
    return chrome.debugger.attach({ tabId }, "1.3").then(() => "free", (e) => e.message)
  }, tabId)
  await panel.close()
  await wait(1500)
  const overlayLeft = await page.evaluate(() => !!document.getElementById("__fpt_agent_overlay"))
  const panel2 = await openPanel(browser, extId)
  const after = await panel2.evaluate(async (tabId) => {
    let r
    for (let i = 0; i < 20; i++) {
      r = await chrome.debugger.attach({ tabId }, "1.3").then(() => "free", (e) => e.message)
      if (r === "free") return `free after ~${i * 250}ms`
      await new Promise((ok) => setTimeout(ok, 250))
    }
    return r
  }, tabId)
  check("closing the panel releases the debugger", /already attached/.test(held) && after.startsWith("free"), `${held} → ${after}`)
  check("closing the panel removes the agent overlay", !overlayLeft)
} finally {
  await browser.close()
  server.close()
}
console.log(failures() ? `\n${failures()} check(s) failed` : "\nall checks passed")
process.exit(failures() ? 1 : 0)
