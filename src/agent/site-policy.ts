// Sites the user allows or blocks in ⚙. Blocked always wins; a non-empty allow list is exclusive.
import type { Settings } from "@/shared/settings"

type Rules = Pick<Settings, "blockedHosts" | "allowedHosts">

const covers = (list: string[], host: string) => list.some((h) => host === h || host.endsWith(`.${h}`))

/** Throws when the URL's host is blocked (or outside the allow list). Non-web URLs are not this guard's concern. */
export function checkSite(url: string | undefined, rules: Rules): void {
  if (!url) return
  let host: string
  try {
    const u = new URL(url)
    if (u.protocol !== "http:" && u.protocol !== "https:") return
    host = u.hostname.toLowerCase()
  } catch {
    return
  }
  if (covers(rules.blockedHosts, host)) throw new Error(`${host} is blocked in the user's settings. Do not use it; tell the user if the task needs it.`)
  if (rules.allowedHosts.length && !covers(rules.allowedHosts, host) && host !== "")
    throw new Error(`${host} is not in the user's list of allowed sites. Do not use it; tell the user if the task needs it.`)
}
