// ⚙ form state: provider (+ endpoint) → key → "Check connection" → model → Save.
// Model and Save stay locked until exactly what is in the form has passed the connection check.
import { useCallback, useEffect, useRef, useState } from "react"
import { PROVIDERS, providerById, toChatUrl, type ProviderId } from "@/shared/providers"
import { clampGoalTurns, clampSteps, DEFAULT_GOAL_TURNS, DEFAULT_MAX_STEPS, getRawSettings, parseHosts, saveSettings, type Settings } from "@/shared/settings"
import { t, textOf, type Text } from "@/shared/i18n"
import type { PermissionLevel } from "@/shared/permission"
import { forgetChats } from "@/sidepanel/lib/chat-storage"
import { requestNotifyPermission } from "@/sidepanel/lib/notify"
import { checkConnection, pickModel, type ModelInfo } from "@/sidepanel/lib/connection-check"

/** The ⚙ options as the form edits them (host lists as text, one per line). */
export interface Options {
  vision: boolean
  autoScreenshot: boolean
  maxSteps: string
  goalMaxTurns: string
  permission: PermissionLevel
  qaTools: boolean
  redactUrls: boolean
  stopButton: boolean
  notify: boolean
  saveChats: boolean
  dialogTool: boolean
  handoffTool: boolean
  saveFiles: boolean
  blockedHosts: string
  allowedHosts: string
}

const DEFAULT_OPTIONS: Options = {
  vision: true, autoScreenshot: true, maxSteps: String(DEFAULT_MAX_STEPS), goalMaxTurns: String(DEFAULT_GOAL_TURNS), permission: "auto", qaTools: false, redactUrls: true, stopButton: true,
  notify: true, saveChats: true, dialogTool: true, handoffTool: true, saveFiles: true, blockedHosts: "", allowedHosts: "",
}

const optionsOf = (s: Settings): Options => ({
  vision: s.vision,
  autoScreenshot: s.autoScreenshot,
  maxSteps: String(s.maxSteps),
  goalMaxTurns: String(s.goalMaxTurns),
  permission: s.permission,
  qaTools: s.qaTools,
  redactUrls: s.redactUrls,
  stopButton: s.stopButton,
  notify: s.notify,
  saveChats: s.saveChats,
  dialogTool: s.dialogTool,
  handoffTool: s.handoffTool,
  saveFiles: s.saveFiles,
  blockedHosts: s.blockedHosts.join("\n"),
  allowedHosts: s.allowedHosts.join("\n"),
})

export type ConnState = { kind: "idle" | "checking" | "good" | "bad"; text: Text }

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
  const [options, setOptions] = useState<Options>(DEFAULT_OPTIONS)
  const [status, setStatus] = useState<Text>("")
  const latest = useRef(form)
  latest.current = form

  const provider = providerById(form.provider) ?? PROVIDERS[0]
  const isVerified = verified !== undefined && verified === sig(form)
  const chosenModel = form.manual ? form.manualModel.trim() : model

  const test = useCallback(async (f: Form, keep?: string) => {
    const p = providerById(f.provider) ?? PROVIDERS[0]
    const endpoint = p.id === "custom" ? toChatUrl(f.customEndpoint) : p.url
    setVerified(undefined)
    setConn({ kind: "checking", text: () => t("form.checking") })
    const res = await checkConnection({ provider: p, endpoint, apiKey: f.apiKey.trim(), manual: f.manual ? f.manualModel.trim() : "" })
    if (sig(latest.current) !== sig(f)) return // the form changed while we waited
    if (!res.ok) {
      if (res.needManual) setFormState((x) => ({ ...x, manual: true }))
      if (!f.manual) setModels([])
      setConn({ kind: "bad", text: () => t("form.failed", { reason: textOf(res.message) }) })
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
    setOptions(optionsOf(s))
    setStatus("")
    const ready = s.provider === "custom" ? !!s.customEndpoint : !!s.apiKey
    if (ready) await test(f, s.model)
    else {
      setVerified(undefined)
      setConn({ kind: "idle", text: () => t(s.provider === "custom" ? "form.enterEndpoint" : "form.enterKey") })
    }
  }, [test])

  useEffect(() => {
    void load()
  }, [load])

  /** Edits that change what was verified: lock model + save again. */
  const edit = (patch: Partial<Form>, message: Text) => {
    const next = { ...latest.current, ...patch }
    setFormState(next)
    latest.current = next
    setVerified(undefined)
    if (!next.manual) setModels([])
    setConn({ kind: "idle", text: message })
  }

  const setProvider = (id: ProviderId) =>
    edit({ provider: id, apiKey: saved?.keys[id] ?? "", manual: false }, () => t("form.providerChanged"))

  const save = async () => {
    if (!isVerified || !chosenModel) {
      setStatus(() => () => t("form.verifyFirst")) // updater returning the lazy message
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
      goalMaxTurns: clampGoalTurns(options.goalMaxTurns),
      permission: options.permission,
      confirmRisky: options.permission !== "turbo",
      qaTools: options.qaTools,
      redactUrls: options.redactUrls,
      stopButton: options.stopButton,
      notify: options.notify,
      saveChats: options.saveChats,
      dialogTool: options.dialogTool,
      handoffTool: options.handoffTool,
      saveFiles: options.saveFiles,
      blockedHosts: parseHosts(options.blockedHosts),
      allowedHosts: parseHosts(options.allowedHosts),
    })
    // Save is a user gesture: the only place Chrome lets the extension ask for the notification permission.
    if (options.notify) await requestNotifyPermission()
    if (!options.saveChats) await forgetChats()
    setOptions((o) => ({ ...o, maxSteps: String(maxSteps), goalMaxTurns: String(clampGoalTurns(o.goalMaxTurns)), blockedHosts: parseHosts(o.blockedHosts).join("\n"), allowedHosts: parseHosts(o.allowedHosts).join("\n") }))
    setSaved(await getRawSettings())
    setStatus(() => () => t("form.saved"))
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
    setEndpoint: (v: string) => edit({ customEndpoint: v, manual: false }, () => t("form.endpointChanged")),
    setApiKey: (v: string) => edit({ apiKey: v }, () => t("form.keyChanged")),
    setManualModel: (v: string) => edit({ manualModel: v }, () => t("form.manualChanged")),
    setModel,
    setOptions,
    test: () => test(form, model || saved?.model),
  }
}

export type SettingsForm = ReturnType<typeof useSettingsForm>
