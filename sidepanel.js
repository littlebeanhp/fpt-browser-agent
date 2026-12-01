import { Agent, PROVIDERS, providerById, modelsUrl, toChatUrl, endpointProblem, extraHeaders } from "./agent.js"

const $ = (id) => document.getElementById(id)
const DEFAULT_MAX_STEPS = 40
const FALLBACK = {
  provider: PROVIDERS[0].id,
  endpoint: PROVIDERS[0].url,
  customEndpoint: "",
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
 * Stored settings + defaults. Each provider keeps its own key (settings.keys[providerId]) so switching provider
 * in ⚙ doesn't lose the others. Older versions stored keys by endpoint URL: those are migrated here.
 */
async function getRawSettings() {
  const { settings } = await chrome.storage.local.get("settings")
  const s = { ...DEFAULTS, ...(settings ?? {}) }
  const keys = {}
  for (const [k, v] of Object.entries(s.keys ?? {})) keys[PROVIDERS.find((p) => p.url && p.url === k)?.id ?? k] = v
  if (settings && !settings.provider) {
    // Pre-provider settings: infer the provider from the saved endpoint (not from config.js defaults), keep its key.
    s.provider = PROVIDERS.find((p) => p.url && p.url === settings.endpoint)?.id ?? s.provider
    if (settings.apiKey && keys[s.provider] === undefined) keys[s.provider] = settings.apiKey
  }
  if (!providerById(s.provider)) s.provider = PROVIDERS[0].id
  const p = providerById(s.provider)
  s.endpoint = p.id === "custom" ? toChatUrl(s.customEndpoint) : p.url
  s.keys = keys
  s.apiKey = keys[p.id] ?? ""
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
// Settings: 1. provider (+ endpoint for Custom) → 2. key → "Kiểm tra kết nối" → 3. model → Lưu.
// Model and Lưu stay disabled until exactly what is in the form has passed the connection check.

// id -> true/false: whether the model accepts images (from /models metadata).
const modelVision = new Map()
const NOT_CHAT = /embed|rerank|tts|vits|e5-large|whisper|dall-e|tts-|moderation/i

let saved // raw settings as last loaded into the form
let verified = null // form snapshot that last passed the check
let manualModel = false // Custom server without /models: model ID typed by hand

for (const p of PROVIDERS) $("provider").append(new Option(p.label, p.id))

const provider = () => providerById($("provider").value) ?? PROVIDERS[0]

function formState() {
  const p = provider()
  const endpoint = p.id === "custom" ? toChatUrl($("customEndpoint").value) : p.url
  return { provider: p.id, endpoint, apiKey: $("apiKey").value.trim(), manual: manualModel ? $("modelManual").value.trim() : "" }
}
const sameForm = (a, b) => !!a && !!b && a.provider === b.provider && a.endpoint === b.endpoint && a.apiKey === b.apiKey && a.manual === b.manual
const chosenModel = () => (manualModel ? $("modelManual").value.trim() : $("model").value)

function setConn(text, kind = "") {
  $("connStatus").textContent = text
  $("connStatus").className = kind || "muted"
}

function updateFormState() {
  const ok = sameForm(verified, formState())
  $("model").disabled = !ok || manualModel
  $("modelFilter").disabled = !ok
  $("saveSettings").disabled = !ok || !chosenModel()
}

function showProviderFields() {
  const p = provider()
  $("customRow").hidden = p.id !== "custom"
  $("keyOptional").hidden = p.keyRequired
  $("apiKey").placeholder = p.id === "openrouter" ? "sk-or-v1-…" : "sk-…"
}

function setManual(on) {
  manualModel = on
  $("modelManual").hidden = !on
  $("model").hidden = on
  $("modelFilter").hidden = on || $("model").options.length < 15
}

function invalidate(msg) {
  verified = null
  $("model").innerHTML = ""
  $("modelFilter").value = ""
  $("modelFilter").hidden = true
  setConn(msg)
  updateFormState()
}

function fillModels(data, keep, p) {
  const sel = $("model")
  const chat = data.filter((m) => m?.id && !NOT_CHAT.test(m.id))
  const withTools = chat.filter((m) => !m.supported_parameters || m.supported_parameters.includes("tools"))
  // Some FPT models (e.g. *-cyberops) still return tool_calls though /models doesn't list "tools".
  const others = p.toolsOnly ? [] : chat.filter((m) => !withTools.includes(m))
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
  // Keep the saved model if this provider has it; otherwise a sensible default, never an unavailable model.
  sel.value = [keep, p.preferred, withTools[0]?.id, ids[0]].find((id) => id && ids.includes(id)) ?? ""
  return ids.length
}

const authHeaders = (apiKey, endpoint) => ({
  ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
  ...extraHeaders(endpoint),
})

async function testConnection(keep) {
  const form = formState()
  const p = providerById(form.provider)
  verified = null
  updateFormState()
  if (p.id === "custom") {
    const bad = form.endpoint ? endpointProblem(form.endpoint) : "Nhập endpoint trước."
    if (bad) return setConn(bad, "bad")
  }
  // Every provider lists models without a key, so an empty key would "pass": require one where needed.
  if (p.keyRequired && !form.apiKey) return setConn("Nhập API key trước.", "bad")
  setConn("Đang kiểm tra…")
  $("testConn").disabled = true
  const timeout = () => AbortSignal.timeout(20000)
  try {
    // 1. The key itself (OpenRouter's /models ignores keys; its /key endpoint doesn't).
    if (p.keyCheckUrl) {
      const r = await fetch(p.keyCheckUrl, { headers: authHeaders(form.apiKey, form.endpoint), signal: timeout() })
      if (r.status === 401 || r.status === 403) throw new Error("API key không hợp lệ")
      if (!r.ok) throw new Error(`kiểm tra key: HTTP ${r.status}`)
    }
    let count
    if (form.manual) {
      // 2b. Custom server without /models: one tiny real request with the typed model ID.
      const r = await fetch(form.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders(form.apiKey, form.endpoint) },
        body: JSON.stringify({ model: form.manual, messages: [{ role: "user", content: "ping" }], max_tokens: 1 }),
        signal: timeout(),
      })
      if (r.status === 401 || r.status === 403) throw new Error("API key không hợp lệ")
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)}`)
      count = 1
    } else {
      // 2a. The model list (also validates the key on FPT, which answer 401 to a bad key).
      const r = await fetch(modelsUrl(form.endpoint), { headers: authHeaders(form.apiKey, form.endpoint), signal: timeout() })
      if (r.status === 401 || r.status === 403) throw new Error("API key không hợp lệ cho endpoint này")
      if (!r.ok) {
        if (p.id === "custom") {
          setManual(true)
          throw new Error(`server không có /models (HTTP ${r.status}). Nhập model ID bên dưới rồi bấm Kiểm tra kết nối lại.`)
        }
        throw new Error(`HTTP ${r.status}`)
      }
      const json = await r.json().catch(() => ({}))
      if (!Array.isArray(json.data)) throw new Error("phản hồi /models không hợp lệ")
      if (!sameForm(formState(), form)) return // the form changed while we waited
      setManual(false)
      count = fillModels(json.data, keep, p)
      if (!count) throw new Error("không có model chat nào hỗ trợ tool")
      $("modelFilter").hidden = count < 15
    }
    if (!sameForm(formState(), form)) return
    verified = form
    setConn(form.manual ? `✓ Kết nối thành công · model ${form.manual}` : `✓ Kết nối thành công · ${count} model · 👁 = xem được ảnh`, "good")
  } catch (e) {
    if (!manualModel) $("model").innerHTML = ""
    setConn(`✕ Không kết nối được: ${e?.name === "TimeoutError" ? "quá thời gian (20s)" : e?.message ?? e}`, "bad")
  } finally {
    $("testConn").disabled = false
    updateFormState()
  }
}

async function fillSettings() {
  saved = await getRawSettings()
  $("provider").value = saved.provider
  $("customEndpoint").value = saved.customEndpoint ?? ""
  $("apiKey").value = saved.apiKey
  $("vision").checked = saved.vision
  $("autoScreenshot").checked = saved.autoScreenshot
  $("maxSteps").value = saved.maxSteps
  $("settingsStatus").textContent = ""
  showProviderFields()
  setManual(!!saved.manualModel)
  $("modelManual").value = saved.manualModel ? saved.model : ""
  const p = provider()
  const ready = p.id === "custom" ? !!saved.customEndpoint : !!saved.apiKey
  if (ready) await testConnection(saved.model)
  else invalidate(p.id === "custom" ? "Nhập endpoint rồi bấm Kiểm tra kết nối." : "Nhập API key rồi bấm Kiểm tra kết nối.")
}

$("openSettings").addEventListener("click", async () => {
  const box = $("settings")
  box.hidden = !box.hidden
  if (!box.hidden) await fillSettings()
})
$("provider").addEventListener("change", () => {
  // Each provider has its own key.
  $("apiKey").value = saved?.keys?.[$("provider").value] ?? ""
  showProviderFields()
  setManual(false)
  invalidate("Bấm Kiểm tra kết nối để tải model của provider này.")
})
$("customEndpoint").addEventListener("input", () => {
  setManual(false)
  invalidate("Endpoint đã thay đổi: bấm Kiểm tra kết nối.")
})
$("apiKey").addEventListener("input", () => invalidate("Key đã thay đổi: bấm Kiểm tra kết nối."))
$("modelManual").addEventListener("input", () => {
  verified = null
  setConn("Bấm Kiểm tra kết nối để thử model này.")
  updateFormState()
})
for (const id of ["apiKey", "customEndpoint", "modelManual"]) {
  $(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault()
      testConnection($("model").value || saved?.model)
    }
  })
}
$("testConn").addEventListener("click", () => testConnection($("model").value || saved?.model))
$("model").addEventListener("change", updateFormState)
$("modelFilter").addEventListener("input", () => {
  const q = $("modelFilter").value.trim().toLowerCase()
  for (const group of $("model").querySelectorAll("optgroup")) {
    let any = false
    for (const o of group.children) {
      o.hidden = !!q && !o.value.toLowerCase().includes(q)
      any ||= !o.hidden
    }
    group.hidden = !any
  }
  const sel = $("model")
  if (sel.selectedOptions[0]?.hidden) {
    const first = [...sel.options].find((o) => !o.hidden)
    if (first) sel.value = first.value
  }
  updateFormState()
})

$("saveSettings").addEventListener("click", async () => {
  const form = formState()
  const model = chosenModel()
  if (!sameForm(verified, form) || !model) {
    $("settingsStatus").textContent = "Hãy kiểm tra kết nối thành công trước."
    return
  }
  const n = Math.round(Number($("maxSteps").value))
  const maxSteps = Number.isFinite(n) && n > 0 ? Math.max(5, Math.min(200, n)) : DEFAULT_MAX_STEPS
  await saveSettings({
    provider: form.provider,
    customEndpoint: form.provider === "custom" ? form.endpoint : saved?.customEndpoint ?? "",
    keys: { ...(saved?.keys ?? {}), [form.provider]: form.apiKey },
    model,
    manualModel,
    modelVision: manualModel ? true : modelVision.get(model) ?? true,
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

function configured(s) {
  const p = providerById(s.provider)
  return !!s.endpoint && !!s.model && (!!s.apiKey || p?.keyRequired === false)
}

function showModelStatus(s) {
  const text = configured(s)
    ? `${providerById(s.provider)?.label ?? "?"} · ${s.model}${s.modelVision === false ? " (chỉ text)" : ""}`
    : "Chưa cấu hình: mở ⚙"
  for (const x of sessions) if (!x.agent.running && !x.usage.prompt) x.setStatus(text)
}

// Release every debugger session (and the yellow "debugging" bar) when the panel closes.
addEventListener("pagehide", () => {
  for (const s of sessions) s.agent.dispose()
})

const s0 = await getSettings()
newSession()
showModelStatus(s0)
if (!configured(s0)) {
  $("settings").hidden = false
  await fillSettings()
}
