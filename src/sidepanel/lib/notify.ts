// Desktop notification when the agent finishes or needs the user while they are not looking at the panel.
import { getSettings } from "@/shared/settings"

const ICON = "icons/icon-128.png"

export async function notifyIfAway(title: string, message: string): Promise<void> {
  try {
    if (document.visibilityState === "visible" && document.hasFocus()) return
    if (!(await getSettings()).notify) return
    // Optional permission: granted when the user saved the setting; without it there is simply no notification.
    if (!(await chrome.permissions.contains({ permissions: ["notifications"] }))) return
    await chrome.notifications.create({ type: "basic", iconUrl: chrome.runtime.getURL(ICON), title, message: message.slice(0, 200) })
  } catch {
    // Notifications are a courtesy.
  }
}

/** Asks Chrome for the notification permission. Must run from a user gesture (the Save click). */
export const requestNotifyPermission = (): Promise<boolean> => chrome.permissions.request({ permissions: ["notifications"] }).catch(() => false)
