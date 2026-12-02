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
import { PROVIDERS, type ProviderId } from "@/shared/providers"
import type { SettingsForm } from "@/sidepanel/store/use-settings-form"
import { Hint, Section } from "@/sidepanel/components/settings-ui"
import { textOf } from "@/shared/i18n"
import { useI18n } from "@/sidepanel/lib/use-i18n"

const TONE = { idle: "text-muted-foreground", checking: "text-primary-text", good: "text-success", bad: "text-destructive" }

export function ConnStatus({ conn }: { conn: SettingsForm["conn"] }) {
  if (!conn.text) return <div id="connStatus" hidden />
  const Icon = conn.kind === "good" ? CircleCheck : conn.kind === "bad" ? CircleAlert : null
  return (
    <div id="connStatus" className={cn("flex items-start gap-1.5 text-xs", TONE[conn.kind])} role="status">
      {conn.kind === "checking" ? <Spinner className="mt-0.5 size-3.5" aria-hidden /> : Icon && <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
      <span>{textOf(conn.text)}</span>
    </div>
  )
}

export function ConnectionSection({ f }: { f: SettingsForm }) {
  const { t } = useI18n()
  const [showKey, setShowKey] = useState(false)
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      void f.test()
    }
  }
  return (
    <>
      <Section n={1} title={t("settings.provider")}>
        <NativeSelect id="provider" className="w-full" aria-label={t("settings.provider")} value={f.form.provider} onChange={(e) => f.setProvider(e.target.value as ProviderId)}>
          {PROVIDERS.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {f.provider.id === "custom" ? (
          <Field id="customRow" className="gap-1">
            <FieldLabel htmlFor="customEndpoint" className="text-xs font-normal text-foreground-2">
              {t("settings.endpoint")}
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
            <Hint>{t("settings.endpointHint")}</Hint>
          </Field>
        ) : (
          <Hint>{f.provider.url.replace(/\/chat\/completions$/, "")}</Hint>
        )}
      </Section>

      <Section n={2} title={t("settings.apiKey")} extra={!f.provider.keyRequired && <span id="keyOptional" className="text-xs font-normal text-muted-foreground">{t("settings.keyOptional")}</span>}>
        <div className="flex gap-2">
          <InputGroup className="min-w-0 flex-1">
            <InputGroupInput
              id="apiKey"
              type={showKey ? "text" : "password"}
              spellCheck={false}
              autoComplete="off"
              aria-label={t("settings.apiKey")}
              placeholder={f.provider.keyPlaceholder ?? t("provider.keyOptional")}
              value={f.form.apiKey}
              onChange={(e) => f.setApiKey(e.target.value)}
              onKeyDown={onEnter}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" onClick={() => setShowKey(!showKey)} aria-label={t(showKey ? "settings.hideKey" : "settings.showKey")}>
                {showKey ? <EyeOff /> : <Eye />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <Button id="testConn" variant="outline" disabled={f.conn.kind === "checking"} onClick={() => void f.test()}>
            {t("settings.test")}
          </Button>
        </div>
        <ConnStatus conn={f.conn} />
        <Hint>{t("settings.keyHint")}</Hint>
      </Section>
    </>
  )
}
