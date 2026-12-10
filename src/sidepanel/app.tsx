import { useEffect, useState } from "react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { getSettings, isConfigured, onSettingsChanged, type Settings } from "@/shared/settings"
import { AppHeader } from "@/sidepanel/components/app-header"
import { Composer } from "@/sidepanel/components/composer"
import { Conversation } from "@/sidepanel/components/conversation"
import { SessionBar } from "@/sidepanel/components/session-bar"
import { SettingsView } from "@/sidepanel/components/settings-view"
import { store, useSessions } from "@/sidepanel/store/session-store"

function useAgentSettings() {
  const [settings, setSettings] = useState<Settings>()
  useEffect(() => {
    const load = () => void getSettings().then(setSettings)
    load()
    return onSettingsChanged(load)
  }, [])
  return settings
}

export function App() {
  const { sessions, active } = useSessions()
  const settings = useAgentSettings()
  const ready = !!settings && isConfigured(settings)
  const [settingsOpen, setSettingsOpen] = useState<boolean>()
  // First run: settings open by themselves until a provider is configured.
  const showSettings = settingsOpen ?? (settings !== undefined && !ready)
  const session = sessions.find((s) => s.n === active) ?? sessions[0]
  if (!session) return null

  return (
    <TooltipProvider delayDuration={400}>
    <div className="app flex h-full min-w-[300px] flex-col">
      <AppHeader
        settings={settings}
        settingsOpen={showSettings}
        canClear={!session.running && session.items.length > 0}
        onClear={() => store.clear(session.n)}
        onToggleSettings={() => setSettingsOpen(!showSettings)}
      />
      <SessionBar sessions={sessions} active={session.n} />
      {showSettings ? (
        <SettingsView canClose={ready} onClose={() => setSettingsOpen(false)} />
      ) : (
        <>
          <Conversation key={session.n} session={session} onPick={(text) => store.send(session.n, text)} />
          <Composer session={session} disabled={!ready} settings={settings} onOpenSettings={() => setSettingsOpen(true)} />
        </>
      )}
    </div>
    </TooltipProvider>
  )
}
