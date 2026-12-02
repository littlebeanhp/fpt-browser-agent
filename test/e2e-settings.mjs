// ⚙ settings flow: provider → key → check → model → save, against real providers (bad keys) and the mock.
import { check, wait } from "./e2e-env.mjs"

export function settingsDriver(panel) {
  const form = () =>
    panel.evaluate(() => {
      const $ = (id) => document.getElementById(id)
      return {
        open: !!$("settings"),
        providers: [...document.querySelectorAll("#provider option")].map((o) => o.value),
        provider: $("provider")?.value,
        customVisible: !!$("customRow"),
        keyOptionalVisible: !!$("keyOptional"),
        keyPlaceholder: $("apiKey")?.placeholder,
        key: $("apiKey")?.value,
        conn: $("connStatus")?.textContent ?? "",
        modelDisabled: !$("model") || $("model").disabled,
        model: $("model")?.value,
        models: document.querySelectorAll("#model option").length,
        manualVisible: !!$("modelManual"),
        saveDisabled: $("saveSettings")?.disabled,
        maxSteps: $("maxSteps")?.value,
      }
    })
  // React tracks input values: set through the native setter so onChange fires.
  const setValue = (id, value) =>
    panel.evaluate((id, value) => {
      const el = document.getElementById(id)
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value)
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }))
    }, id, value)
  const setForm = async (provider, key) => {
    if ((await form()).provider !== provider) await setValue("provider", provider)
    await setValue("apiKey", key)
  }
  const testConn = async () => {
    await panel.click("#testConn")
    await panel.waitForFunction(() => !/Đang kiểm tra/.test(document.getElementById("connStatus")?.textContent ?? "") && !document.getElementById("testConn").disabled, { timeout: 30000 })
    return form()
  }
  const stored = () => panel.evaluate(async () => (await chrome.storage.local.get("settings")).settings)
  const save = async () => {
    await panel.click("#saveSettings")
    await wait(300)
    return stored()
  }
  const close = async () => {
    if (await panel.$("#closeSettings")) await panel.click("#closeSettings")
    await panel.waitForFunction(() => !document.getElementById("settings"), { timeout: 5000 })
  }
  const open = async () => {
    await wait(700) // saving closes the view after 600 ms
    if (!(await panel.$("#settings"))) await panel.click("#openSettings")
    await panel.waitForFunction(() => /thành công|Không kết nối/.test(document.getElementById("connStatus")?.textContent ?? ""), { timeout: 30000 })
  }
  return { form, setValue, setForm, testConn, stored, save, close, open }
}

export async function settingsTests(panel, { base, apiKey }) {
  const d = settingsDriver(panel)
  let f = await d.form()
  check("no key → settings open automatically", f.open)
  check("API key field starts empty", f.key === "")
  check("providers = Token Factory, MKP, OpenRouter, Custom", JSON.stringify(f.providers) === JSON.stringify(["token-factory", "mkp", "openrouter", "custom"]), String(f.providers))
  check("default max steps shown = 200", f.maxSteps === "200", f.maxSteps)
  check("model + save locked before connection check", f.modelDisabled && f.saveDisabled)
  check("custom endpoint field hidden for FPT", !f.customVisible)
  check("composer disabled until configured", (await panel.$("#input")) === null)
  f = await d.testConn()
  check("check with empty key refused", /Nhập API key/.test(f.conn) && f.saveDisabled, f.conn)
  await d.setForm("token-factory", "sk-invalid-123")
  f = await d.testConn()
  check("Token Factory: bad key → rejected", /không hợp lệ/.test(f.conn) && f.saveDisabled && f.modelDisabled, f.conn)
  await d.setForm("mkp", "sk-invalid-123")
  f = await d.testConn()
  check("MKP: bad key → rejected", /không hợp lệ/.test(f.conn) && f.saveDisabled && f.modelDisabled, f.conn)
  await d.setForm("openrouter", "sk-or-v1-invalid")
  f = await d.testConn()
  check("OpenRouter: key placeholder", f.keyPlaceholder.startsWith("sk-or-v1"), f.keyPlaceholder)
  check("OpenRouter: bad key → rejected via /key", /không hợp lệ/.test(f.conn) && f.saveDisabled && f.modelDisabled, f.conn)
  check("nothing saved while unverified", (await d.stored()) === undefined)

  await d.setValue("provider", "custom")
  f = await d.form()
  check("Custom: endpoint field + 'key optional' shown", f.customVisible && f.keyOptionalVisible)
  await d.setValue("customEndpoint", "http://evil.example/v1")
  f = await d.testConn()
  check("Custom: plain-http remote endpoint refused", /https/.test(f.conn) && f.saveDisabled, f.conn)
  await d.setValue("customEndpoint", "https://user:pw@example.com/v1")
  f = await d.testConn()
  check("Custom: credentials in URL refused", /đăng nhập/.test(f.conn) && f.saveDisabled, f.conn)
  await d.setValue("customEndpoint", `${base}/mock/v1`)
  await d.setValue("apiKey", "bad-key")
  f = await d.testConn()
  check("Custom: bad key → rejected", /không hợp lệ/.test(f.conn) && f.saveDisabled, f.conn)
  await d.setValue("apiKey", "good-key")
  f = await d.testConn()
  check("Custom: good key → models listed", /thành công/.test(f.conn) && f.models === 2 && f.model === "mock-model", `${f.conn} / ${f.model}`)
  let st = await d.save()
  check(
    "Custom: saved provider, normalized endpoint, own key, text-only",
    st?.provider === "custom" && st?.customEndpoint === `${base}/mock/v1/chat/completions` && st?.keys?.custom === "good-key" && st?.model === "mock-model" && st?.modelVision === false,
    JSON.stringify({ ...st, keys: Object.keys(st?.keys ?? {}) }),
  )
  await d.open()
  await d.setValue("customEndpoint", `${base}/nomodels/v1`)
  await d.setValue("apiKey", "")
  f = await d.testConn()
  check("Custom without /models → asks for a model ID", f.manualVisible && /model ID/.test(f.conn) && f.saveDisabled, f.conn)
  await d.setValue("modelManual", "wrong-model")
  f = await d.testConn()
  check("Custom manual: unknown model rejected", /HTTP 400/.test(f.conn) && f.saveDisabled, f.conn)
  await d.setValue("modelManual", "my-model")
  f = await d.testConn()
  check("Custom manual: real model accepted", /thành công/.test(f.conn) && !f.saveDisabled, f.conn)
  st = await d.save()
  check("Custom manual: saved", st?.manualModel === true && st?.model === "my-model" && st?.keys?.custom === "", JSON.stringify({ ...st, keys: Object.keys(st?.keys ?? {}) }))
  await d.open()
  f = await d.form()
  check("reopen Custom manual: re-verified with the typed model", /model my-model/.test(f.conn) && f.manualVisible, f.conn)
  await d.setValue("customEndpoint", `${base}/mock/v1`)
  await d.setValue("apiKey", "good-key")
  await d.testConn()
  await d.setValue("maxSteps", "999")
  st = await d.save()
  check("Custom: switched back to list mode", st?.manualModel === false && st?.model === "mock-model")
  check("max steps clamped to 200 on save", st?.maxSteps === 200, String(st?.maxSteps))

  if (apiKey) {
    await d.open()
    await d.setForm("token-factory", apiKey)
    f = await d.testConn()
    check("Token Factory: good key → connected", /thành công/.test(f.conn) && !f.modelDisabled && f.models > 3, `${f.conn} (${f.models})`)
    check("preferred model preselected", f.model === "Qwen3.8-27B", f.model)
    await d.setValue("apiKey", apiKey + "x")
    f = await d.form()
    check("editing the key re-locks model + save", f.modelDisabled && f.saveDisabled)
    await d.setValue("provider", "custom")
    f = await d.form()
    check("switch to Custom: its own key restored", f.key === "good-key" && f.customVisible)
    await d.close()
  }

  // Old (pre-provider) settings format migrates: keys by endpoint URL → keys by provider id.
  await wait(700)
  if (await panel.$("#settings")) await d.close()
  const keep = await d.stored()
  const url = "https://mkp-api.fptcloud.com/v1/chat/completions"
  await panel.evaluate((url) => chrome.storage.local.set({ settings: { endpoint: url, keys: { [url]: "old-mkp-key" }, model: "Qwen3.8-27B" } }), url)
  await panel.click("#openSettings")
  await panel.waitForFunction(() => document.getElementById("provider")?.value === "mkp", { timeout: 5000 }).catch(() => {})
  f = await d.form()
  check("old settings migrate to provider + per-provider key", f.provider === "mkp" && f.key === "old-mkp-key", JSON.stringify({ p: f.provider, k: f.key }))
  await panel.evaluate((s) => chrome.storage.local.set({ settings: s }), keep)
  await d.close()
}
