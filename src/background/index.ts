// Service worker: opens the side panel from the toolbar icon, and cleans up after a panel that went away.

const enablePanel = () => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error)
chrome.runtime.onInstalled.addListener(enablePanel)
chrome.runtime.onStartup.addListener(enablePanel)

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
      await chrome.debugger.detach({ tabId }).catch(() => {})
      await chrome.scripting
        .executeScript({ target: { tabId }, func: () => document.getElementById("__fpt_agent_overlay")?.remove() })
        .catch(() => {})
    }
  })
})
