import { Eye, MousePointer2, Settings, SquarePen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { providerById } from "@/shared/providers"
import { isConfigured, type Settings as AgentSettings } from "@/shared/settings"
import { Tip } from "@/sidepanel/components/tip"
import { useI18n } from "@/sidepanel/lib/use-i18n"

interface Props {
  settings: AgentSettings | undefined
  settingsOpen: boolean
  canClear: boolean
  onClear: () => void
  onToggleSettings: () => void
}

export function AppHeader({ settings, settingsOpen, canClear, onClear, onToggleSettings }: Props) {
  const { t } = useI18n()
  const ready = settings && isConfigured(settings)
  const provider = settings ? providerById(settings.provider)?.label : undefined
  return (
    <header className="flex h-12 items-center gap-2 border-b bg-card pr-2 pl-3">
      <div className="flex shrink-0 items-center gap-2 font-semibold">
        <span className="grid size-6 place-items-center rounded-[7px] bg-linear-135 from-[#ff9a4d] to-primary text-white" aria-hidden>
          <MousePointer2 className="size-3.5" fill="currentColor" />
        </span>
        <span className="text-base tracking-tight">Browser Agent</span>
      </div>
      <Tip label={ready ? `${provider} · ${settings!.model}` : t("header.notConfiguredTip")}>
        <Button id="modelPill" variant="outline" size="xs" className="ml-auto max-w-1/2 min-w-0 bg-muted font-normal text-foreground-2" onClick={onToggleSettings}>
          <span className={`size-[7px] shrink-0 rounded-full ${ready ? "bg-success" : "bg-primary"}`} aria-hidden />
          <span className="truncate">{ready ? settings!.model : t("header.notConfigured")}</span>
          {ready && settings!.vision && <Eye aria-label={t("header.vision")} />}
        </Button>
      </Tip>
      <div className="flex gap-0.5">
        <Tip label={t("header.newChat")}>
          <Button id="clearChat" variant="ghost" size="icon" onClick={onClear} disabled={!canClear} aria-label={t("header.newChat")}>
            <SquarePen />
          </Button>
        </Tip>
        <Tip label={t("header.settings")}>
          <Button id="openSettings" variant="ghost" size="icon" className="aria-pressed:bg-accent" onClick={onToggleSettings} aria-label={t("header.settings")} aria-pressed={settingsOpen}>
            <Settings />
          </Button>
        </Tip>
      </div>
    </header>
  )
}
