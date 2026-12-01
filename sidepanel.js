import { Agent, ENDPOINTS, isKnownEndpoint, modelsUrl } from "./agent.js"

const $ = (id) => document.getElementById(id)
const DEFAULT_MAX_STEPS = 40
const FALLBACK = {
  endpoint: ENDPOINTS[0].url,
  apiKey: "",
  model: "Qwen3.8-27B",
  vision: true,
  autoScreenshot: true,
  maxSteps: DEFAULT_MAX_STEPS,
}
// config.js may change defaults, but never the API key: that lives only in chrome.storage.local (⚙ settings).
const DEFAULTS = await import("./config.js")
  .then((m) => {
    const { apiKey: _ignored, ...rest } = m.DEFAULTS ?? {}
    return { ...FALLBACK, ...rest }
  })
  .catch(() => FALLBACK)

/**
 * Stored settings + defaults. The endpoint is always one of ENDPOINTS; each endpoint keeps its own key
 * (settings.keys[url]) so switching provider in ⚙ doesn't lose the other key.
 */
async function getRawSettings() {
  const { settings } = await chrome.storage.local.get("settings")
  const s = { ...DEFAULTS, ...(settings ?? {}) }
  if (!isKnownEndpoint(s.endpoint)) s.endpoint = ENDPOINTS[0].url
  s.keys = { ...(s.keys ?? {}) }
  s.apiKey = s.keys[s.endpoint] ?? (settings?.endpoint === s.endpoint ? settings?.apiKey : "") ?? ""
  const n = Number(s.maxSteps)
  s.maxSteps = Number.isFinite(n) ? Math.max(5, Math.min(200, Math.round(n))) : DEFAULT_MAX_STEPS
  return s
}
async function getSettings() {
  const s = await getRawSettings()
  // Text-only models (e.g. DeepSeek-V4.1-Flash-cyberops-2) must not receive screenshots.
  return { ...s, vision: s.vision && s.modelVision !== false }
}
async function saveSettings(s) {
  await chrome.storage.local.set({ settings: s })
}

// ---------------------------------------------------------------------------------------------------------------
// Rendering helpers

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

function markdown(src) {
  const blocks = String(src).split(/```/)
  return blocks
    .map((b, i) => {
      if (i % 2) return `<pre><code>${esc(b.replace(/^\w*\n/, ""))}</code></pre>`
      return esc(b)
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
        .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
        .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>')
        .split(/\n{2,}/)
        .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
        .join("")
    })
    .join("")
}

const ICONS = {
  read_page: "📄", get_text: "📝", screenshot: "📸", click: "🖱", hover: "🖱", type: "⌨️", key: "⌨️",
  scroll: "↕️", drag: "✋", select_option: "☑️", navigate: "🌐", tabs: "🗂", wait: "⏳",
}

// Tool arguments come from the model (and indirectly from web pages): escape every value before rendering.
function describe(name, a) {
  a = a && typeof a === "object" ? a : {}
  const at = a.ref !== undefined ? `[${a.ref}]` : a.x !== undefined ? `(${a.x}, ${a.y})` : ""
  switch (name) {
    case "read_page": return "Đọc trang"
    case "get_text": return "Đọc nội dung văn bản"
    case "screenshot": return "Chụp màn hình"
    case "click": return `${a.double ? "Double-click" : a.button === "right" ? "Click phải" : "Click"} <b>${esc(at)}</b>`
    case "hover": return `Di chuột tới <b>${esc(at)}</b>`
    case "type": return `Gõ <b>"${esc(String(a.text ?? "").slice(0, 60))}"</b>${a.ref !== undefined ? ` vào [${esc(a.ref)}]` : ""}${a.submit ? " ⏎" : ""}`
    case "key": return `Nhấn <b>${esc(a.keys)}</b>`
    case "scroll": return `Cuộn ${esc(a.direction)}${at ? ` tại ${esc(at)}` : ""}`
    case "drag": return "Kéo thả"
    case "select_option": return `Chọn <b>${esc(a.value)}</b> trong [${esc(a.ref)}]`
    case "navigate": return `Mở <b>${esc(a.url)}</b>`
    case "tabs": return `Tab: ${esc(a.action)}${a.tab_id ? ` ${esc(a.tab_id)}` : ""}${a.url ? ` ${esc(a.url)}` : ""}`
    case "wait": return `Đợi ${esc(a.seconds)}s`
    default: return esc(name)
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Sessions: each one = own Agent (conversation), own tab + tab group, own log. They run in parallel.

const COLORS = ["orange", "blue", "green", "purple", "pink", "cyan", "red", "yellow", "grey"]
const CSS_COLOR = {
  grey: "#9aa0a6", blue: "#1a73e8", red: "#d93025", yellow: "#f9ab00", green: "#188038",
  pink: "#d01884", purple: "#a142f4", cyan: "#007b83", orange: "#fa903e",
}

const sessions = []
let active
let seq = 0

const isTabTaken = (self) => (tabId) => sessions.some((s) => s !== self && s.agent.tabId === tabId)

class Session {
  constructor() {
    this.n = ++seq
    this.color = COLORS[(this.n - 1) % COLORS.length]
    this.usage = { prompt: 0, completion: 0 }
    this.status = ""
    this.steps = new Map()
    this.stepSeq = 0
    this.tabTitle = ""
    this.log = document.createElement("main")
    this.log.hidden = true
    $("logs").append(this.log)
    this.showEmpty()
    this.agent = new Agent({
      getSettings,
      onEvent: (ev) => this.onEvent(ev),
      label: String(this.n),
      color: this.color,
      isTabTaken: isTabTaken(this),
    })
    this.chip = document.createElement("button")
    this.chip.className = "chip"
    this.chip.innerHTML = `<span class="dot" style="background:${CSS_COLOR[this.color]}"></span><span class="name"></span><span class="x" title="Đóng session">×</span>`
    this.chip.addEventListener("click", (e) => {
      if (e.target.classList.contains("x")) closeSession(this)
      else selectSession(this, true)
    })
    $("sessionList").append(this.chip)
    this.renderChip()
  }

  showEmpty() {
    const empty = $("emptyTpl").content.firstElementChild.cloneNode(true)
    for (const b of empty.querySelectorAll(".suggest")) b.addEventListener("click", () => send(this, b.textContent))
    this.log.append(empty)
  }

  renderChip() {
    this.chip.querySelector(".name").textContent = `${this.n}${this.tabTitle ? ` · ${this.tabTitle}` : ""}`
    this.chip.title = this.tabTitle || `Session ${this.n}`
    this.chip.classList.toggle("active", this === active)
    this.chip.classList.toggle("running", this.agent.running)
  }

  async refreshTitle() {
    const id = this.agent.tabId
    const tab = id !== undefined ? await chrome.tabs.get(id).catch(() => undefined) : undefined
    this.tabTitle = tab ? (tab.title || tab.url || "").slice(0, 40) : ""
    this.renderChip()
  }

  setStatus(t) {
    this.status = t
    if (this === active) $("status").textContent = t
  }

  scrollDown() {
    this.log.scrollTop = this.log.scrollHeight
  }

  addMsg(kind, html) {
    this.log.querySelector(".empty")?.remove()
    const el = document.createElement("div")
    el.className = `msg ${kind}`
    el.innerHTML = html
    this.log.append(el)
    this.scrollDown()
    return el
  }

  onEvent(ev) {
    switch (ev.type) {
      case "thinking":
        this.setStatus(`Đang suy nghĩ… (bước ${ev.step})`)
        this.refreshTitle()
        return
      case "note":
        this.addMsg("note", markdown(ev.text))
        return
      case "answer":
        this.addMsg("assistant", markdown(ev.text))
        return
      case "error":
        this.addMsg("error", `<b>Lỗi:</b> ${esc(ev.text)}`)
        return
      case "stopped":
        this.addMsg("note", "Đã dừng.")
        return
      case "usage":
        this.usage.prompt += ev.usage.prompt_tokens ?? 0
        this.usage.completion += ev.usage.completion_tokens ?? 0
        return
      case "tool": {
        this.log.querySelector(".empty")?.remove()
        const id = ++this.stepSeq
        const el = document.createElement("div")
        el.className = "step running"
        el.innerHTML = `<span class="ico"></span><span class="label">${ICONS[ev.name] ?? "🔧"} ${describe(ev.name, ev.args)}</span>`
        this.log.append(el)
        this.steps.set(id, el)
        this.setStatus("Đang thao tác…")
        this.scrollDown()
        return id
      }
      case "tool-done": {
        const el = this.steps.get(ev.id)
        if (!el) return
        el.className = `step ${ev.ok ? "ok" : "fail"}`
        if (ev.text && (ev.text.length > 90 || !ev.ok)) {
          const d = document.createElement("details")
          if (!ev.ok) d.open = true
          d.innerHTML = `<summary>${ev.ok ? "Kết quả" : "Lỗi"}</summary><pre>${esc(ev.text.slice(0, 6000))}</pre>`
          el.append(d)
        }
        if (ev.image && /^data:image\/(jpeg|png);base64,/.test(ev.image.dataUrl)) {
          const img = document.createElement("img")
          img.src = ev.image.dataUrl
          img.style.maxWidth = "160px"
          img.onclick = () => {
            img.classList.toggle("big")
            img.style.maxWidth = img.classList.contains("big") ? "100%" : "160px"
          }
          el.append(img)
        }
        this.scrollDown()
        this.refreshTitle()
        return
      }
      case "idle":
        this.setStatus(
          this.usage.prompt
            ? `Token: ${this.usage.prompt.toLocaleString()} vào · ${this.usage.completion.toLocaleString()} ra`
            : "",
        )
        this.refreshTitle()
        if (this === active) syncControls()
        return
    }
  }
}

function syncControls() {
  const r = !!active?.agent.running
  $("send").hidden = r
  $("stop").hidden = !r
  $("input").disabled = r
  $("clearChat").disabled = r
  if (!r) $("input").focus()
  for (const s of sessions) s.renderChip()
}

/** focusTab: also bring the session's tab to the front. */
function selectSession(s, focusTab = false) {
  active = s
  for (const x of sessions) x.log.hidden = x !== s
  $("status").textContent = s.status
  syncControls()
  s.scrollDown()
  if (focusTab && s.agent.tabId !== undefined) chrome.tabs.update(s.agent.tabId, { active: true }).catch(() => {})
}

function newSession() {
  const s = new Session()
  sessions.push(s)
  selectSession(s)
  return s
}

async function closeSession(s) {
  if (s.agent.running && !confirm(`Session ${s.n} đang chạy. Dừng và đóng?`)) return
  await s.agent.dispose()
  s.log.remove()
  s.chip.remove()
  sessions.splice(sessions.indexOf(s), 1)
  if (!sessions.length) newSession()
  else if (s === active) selectSession(sessions[sessions.length - 1])
}

async function send(s, text) {
  text = text.trim()
  if (!text || s.agent.running) return
  if (s === active) $("input").value = ""
  s.addMsg("user", esc(text))
  const run = s.agent.run(text)
  syncControls() // agent.running is set synchronously at the start of run()
  await run
}

$("form").addEventListener("submit", (e) => {
  e.preventDefault()
  send(active, $("input").value)
})
$("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    send(active, $("input").value)
  }
})
$("stop").addEventListener("click", () => active.agent.stop())
$("newSession").addEventListener("click", () => newSession())
$("clearChat").addEventListener("click", () => {
  if (active.agent.running) return
  active.agent.reset()
  active.usage.prompt = active.usage.completion = 0
  active.log.innerHTML = ""
  active.setStatus("")
  active.showEmpty()
})

// Looking at a session's tab selects that session in the panel.
const [{ windowId: myWindow } = {}] = await chrome.tabs.query({ active: true, currentWindow: true })
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (windowId !== myWindow) return
  const s = sessions.find((x) => x.agent.tabId === tabId)
  if (s && s !== active) selectSession(s)
})
chrome.tabs.onRemoved.addListener(() => sessions.forEach((s) => s.refreshTitle()))

// ---------------------------------------------------------------------------------------------------------------
// Settings: 1. pick an endpoint → 2. enter the key → "Kiểm tra kết nối" → 3. pick a model → Lưu.
// Model and Lưu stay disabled until the (endpoint, key) pair in the form has passed the connection check.

// id -> true/false: whether the model accepts images (from /models metadata).
const modelVision = new Map()
const NOT_CHAT = /embed|rerank|tts|vits|e5-large/i
const PREFERRED_MODEL = "Qwen3.8-27B"

let saved // raw settings as last loaded into the form
let verified = null // { endpoint, apiKey } that last passed the check

for (const e of ENDPOINTS) $("endpoint").append(new Option(e.label, e.url))

const formPair = () => ({ endpoint: $("endpoint").value, apiKey: $("apiKey").value.trim() })

function setConn(text, kind = "") {
  $("connStatus").textContent = text
  $("connStatus").className = kind || "muted"
}

function updateFormState() {
  const f = formPair()
  const ok = !!verified && verified.endpoint === f.endpoint && verified.apiKey === f.apiKey
  $("model").disabled = !ok
  $("saveSettings").disabled = !ok || !$("model").value
}

function invalidate(msg) {
  if (verified) verified = null
  $("model").innerHTML = ""
  setConn(msg)
  updateFormState()
}

function fillModels(data, keep) {
  const sel = $("model")
  const chat = data.filter((m) => m?.id && !NOT_CHAT.test(m.id))
  const withTools = chat.filter((m) => !m.supported_parameters || m.supported_parameters.includes("tools"))
  // Some models (e.g. *-cyberops) still return tool_calls even though /models doesn't list "tools".
  const others = chat.filter((m) => !withTools.includes(m))
  sel.innerHTML = ""
  for (const [label, list] of [["Hỗ trợ tool", withTools], ["Không khai báo tool (có thể vẫn chạy)", others]]) {
    if (!list.length) continue
    const group = document.createElement("optgroup")
    group.label = label
    for (const m of list) {
      const vision = !!m.architecture?.input_modalities?.includes("image")
      modelVision.set(m.id, vision)
      group.append(new Option(`${m.id}${vision ? "  👁" : ""}`, m.id))
    }
    sel.append(group)
  }
  const ids = [...sel.options].map((o) => o.value)
  // Keep the saved model if this endpoint has it; otherwise a sensible default, never an unavailable model.
  sel.value = [keep, PREFERRED_MODEL, withTools[0]?.id, ids[0]].find((id) => id && ids.includes(id)) ?? ""
  return chat.length
}

async function testConnection(keep) {
  const { endpoint, apiKey } = formPair()
  verified = null
  $("model").innerHTML = ""
  updateFormState()
  // Both providers list models without a key, so an empty key would "pass": require one.
  if (!apiKey) return setConn("Nhập API key trước.", "bad")
  setConn("Đang kiểm tra…")
  $("testConn").disabled = true
  try {
    const res = await fetch(modelsUrl(endpoint), {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(20000),
    })
    if (res.status === 401 || res.status === 403) throw new Error("API key không hợp lệ cho endpoint này")
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json().catch(() => ({}))
    if (!Array.isArray(json.data)) throw new Error("phản hồi /models không hợp lệ")
    // The form may have changed while we waited.
    const now = formPair()
    if (now.endpoint !== endpoint || now.apiKey !== apiKey) return
    const n = fillModels(json.data, keep)
    if (!n) throw new Error("endpoint không có model chat nào")
    verified = { endpoint, apiKey }
    setConn(`✓ Kết nối thành công · ${n} model · 👁 = xem được ảnh`, "good")
  } catch (e) {
    $("model").innerHTML = ""
    setConn(`✕ Không kết nối được: ${e?.name === "TimeoutError" ? "quá thời gian (20s)" : e?.message ?? e}`, "bad")
  } finally {
    $("testConn").disabled = false
    updateFormState()
  }
}

async function fillSettings() {
  saved = await getRawSettings()
  $("endpoint").value = saved.endpoint
  $("apiKey").value = saved.apiKey
  $("vision").checked = saved.vision
  $("autoScreenshot").checked = saved.autoScreenshot
  $("maxSteps").value = saved.maxSteps
  $("settingsStatus").textContent = ""
  if (saved.apiKey) await testConnection(saved.model)
  else invalidate("Chọn endpoint, nhập API key rồi bấm Kiểm tra kết nối.")
}

$("openSettings").addEventListener("click", async () => {
  const box = $("settings")
  box.hidden = !box.hidden
  if (!box.hidden) await fillSettings()
})
$("endpoint").addEventListener("change", () => {
  // Each endpoint has its own key.
  $("apiKey").value = saved?.keys?.[$("endpoint").value] ?? ""
  invalidate("Bấm Kiểm tra kết nối để tải model của endpoint này.")
})
$("apiKey").addEventListener("input", () => invalidate("Key đã thay đổi: bấm Kiểm tra kết nối."))
$("apiKey").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault()
    testConnection($("model").value || saved?.model)
  }
})
$("testConn").addEventListener("click", () => testConnection($("model").value || saved?.model))
$("model").addEventListener("change", updateFormState)

$("saveSettings").addEventListener("click", async () => {
  const { endpoint, apiKey } = formPair()
  if (!verified || verified.endpoint !== endpoint || verified.apiKey !== apiKey || !$("model").value) {
    $("settingsStatus").textContent = "Hãy kiểm tra kết nối thành công trước."
    return
  }
  const n = Math.round(Number($("maxSteps").value))
  const maxSteps = Number.isFinite(n) && n > 0 ? Math.max(5, Math.min(200, n)) : DEFAULT_MAX_STEPS
  const model = $("model").value
  await saveSettings({
    endpoint,
    apiKey,
    keys: { ...(saved?.keys ?? {}), [endpoint]: apiKey },
    model,
    modelVision: modelVision.get(model) ?? true,
    vision: $("vision").checked,
    autoScreenshot: $("autoScreenshot").checked,
    maxSteps,
  })
  $("maxSteps").value = maxSteps
  saved = await getRawSettings()
  showModelStatus(await getSettings())
  $("settingsStatus").textContent = "Đã lưu ✓ (áp dụng cho lượt gửi tiếp theo của mọi session)"
  setTimeout(() => ($("settings").hidden = true), 600)
})

function showModelStatus(s) {
  const ep = ENDPOINTS.find((e) => e.url === s.endpoint)?.id ?? "?"
  const text = s.apiKey ? `${ep} · ${s.model}${s.modelVision === false ? " (chỉ text)" : ""}` : "Chưa cấu hình: mở ⚙"
  for (const x of sessions) if (!x.agent.running && !x.usage.prompt) x.setStatus(text)
}

// Release every debugger session (and the yellow "debugging" bar) when the panel closes.
addEventListener("pagehide", () => {
  for (const s of sessions) s.agent.dispose()
})

const s0 = await getSettings()
newSession()
showModelStatus(s0)
if (!s0.apiKey) {
  $("settings").hidden = false
  await fillSettings()
}