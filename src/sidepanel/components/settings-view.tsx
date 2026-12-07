import { ChevronLeft, Languages } from "lucide-react"
import { useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { LANGS, setLang, textOf, type Lang } from "@/shared/i18n"
import { useI18n } from "@/sidepanel/lib/use-i18n"
import { useSettingsForm } from "@/sidepanel/store/use-settings-form"
import { ConnectionSection } from "@/sidepanel/components/settings-connection"
import { FeaturesSection } from "@/sidepanel/components/settings-features"
import { ModelSection, OptionsSection } from "@/sidepanel/components/settings-model"

export function SettingsView({ onClose, canClose }: { onClose: () => void; canClose: boolean }) {
  const { t, lang } = useI18n()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // Close shortly after saving, so the "saved" confirmation is seen; cancelled if the view goes away first.
  const f = useSettingsForm(() => (timer.current = setTimeout(onClose, 600)))
  return (
    <div id="settings" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 px-3 pt-3">
        {canClose && (
          <Button id="closeSettings" variant="ghost" size="icon-sm" onClick={onClose} aria-label={t("settings.back")}>
            <ChevronLeft />
          </Button>
        )}
        <h2 className="text-base font-semibold">{t("settings.title")}</h2>
        {/* Applies at once, independent of Save (which needs a verified connection). */}
        <div className="ml-auto flex items-center gap-1.5 text-muted-foreground">
          <Languages className="size-4" aria-hidden />
          <NativeSelect id="language" size="sm" aria-label={t("settings.language")} value={lang} onChange={(e) => void setLang(e.target.value as Lang)}>
            {LANGS.map((l) => (
              <NativeSelectOption key={l.id} value={l.id}>
                {l.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      {!canClose && <p className="px-3 pt-2 text-xs text-foreground-2">{t("settings.intro")}</p>}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3 [&>*]:shrink-0">
        <ConnectionSection f={f} />
        <ModelSection f={f} />
        <FeaturesSection f={f} />
        <OptionsSection f={f} />
      </div>
      <div className="flex items-center gap-3 border-t bg-background p-3">
        <span id="settingsStatus" className="flex-1 text-xs text-muted-foreground" role="status">
          {textOf(f.status)}
        </span>
        <Button
          id="saveSettings"
          className="min-w-[88px]"
          disabled={!f.canSave}
          title={f.canSave ? undefined : t("settings.saveLocked")}
          onClick={() => void f.save()}
        >
          {t("settings.save")}
        </Button>
      </div>
    </div>
  )
}
