// Download verification: which files the page started downloading, and whether they really arrived (complete,
// non-empty, not an HTML error page). The agent's own saved files (save_file, screenshots) are left out.
import { sleep } from "@/shared/async"

type Item = chrome.downloads.DownloadItem

const isPageDownload = (d: Item) => d.byExtensionId !== chrome.runtime.id

/** Downloads started by pages after `since` (ms epoch), newest first. */
export async function downloadsSince(since: number, limit = 10): Promise<Item[]> {
  const items = await chrome.downloads.search({ startedAfter: new Date(since - 1000).toISOString(), orderBy: ["-startTime"], limit: limit + 5 })
  return items.filter(isPageDownload).slice(0, limit)
}

/** Waits (up to timeoutMs) until none of the downloads is still in progress; returns their latest state. */
export async function settleDownloads(items: Item[], timeoutMs: number, signal?: AbortSignal): Promise<Item[]> {
  const deadline = Date.now() + timeoutMs
  let now = items
  while (now.some((d) => d.state === "in_progress") && Date.now() < deadline) {
    await sleep(500, signal)
    now = (await Promise.all(now.map((d) => chrome.downloads.search({ id: d.id }).then(([x]) => x ?? d)))) as Item[]
  }
  return now
}

const size = (n: number) => (n < 0 ? "unknown size" : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`)

/** One line per download, with a verdict the agent can trust as evidence. */
export function describeDownload(d: Item): string {
  const name = d.filename ? d.filename.split(/[\\/]/).pop() : d.url.split(/[?#]/)[0].split("/").pop() || "(unnamed)"
  const bytes = d.state === "complete" ? (d.fileSize ?? d.bytesReceived) : d.bytesReceived
  const head = `"${name}" (${size(bytes)}, ${d.mime || "unknown type"})`
  if (d.state === "interrupted") return `${head}: FAILED (${d.error ?? "interrupted"}). The file did not arrive.`
  if (d.state === "in_progress") return `${head}: still downloading (${size(d.bytesReceived)} of ${size(d.totalBytes)}).`
  if (d.exists === false) return `${head}: completed but the file was removed or moved.`
  if (bytes === 0) return `${head}: completed but EMPTY (0 bytes) — not a valid file.`
  if (/^text\/html/.test(d.mime) && !/\.html?$/i.test(name ?? "")) return `${head}: completed, but it is an HTML page — probably an error or login page, not the expected file.`
  return `${head}: completed OK.`
}

/** Summary of downloads started since `since`, after waiting for them to finish. Empty when there were none. */
export async function downloadReport(since: number, waitMs: number, signal?: AbortSignal): Promise<string> {
  const started = await downloadsSince(since)
  if (!started.length) return ""
  const done = await settleDownloads(started, waitMs, signal)
  return done.map(describeDownload).join("\n")
}
