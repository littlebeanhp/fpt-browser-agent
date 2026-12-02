// E2E environment: test page + mock OpenAI-compatible API, Chrome for Testing with the built extension.
import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import { fileURLToPath } from "node:url"
import puppeteer from "puppeteer-core"

export const here = path.dirname(fileURLToPath(import.meta.url))
export const root = path.resolve(here, "..")
export const extDir = path.join(root, "dist-test")
export const outDir = path.join(here, "out")

/** test/.chrome from `npm run chrome`, or a path given on the command line. */
export function findChrome(arg) {
  if (arg && fs.existsSync(arg)) return arg
  const base = path.join(here, ".chrome", "chrome")
  const candidates = {
    darwin: ["Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"],
    linux: ["chrome"],
    win32: ["chrome.exe"],
  }[process.platform] ?? []
  const dirs = (p) => (fs.existsSync(p) ? fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [])
  for (const ver of dirs(base)) {
    for (const dir of dirs(path.join(base, ver))) {
      for (const c of candidates) {
        const p = path.join(base, ver, dir, c)
        if (fs.existsSync(p)) return p
      }
    }
  }
  throw new Error("Chrome for Testing not found: run `npm run chrome` or pass its path")
}

/**
 *   /page.html, /frame.html                test pages (frame.html is loaded cross-origin via "localhost")
 *   /mock/v1/{models,chat/completions}     key "good-key" required
 *   /nomodels/v1/chat/completions          no /models, no key, only model "my-model"
 */
export function startServer() {
  const mockCalls = []
  const server = http.createServer((req, res) => {
    const json = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" })
      res.end(JSON.stringify(body))
    }
    let body = ""
    req.on("data", (c) => (body += c))
    req.on("end", () => {
      const auth = req.headers.authorization ?? ""
      if (req.url.startsWith("/mock/")) {
        if (auth !== "Bearer good-key") return json(401, { error: "bad key" })
        if (req.url === "/mock/v1/models") {
          return json(200, { data: [
            { id: "mock-model", supported_parameters: ["tools"], architecture: { input_modalities: ["text"] } },
            { id: "mock-vision", supported_parameters: ["tools"], architecture: { input_modalities: ["image", "text"] } },
          ] })
        }
        if (req.url === "/mock/v1/chat/completions") {
          const b = JSON.parse(body || "{}")
          mockCalls.push({ model: b.model, auth, tools: (b.tools ?? []).length, title: req.headers["x-title"], messages: b.messages })
          const lastUser = [...(b.messages ?? [])].reverse().find((m) => m.role === "user")?.content ?? ""
          if (String(lastUser).startsWith("ui mock")) {
            // Generative UI: a final reply = summary text + render_ui (one link the panel must drop).
            const args = { title: "Mock UI", blocks: [
              { type: "cards", items: [{ title: "Card A", url: "https://example.com/a", source: "Example", tags: ["AI"] }, { title: "Card B", url: "javascript:alert(1)" }] },
              { type: "table", columns: ["Name", "Value"], align: ["left", "right"], rows: [["x", "42"]] },
            ] }
            const tool_calls = [{ id: "ui1", type: "function", function: { name: "render_ui", arguments: JSON.stringify(args) } }]
            return json(200, { choices: [{ message: { role: "assistant", content: "UI_SUMMARY", tool_calls } }], usage: { prompt_tokens: 5, completion_tokens: 1 } })
          }
          return json(200, { choices: [{ message: { role: "assistant", content: "MOCK_OK" } }], usage: { prompt_tokens: 5, completion_tokens: 1 } })
        }
      }
      if (req.url === "/nomodels/v1/chat/completions") {
        const b = JSON.parse(body || "{}")
        if (b.model !== "my-model") return json(400, { error: `unknown model ${b.model}` })
        return json(200, { choices: [{ message: { role: "assistant", content: "pong" } }] })
      }
      if (req.url.startsWith("/nomodels/")) return json(404, { error: "not found" })
      const file = req.url.startsWith("/frame.html") ? "frame.html" : "page.html"
      res.setHeader("Content-Type", "text/html; charset=utf-8")
      res.end(fs.readFileSync(path.join(here, file), "utf8").replaceAll("__PORT__", String(server.address().port)))
    })
  }).listen(0)
  const base = `http://127.0.0.1:${server.address().port}`
  return { server, base, pageUrl: `${base}/page.html`, mockCalls }
}

export async function launch(chromePath) {
  if (!fs.existsSync(path.join(extDir, "manifest.json"))) throw new Error("Build first: npm run build:test")
  return puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, "--no-sandbox", "--window-size=1280,900"],
    defaultViewport: null,
  })
}

/** Opens the side panel page in its own window, so the test page stays the active tab of its window. */
export async function openPanel(browser, extId) {
  const cdp = await browser.target().createCDPSession()
  await cdp.send("Target.createTarget", { url: `chrome-extension://${extId}/sidepanel.html`, newWindow: true })
  const target = await browser.waitForTarget((t) => t.url().includes("sidepanel.html") && t.type() === "page")
  const panel = await target.page()
  await panel.waitForSelector(".app")
  return panel
}

let failed = 0
export const failures = () => failed
export function check(name, ok, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`)
  if (!ok) failed++
}
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))
