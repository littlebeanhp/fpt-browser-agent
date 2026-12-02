// README screenshots from a real agent run (needs FPT_API_KEY; optional FPT_MODEL, SHOT_TASK, SHOT_URL).
// Usage: npm run shots   → docs/screenshots/{empty-state,answer,hero}.png
import fs from "node:fs"
import path from "node:path"
import { findChrome, launch, openPanel, root, wait } from "./e2e-env.mjs"

const apiKey = process.env.FPT_API_KEY ?? ""
if (!apiKey) throw new Error("Set FPT_API_KEY (environment only, never in a file)")
const model = process.env.FPT_MODEL || "Qwen3.8-27B"
const url = process.env.SHOT_URL || "https://news.ycombinator.com/"
const task = process.env.SHOT_TASK || "Top 5 stories on Hacker News right now, with their points, comment counts and links"
const out = path.join(root, "docs", "screenshots")
fs.mkdirSync(out, { recursive: true })

const browser = await launch(findChrome(process.argv[2]))
try {
  const sw = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"))
  const extId = new URL(sw.url()).host
  const page = (await browser.pages())[0]
  await page.setViewport({ width: 1100, height: 860 })
  await page.goto(url, { waitUntil: "networkidle2" })
  const panel = await openPanel(browser, extId)
  await panel.setViewport({ width: 420, height: 860, deviceScaleFactor: 2 })
  await panel.evaluate(
    async (apiKey, model, pageUrl) => {
      await chrome.storage.local.set({
        language: "en",
        settings: { provider: "token-factory", keys: { "token-factory": apiKey }, model, vision: true, autoScreenshot: true, maxSteps: 30 },
      })
      // The panel runs in its own window here: point "the active tab" at the page, as the e2e test does.
      const [t] = await chrome.tabs.query({ url: pageUrl })
      const orig = chrome.tabs.query.bind(chrome.tabs)
      chrome.tabs.query = (q) => (q?.active && q?.currentWindow ? chrome.tabs.get(t.id).then((x) => [x]) : orig(q))
    },
    apiKey,
    model,
    page.url(),
  )
  await panel.waitForSelector("#input:not([disabled])")
  await wait(500)
  await panel.screenshot({ path: path.join(out, "empty-state.png") })

  await panel.type("#input", task)
  await panel.keyboard.press("Enter")
  const t0 = Date.now()
  while (Date.now() - t0 < 300_000) {
    await wait(2000)
    if (await panel.evaluate(() => !document.getElementById("stop"))) break
  }
  await wait(800)
  const failed = await panel.evaluate(() => document.querySelector('[data-kind="error"]')?.innerText)
  if (failed) throw new Error(`Agent error: ${failed.replace(/sk-[\w-]+/g, "sk-***")}`)
  // Start the answer screenshot at the user's message, so the reader sees task → activity → result.
  await panel.evaluate(() => document.querySelector('[data-kind="user"]')?.scrollIntoView({ block: "start" }))
  await wait(400)
  await panel.screenshot({ path: path.join(out, "answer.png") })
  await page.bringToFront()
  const pageShot = await page.screenshot({ encoding: "base64" })
  const panelShot = await panel.screenshot({ encoding: "base64" })

  // Hero: the page and the side panel next to each other, as a user sees them.
  const hero = await browser.newPage()
  await hero.setViewport({ width: 1520, height: 860, deviceScaleFactor: 1 })
  await hero.setContent(`<body style="margin:0;display:flex;background:#1a1816">
    <img style="width:1100px;height:860px" src="data:image/png;base64,${pageShot}">
    <img style="width:420px;height:860px;border-left:1px solid #3a3530" src="data:image/png;base64,${panelShot}"></body>`)
  await hero.screenshot({ path: path.join(out, "hero.png") })
  console.log("screenshots written to", out)
} finally {
  await browser.close()
}
