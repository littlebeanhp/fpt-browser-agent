// ⚙ steps 1–2: provider (+ Custom endpoint), API key, connection check.
import { CircleAlert, CircleCheck, Eye, EyeOff } from "lucide-react"
import { useState, type KeyboardEvent } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { PROVIDERS, type ProviderId } from "../../shared/providers"
import type { SettingsForm } from "../store/use-settings-form"
import { Hint, Section } from "./settings-ui"

const TONE = { idle: "text-muted-foreground", checking: "text-primary-text", good: "text-success", bad: "text-destructive" }

export function ConnStatus({ conn }: { conn: SettingsForm["conn"] }) {
  if (!conn.text) return <div id="connStatus" hidden />
  const Icon = conn.kind === "good" ? CircleCheck : conn.kind === "bad" ? CircleAlert : null
  return (
    <div id="connStatus" className={cn("flex items-start gap-1.5 text-xs", TONE[conn.kind])} role="status">
      {conn.kind === "checking" ? <Spinner className="mt-0.5 size-3.5" aria-hidden /> : Icon && <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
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
        <NativeSelect id="provider" className="w-full" aria-label="Provider" value={f.form.provider} onChange={(e) => f.setProvider(e.target.value as ProviderId)}>
          {PROVIDERS.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {f.provider.id === "custom" ? (
          <Field id="customRow" className="gap-1">
            <FieldLabel htmlFor="customEndpoint" className="text-xs font-normal text-foreground-2">
              Endpoint (OpenAI-compatible)
            </FieldLabel>
            <Input
              id="customEndpoint"
              type="url"
              spellCheck={false}
              placeholder="https://api.example.com/v1"
              value={f.form.customEndpoint}
              onChange={(e) => f.setEndpoint(e.target.value)}
              onKeyDown={onEnter}
            />
            <Hint>Base URL …/v1 hoặc đầy đủ …/chat/completions. Bắt buộc https:// (http chỉ cho localhost).</Hint>
          </Field>
        ) : (
          <Hint>{f.provider.url.replace(/\/chat\/completions$/, "")}</Hint>
        )}
      </Section>

      <Section n={2} title="API key" extra={!f.provider.keyRequired && <span id="keyOptional" className="text-xs font-normal text-muted-foreground">(bỏ trống nếu server không cần)</span>}>
        <div className="flex gap-2">
          <InputGroup className="min-w-0 flex-1">
            <InputGroupInput
              id="apiKey"
              type={showKey ? "text" : "password"}
              spellCheck={false}
              autoComplete="off"
              aria-label="API key"
              placeholder={f.provider.keyPlaceholder}
              value={f.form.apiKey}
              onChange={(e) => f.setApiKey(e.target.value)}
              onKeyDown={onEnter}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" onClick={() => setShowKey(!showKey)} aria-label={showKey ? "Ẩn key" : "Hiện key"}>
                {showKey ? <EyeOff /> : <Eye />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <Button id="testConn" variant="outline" disabled={f.conn.kind === "checking"} onClick={() => void f.test()}>
            Kiểm tra kết nối
          </Button>
        </div>
        <ConnStatus conn={f.conn} />
        <Hint>Key chỉ lưu trong chrome.storage.local trên máy này và chỉ gửi tới endpoint của provider đã chọn.</Hint>
      </Section>
    </>
  )
}
