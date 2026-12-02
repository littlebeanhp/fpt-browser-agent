import { Eye, MousePointer2, Settings, SquarePen } from "lucide-react"
import { providerById } from "../../shared/providers"
import { isConfigured, type Settings as AgentSettings } from "../../shared/settings"

interface Props {
  settings: AgentSettings | undefined
  settingsOpen: boolean
  canClear: boolean
  onClear: () => void
  onToggleSettings: () => void
}

export function AppHeader({ settings, settingsOpen, canClear, onClear, onToggleSettings }: Props) {
  const ready = settings && isConfigured(settings)
  const provider = settings ? providerById(settings.provider)?.label : undefined
  return (
    <header className="flex h-12 items-center gap-2 border-b border-line bg-surface pr-2 pl-3">
      <div className="flex shrink-0 items-center gap-2 font-semibold">
        <span className="grid size-6 place-items-center rounded-[7px] bg-linear-135 from-[#ff9a4d] to-accent text-white" aria-hidden>
          <MousePointer2 size={14} fill="currentColor" />
        </span>
        <span className="text-base tracking-tight">Browser Agent</span>
      </div>
      <button
        type="button"
        id="modelPill"
        className="ml-auto inline-flex h-[26px] max-w-1/2 min-w-0 items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 text-xs text-fg-2 hover:border-line-strong hover:text-fg"
        onClick={onToggleSettings}
        title={ready ? `${provider} · ${settings!.model}` : "Chưa cấu hình provider"}
      >
        <span className={`size-[7px] shrink-0 rounded-full ${ready ? "bg-ok" : "bg-accent"}`} aria-hidden />
        <span className="truncate">{ready ? settings!.model : "Chưa cấu hình"}</span>
        {ready && settings!.vision && <Eye size={12} className="shrink-0" aria-label="xem được ảnh" />}
      </button>
      <div className="flex gap-0.5">
        <button type="button" id="clearChat" className="icon-btn" onClick={onClear} disabled={!canClear} aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới (xoá lịch sử session này)">
          <SquarePen size={16} />
        </button>
        <button
          type="button"
          id="openSettings"
          className={`icon-btn ${settingsOpen ? "bg-surface-3 text-fg" : ""}`}
          onClick={onToggleSettings}
          aria-label="Cài đặt"
          aria-pressed={settingsOpen}
          title="Cài đặt"
        >
          <Settings size={16} />
        </button>
      </div>
    </header>
  )
}
