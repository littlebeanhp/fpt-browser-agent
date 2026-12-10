// ⚙ safety and comfort features: each one a switch, all on by default.
import type { ReactNode } from "react"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { NativeSelect } from "@/components/ui/native-select"
import { PERMISSION_LEVELS, type PermissionLevel } from "@/shared/permission"
import type { MessageKey } from "@/shared/i18n"
import type { Options, SettingsForm } from "@/sidepanel/store/use-settings-form"
import { Section } from "@/sidepanel/components/settings-ui"
import { useI18n } from "@/sidepanel/lib/use-i18n"

type Flag = { [K in keyof Options]: Options[K] extends boolean ? K : never }[keyof Options]

const SAFETY: Flag[] = ["redactUrls", "stopButton"]
const COMFORT: Flag[] = ["saveFiles", "notify", "saveChats", "dialogTool", "handoffTool", "qaTools"]

function Permission({ f }: { f: SettingsForm }) {
  const { t } = useI18n()
  return (
    <Field className="gap-1">
      <FieldLabel htmlFor="permission" className="text-xs font-medium">{t("feature.permission")}</FieldLabel>
      <NativeSelect id="permission" size="sm" className="w-full" value={f.options.permission} onChange={(e) => f.setOptions((o) => ({ ...o, permission: e.target.value as PermissionLevel }))}>
        {PERMISSION_LEVELS.map((l) => <option key={l} value={l}>{t(`permission.${l}`)} — {t(`permission.${l}.hint`)}</option>)}
      </NativeSelect>
      <FieldDescription className="text-xs">{t("feature.permission.hint")}</FieldDescription>
    </Field>
  )
}

function Toggle({ f, name }: { f: SettingsForm; name: Flag }) {
  const { t } = useI18n()
  return (
    <Field orientation="horizontal" className="items-start">
      <Checkbox id={name} checked={f.options[name]} onCheckedChange={(v) => f.setOptions((o) => ({ ...o, [name]: v === true }))} />
      <div className="flex flex-col gap-0.5">
        <FieldLabel htmlFor={name} className="text-xs font-medium">{t(`feature.${name}` as MessageKey)}</FieldLabel>
        <FieldDescription className="text-xs">{t(`feature.${name}.hint` as MessageKey)}</FieldDescription>
      </div>
    </Field>
  )
}

function Hosts({ f, name }: { f: SettingsForm; name: "blockedHosts" | "allowedHosts" }): ReactNode {
  const { t } = useI18n()
  return (
    <Field className="gap-1">
      <FieldLabel htmlFor={name} className="text-xs font-medium">{t(`feature.${name}` as MessageKey)}</FieldLabel>
      <Textarea id={name} rows={3} spellCheck={false} placeholder="example.com" value={f.options[name]} onChange={(e) => f.setOptions((o) => ({ ...o, [name]: e.target.value }))} />
      <FieldDescription className="text-xs">{t(`feature.${name}.hint` as MessageKey)}</FieldDescription>
    </Field>
  )
}

export function FeaturesSection({ f }: { f: SettingsForm }) {
  const { t } = useI18n()
  return (
    <>
      <Section title={t("feature.safety")}>
        <Permission f={f} />
        {SAFETY.map((n) => <Toggle key={n} f={f} name={n} />)}
        <Hosts f={f} name="blockedHosts" />
        <Hosts f={f} name="allowedHosts" />
      </Section>
      <Section title={t("feature.comfort")}>
        {COMFORT.map((n) => <Toggle key={n} f={f} name={n} />)}
      </Section>
    </>
  )
}
