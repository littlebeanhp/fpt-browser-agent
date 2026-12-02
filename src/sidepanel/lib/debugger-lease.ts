// Keeps the background informed of the tabs this panel has the debugger on: Chrome does not detach them when
// the panel closes, so the background does (see src/background/index.ts).
import { onAttachedChange } from "../../browser"

const HEARTBEAT_MS = 20_000

export function startDebuggerLease(): void {
  let tabIds: number[] = []
  let port: chrome.runtime.Port | undefined

  const post = () => {
    try {
      port?.postMessage({ tabIds })
    } catch {
      port = undefined
    }
  }
  const connect = () => {
    port = chrome.runtime.connect({ name: "debugger-lease" })
    // The service worker may be stopped while idle, which drops the port: reconnect and resend.
    port.onDisconnect.addListener(() => {
      port = undefined
      setTimeout(connect, 500)
    })
    post()
  }

  onAttachedChange((ids) => {
    tabIds = ids
    post()
  })
  // Messages keep the service worker alive while the agent holds tabs.
  setInterval(() => tabIds.length && post(), HEARTBEAT_MS)
  connect()
}
