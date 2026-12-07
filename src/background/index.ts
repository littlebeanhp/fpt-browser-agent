// Background: opens the side panel (Chrome) or sidebar (Firefox) from the toolbar icon, and cleans up after a
// panel that went away.

if (__FIREFOX__) {
  // Firefox has no sidePanel API: the toolbar button toggles the sidebar (must run inside the click handler).
  const sidebar = (globalThis as unknown as { browser?: { sidebarAction?: { toggle(): Promise<void> } } }).browser?.sidebarAction
  chrome.action.onClicked.addListener(() => {
    sidebar?.toggle().catch(console.error)
  })
} else {
  const enablePanel = () => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error)
  chrome.runtime.onInstalled.addListener(enablePanel)
  chrome.runtime.onStartup.addListener(enablePanel)
}

/**
 * Each side panel keeps a port open and reports the tabs it has the debugger on. Chrome does not detach them
 * when the panel closes, and the panel's own pagehide cleanup is async and does not finish. When the port
 * disconnects: detach those tabs (ends the yellow "debugging" bar) and remove the agent overlay.
 */
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "debugger-lease") return
  let tabIds: number[] = []
  port.onMessage.addListener((msg: { tabIds?: unknown }) => {
    if (Array.isArray(msg?.tabIds)) tabIds = msg.tabIds.filter((id): id is number => Number.isInteger(id))
  })
  port.onDisconnect.addListener(async () => {
    for (const tabId of tabIds) {
      if (!__FIREFOX__) await chrome.debugger.detach({ tabId }).catch(() => {})
      await chrome.scripting
        .executeScript({ target: { tabId }, func: () => document.getElementById("__fpt_agent_overlay")?.remove() })
        .catch(() => {})
    }
  })
})
