// ⚙ form state: provider (+ endpoint) → key → "Kiểm tra kết nối" → model → Lưu.
// Model and Lưu stay locked until exactly what is in the form has passed the connection check.
import { useCallback, useEffect, useRef, useState } from "react"
import { PROVIDERS, providerById, toChatUrl, type ProviderId } from "../../shared/providers"
import { clampSteps, getRawSettings, saveSettings, type Settings } from "../../shared/settings"
import { checkConnection, pickModel, type ModelInfo } from "../lib/connection-check"

export type ConnState = { kind: "idle" | "checking" | "good" | "bad"; text: string }

interface Form {
  provider: ProviderId
  customEndpoint: string
  apiKey: string
  manual: boolean
  manualModel: string
}

const sig = (f: Form) =>
  JSON.stringify([f.provider, f.provider === "custom" ? toChatUrl(f.customEndpoint) : "", f.apiKey.trim(), f.manual, f.manual ? f.manualModel.trim() : ""])

export function useSettingsForm(onSaved: () => void) {
  const [saved, setSaved] = useState<Settings>()
  const [form, setFormState] = useState<Form>({ provider: PROVIDERS[0].id, customEndpoint: "", apiKey: "", manual: false, manualModel: "" })
  const [models, setModels] = useState<ModelInfo[]>([])
  const [model, setModel] = useState("")
  const [conn, setConn] = useState<ConnState>({ kind: "idle", text: "" })
  const [verified, setVerified] = useState<string>()
  const [options, setOptions] = useState({ vision: true, autoScreenshot: true, maxSteps: "40" })
  const [status, setStatus] = useState("")
  const latest = useRef(form)
  latest.current = form

  const provider = providerById(form.provider) ?? PROVIDERS[0]
  const isVerified = verified !== undefined && verified === sig(form)
  const chosenModel = form.manual ? form.manualModel.trim() : model

  const test = useCallback(async (f: Form, keep?: string) => {
    const p = providerById(f.provider) ?? PROVIDERS[0]
    const endpoint = p.id === "custom" ? toChatUrl(f.customEndpoint) : p.url
    setVerified(undefined)
    setConn({ kind: "checking", text: "Đang kiểm tra…" })
    const res = await checkConnection({ provider: p, endpoint, apiKey: f.apiKey.trim(), manual: f.manual ? f.manualModel.trim() : "" })
    if (sig(latest.current) !== sig(f)) return // the form changed while we waited
    if (!res.ok) {
      if (res.needManual) setFormState((x) => ({ ...x, manual: true }))
      if (!f.manual) setModels([])
      setConn({ kind: "bad", text: `Không kết nối được: ${res.message}` })
      return
    }
    if (!f.manual) {
      setModels(res.models)
      setModel(pickModel(res.models, keep, p.preferred))
    }
    setVerified(sig(f))
    setConn({ kind: "good", text: res.message })
  }, [])

  /** Load stored settings into the form; re-check right away when they are complete. */
  const load = useCallback(async () => {
    const s = await getRawSettings()
    const f: Form = { provider: s.provider, customEndpoint: s.customEndpoint, apiKey: s.apiKey, manual: s.manualModel, manualModel: s.manualModel ? s.model : "" }
    setSaved(s)
    setFormState(f)
    latest.current = f
    setModels([])
    setModel(s.model)
    setOptions({ vision: s.vision, autoScreenshot: s.autoScreenshot, maxSteps: String(s.maxSteps) })
    setStatus("")
    const ready = s.provider === "custom" ? !!s.customEndpoint : !!s.apiKey
    if (ready) await test(f, s.model)
    else {
      setVerified(undefined)
      setConn({ kind: "idle", text: s.provider === "custom" ? "Nhập endpoint rồi bấm Kiểm tra kết nối." : "Nhập API key rồi bấm Kiểm tra kết nối." })
    }
  }, [test])

  useEffect(() => {
    void load()
  }, [load])

  /** Edits that change what was verified: lock model + save again. */
  const edit = (patch: Partial<Form>, message: string) => {
    const next = { ...latest.current, ...patch }
    setFormState(next)
    latest.current = next
    setVerified(undefined)
    if (!next.manual) setModels([])
    setConn({ kind: "idle", text: message })
  }

  const setProvider = (id: ProviderId) =>
    edit({ provider: id, apiKey: saved?.keys[id] ?? "", manual: false }, "Bấm Kiểm tra kết nối để tải model của provider này.")

  const save = async () => {
    if (!isVerified || !chosenModel) {
      setStatus("Hãy kiểm tra kết nối thành công trước.")
      return
    }
    const maxSteps = clampSteps(options.maxSteps)
    const info = models.find((m) => m.id === chosenModel)
    // Re-read: another window may have saved other providers' keys since this form was loaded.
    const current = await getRawSettings()
    await saveSettings({
      provider: form.provider,
      customEndpoint: form.provider === "custom" ? toChatUrl(form.customEndpoint) : current.customEndpoint,
      keys: { ...current.keys, [form.provider]: form.apiKey.trim() },
      model: chosenModel,
      manualModel: form.manual,
      modelVision: form.manual ? undefined : info?.vision,
      vision: options.vision,
      autoScreenshot: options.autoScreenshot,
      maxSteps,
    })
    setOptions((o) => ({ ...o, maxSteps: String(maxSteps) }))
    setSaved(await getRawSettings())
    setStatus("Đã lưu. Áp dụng cho lượt gửi tiếp theo của mọi session.")
    onSaved()
  }

  return {
    provider,
    form,
    models,
    model,
    conn,
    options,
    status,
    isVerified,
    canSave: isVerified && !!chosenModel,
    save,
    setProvider,
    setEndpoint: (v: string) => edit({ customEndpoint: v, manual: false }, "Endpoint đã thay đổi: bấm Kiểm tra kết nối."),
    setApiKey: (v: string) => edit({ apiKey: v }, "Key đã thay đổi: bấm Kiểm tra kết nối."),
    setManualModel: (v: string) => edit({ manualModel: v }, "Bấm Kiểm tra kết nối để thử model này."),
    setModel,
    setOptions,
    test: () => test(form, model || saved?.model),
  }
}

export type SettingsForm = ReturnType<typeof useSettingsForm>
