// Composer controls: the permission level of this session, and the model picker with per-model usage.
import { Check, ChevronDown, ChevronRight, Gauge, Lock, Settings2, Shield, ShieldAlert, Sparkles } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PERMISSION_LEVELS, type PermissionLevel } from "@/shared/permission"
import { providerById } from "@/shared/providers"
import { setModel, type Settings } from "@/shared/settings"
import { getUsage, onUsageChanged, resetUsage, type UsageByModel } from "@/shared/usage"
import { checkConnection, type ModelInfo } from "@/sidepanel/lib/connection-check"
import { useI18n } from "@/sidepanel/lib/use-i18n"
import { store } from "@/sidepanel/store/session-store"
import type { SessionView } from "@/sidepanel/store/session-reducer"

const ICON = { review: Lock, auto: Shield, turbo: ShieldAlert } as const
const trigger = "h-7 max-w-full min-w-0 gap-1 rounded-full px-2 text-xs font-normal text-foreground-2 [&>svg:first-child]:size-3.5"

export function PermissionMenu({ session, settings }: { session: SessionView; settings?: Settings }) {
  const { t } = useI18n()
  const fallback = settings?.permission ?? "auto"
  const level: PermissionLevel = session.permission ?? fallback
  const Icon = ICON[level]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button id="permission" type="button" variant="ghost" size="xs" className={trigger} aria-label={`${t("permission.label")}: ${t(`permission.${level}`)}`}>
          <Icon aria-hidden className={level === "turbo" ? "text-amber-600 dark:text-amber-400" : undefined} />
          <span className="truncate">{t(`permission.${level}`)}</span>
          <ChevronDown aria-hidden className="size-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-72">
        <DropdownMenuLabel>{t("permission.label")}</DropdownMenuLabel>
        {PERMISSION_LEVELS.map((l) => {
          const I = ICON[l]
          return (
            <DropdownMenuItem key={l} onSelect={() => store.setPermission(session.n, l === fallback ? undefined : l)}>
              <I aria-hidden className="mt-0.5" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-1.5">
                  {t(`permission.${l}`)}
                  {l === fallback && <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground">{t("permission.fromSettings")}</span>}
                </span>
                <span className="text-xs text-muted-foreground">{t(`permission.${l}.hint`)}</span>
              </div>
              {l === level && <Check aria-hidden className="mt-0.5" />}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The provider's models, fetched once per provider + key while the panel is open. */
const cache = new Map<string, Promise<ModelInfo[]>>()
function loadModels(s: Settings): Promise<ModelInfo[]> {
  const key = `${s.provider}|${s.endpoint}|${s.apiKey}`
  let p = cache.get(key)
  if (!p) {
    const provider = providerById(s.provider)
    p = provider
      ? checkConnection({ provider, endpoint: s.endpoint, apiKey: s.apiKey, manual: "" }).then((r) => (r.ok ? r.models.filter((m) => m.tools) : Promise.reject(new Error("list"))))
      : Promise.reject(new Error("provider"))
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return p
}

const short = (n: number, lang: string) => new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 }).format(n)

function UsageList() {
  const { t, lang } = useI18n()
  const [usage, setUsage] = useState<UsageByModel>({})
  useEffect(() => {
    const load = () => void getUsage().then(setUsage)
    load()
    return onUsageChanged(load)
  }, [])
  const rows = Object.entries(usage).sort((a, b) => b[1].last - a[1].last)
  return (
    <>
      <p className="px-2 pt-1 text-[11px] text-muted-foreground">{t("model.usageTitle")}</p>
      {!rows.length && <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("model.usageEmpty")}</p>}
      {rows.map(([model, u]) => (
        <div key={model} className="flex flex-col gap-0.5 px-2 py-1.5 text-xs">
          <span className="truncate font-medium">{model}</span>
          <span className="text-muted-foreground">{t("model.usageRow", { in: short(u.inputTokens, lang), out: short(u.outputTokens, lang), req: u.requests.toLocaleString(lang) })}</span>
        </div>
      ))}
      {rows.length > 0 && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void resetUsage()}>{t("model.usageReset")}</DropdownMenuItem>
        </>
      )}
    </>
  )
}

export function ModelMenu({ settings, onOpenSettings }: { settings?: Settings; onOpenSettings: () => void }) {
  const { t } = useI18n()
  const [models, setModels] = useState<ModelInfo[] | "loading" | "failed">("loading")
  const [open, setOpen] = useState(false)
  const [usage, setUsage] = useState(false)
  useEffect(() => {
    if (!open || !settings) return
    let live = true
    setModels("loading")
    loadModels(settings).then((m) => live && setModels(m), () => live && setModels("failed"))
    return () => void (live = false)
  }, [open, settings])
  const current = settings?.model ?? ""
  // The current model stays listed even when the provider does not return it (typed by hand).
  const list = Array.isArray(models) ? (models.some((m) => m.id === current) || !current ? models : [{ id: current, tools: true }, ...models]) : []
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button id="modelMenu" type="button" variant="ghost" size="xs" className={trigger} disabled={!settings} aria-label={`${t("model.label")}: ${current}`}>
          <Sparkles aria-hidden className="text-primary" />
          <span className="truncate">{current || t("model.label")}</span>
          <ChevronDown aria-hidden className="size-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-72">
        <DropdownMenuLabel>{t("model.label")}</DropdownMenuLabel>
        {models === "loading" && <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("model.loading")}</p>}
        {models === "failed" && <p className="px-2 py-1.5 text-xs text-destructive">{t("model.failed")}</p>}
        {list.map((m) => (
          <DropdownMenuItem key={m.id} onSelect={() => void setModel(m.id, m.vision)}>
            <span className="min-w-0 flex-1 truncate">{m.id}</span>
            {m.vision && <span className="shrink-0 text-xs text-muted-foreground">{t("model.vision")}</span>}
            {m.id === current && <Check aria-hidden />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {/* Inline, not a submenu: the side panel is too narrow for a menu beside a menu. */}
        <DropdownMenuItem id="viewUsage" onSelect={(e) => (e.preventDefault(), setUsage((u) => !u))} aria-expanded={usage}>
          <Gauge aria-hidden />
          <span className="flex-1">{t("model.usage")}</span>
          <ChevronRight aria-hidden className={`opacity-60 transition-transform ${usage ? "rotate-90" : ""}`} />
        </DropdownMenuItem>
        {usage && <UsageList />}
        <DropdownMenuItem onSelect={onOpenSettings}>
          <Settings2 aria-hidden />
          {t("model.settings")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
