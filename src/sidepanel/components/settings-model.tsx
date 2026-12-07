// ⚙ step 3: model (list with filter, or a typed ID) + behaviour options.
import { ChevronRight } from "lucide-react"
import { useMemo, useState } from "react"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select"
import type { SettingsForm } from "@/sidepanel/store/use-settings-form"
import { Hint, Section } from "@/sidepanel/components/settings-ui"
import { useI18n } from "@/sidepanel/lib/use-i18n"

const FILTER_MIN = 15

export function ModelSection({ f }: { f: SettingsForm }) {
  const { t } = useI18n()
  const [filter, setFilter] = useState("")
  const locked = !f.isVerified
  const q = filter.trim().toLowerCase()
  const visible = useMemo(() => {
    const shown = q ? f.models.filter((m) => m.id.toLowerCase().includes(q) || m.id === f.model) : f.models
    return { tools: shown.filter((m) => m.tools), others: shown.filter((m) => !m.tools) }
  }, [f.models, f.model, q])
  const option = (m: (typeof f.models)[number]) => (
    <NativeSelectOption key={m.id} value={m.id}>
      {m.id}
      {m.vision ? "  👁" : ""}
    </NativeSelectOption>
  )
  return (
    <Section n={3} title={t("settings.model")}>
      {f.form.manual ? (
        <Input
          id="modelManual"
          type="text"
          spellCheck={false}
          aria-label={t("settings.modelId")}
          placeholder={t("settings.modelManual")}
          value={f.form.manualModel}
          onChange={(e) => f.setManualModel(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void f.test())}
        />
      ) : (
        <>
          {f.models.length >= FILTER_MIN && (
            <Input id="modelFilter" type="search" spellCheck={false} aria-label={t("settings.modelFilterLabel")} placeholder={t("settings.modelFilter")} value={filter} disabled={locked} onChange={(e) => setFilter(e.target.value)} />
          )}
          <NativeSelect id="model" className="w-full" aria-label={t("settings.model")} value={f.model} disabled={locked} onChange={(e) => f.setModel(e.target.value)}>
            {visible.tools.length > 0 && <NativeSelectOptGroup label={t("settings.groupTools")}>{visible.tools.map(option)}</NativeSelectOptGroup>}
            {visible.others.length > 0 && <NativeSelectOptGroup label={t("settings.groupOthers")}>{visible.others.map(option)}</NativeSelectOptGroup>}
          </NativeSelect>
          <Hint>{t(locked ? "settings.modelLocked" : "settings.modelVisionHint")}</Hint>
        </>
      )}
    </Section>
  )
}

export function OptionsSection({ f }: { f: SettingsForm }) {
  const { t } = useI18n()
  const set = f.setOptions
  return (
    <Card size="sm" className="rounded-lg py-0 shadow-xs ring-border">
      <Collapsible className="group/options p-3">
        <CollapsibleTrigger className="flex w-full items-center gap-1 rounded-sm text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-data-[state=open]/options:rotate-90" />
          {t("settings.advanced")}
        </CollapsibleTrigger>
        <CollapsibleContent forceMount className="mt-3 flex flex-col gap-3 data-[state=closed]:hidden">
          <Field orientation="horizontal" className="items-start">
            <Checkbox id="vision" checked={f.options.vision} onCheckedChange={(v) => set((o) => ({ ...o, vision: v === true }))} />
            <FieldLabel htmlFor="vision" className="text-xs font-normal">{t("settings.vision")}</FieldLabel>
          </Field>
          <Field orientation="horizontal" className="items-start">
            <Checkbox id="autoScreenshot" checked={f.options.autoScreenshot} onCheckedChange={(v) => set((o) => ({ ...o, autoScreenshot: v === true }))} />
            <FieldLabel htmlFor="autoScreenshot" className="text-xs font-normal">{t("settings.autoScreenshot")}</FieldLabel>
          </Field>
          <Field className="gap-1">
            <FieldLabel htmlFor="maxSteps" className="text-xs font-normal text-foreground-2">{t("settings.maxSteps")}</FieldLabel>
            <Input id="maxSteps" type="number" min={5} max={200} step={1} value={f.options.maxSteps} onChange={(e) => set((o) => ({ ...o, maxSteps: e.target.value }))} />
          </Field>
          <Field className="gap-1">
            <FieldLabel htmlFor="goalMaxTurns" className="text-xs font-normal text-foreground-2">{t("settings.goalMaxTurns")}</FieldLabel>
            <Input id="goalMaxTurns" type="number" min={1} max={100} step={1} value={f.options.goalMaxTurns} onChange={(e) => set((o) => ({ ...o, goalMaxTurns: e.target.value }))} />
          </Field>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}
