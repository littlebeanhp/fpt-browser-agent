// ⚙ steps 1–2: provider (+ Custom endpoint), API key, connection check.
import { CircleAlert, CircleCheck, Eye, EyeOff, LoaderCircle } from "lucide-react"
import { useState, type KeyboardEvent } from "react"
import { PROVIDERS, type ProviderId } from "../../shared/providers"
import type { SettingsForm } from "../store/use-settings-form"
import { Hint, Section } from "./settings-ui"

const TONE = { idle: "text-muted", checking: "text-accent-fg", good: "text-ok", bad: "text-danger" }

export function ConnStatus({ conn }: { conn: SettingsForm["conn"] }) {
  if (!conn.text) return <div id="connStatus" hidden />
  const Icon = conn.kind === "good" ? CircleCheck : conn.kind === "bad" ? CircleAlert : conn.kind === "checking" ? LoaderCircle : null
  return (
    <div id="connStatus" className={`flex items-start gap-1.5 text-xs ${TONE[conn.kind]}`} role="status">
      {Icon && <Icon size={14} className={`mt-0.5 shrink-0 ${conn.kind === "checking" ? "animate-spin" : ""}`} aria-hidden />}
      <span>{conn.text}</span>
    </div>
  )
}

export function ConnectionSection({ f }: { f: SettingsForm }) {
  const [showKey, setShowKey] = useState(false)
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      void f.test()
    }
  }
  return (
    <>
      <Section n={1} title="Provider">
        <select id="provider" className="field" value={f.form.provider} onChange={(e) => f.setProvider(e.target.value as ProviderId)}>
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        {f.provider.id === "custom" ? (
          <label id="customRow" className="flex flex-col gap-1 text-xs text-fg-2">
            <span>Endpoint (OpenAI-compatible)</span>
            <input
              id="customEndpoint"
              className="field"
              type="url"
              spellCheck={false}
              placeholder="https://api.example.com/v1"
              value={f.form.customEndpoint}
              onChange={(e) => f.setEndpoint(e.target.value)}
              onKeyDown={onEnter}
            />
            <Hint>Base URL …/v1 hoặc đầy đủ …/chat/completions. Bắt buộc https:// (http chỉ cho localhost).</Hint>
          </label>
        ) : (
          <Hint>{f.provider.url.replace(/\/chat\/completions$/, "")}</Hint>
        )}
      </Section>

      <Section n={2} title="API key" extra={!f.provider.keyRequired && <span id="keyOptional" className="text-xs font-normal text-muted">(bỏ trống nếu server không cần)</span>}>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              id="apiKey"
              className="field pr-9"
              type={showKey ? "text" : "password"}
              spellCheck={false}
              autoComplete="off"
              placeholder={f.provider.keyPlaceholder}
              value={f.form.apiKey}
              onChange={(e) => f.setApiKey(e.target.value)}
              onKeyDown={onEnter}
            />
            <button type="button" className="icon-btn absolute top-1 right-1 size-[26px]" onClick={() => setShowKey(!showKey)} aria-label={showKey ? "Ẩn key" : "Hiện key"}>
              {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
          <button id="testConn" type="button" className="btn" disabled={f.conn.kind === "checking"} onClick={() => void f.test()}>
            Kiểm tra kết nối
          </button>
        </div>
        <ConnStatus conn={f.conn} />
        <Hint>Key chỉ lưu trong chrome.storage.local trên máy này và chỉ gửi tới endpoint của provider đã chọn.</Hint>
      </Section>
    </>
  )
}
