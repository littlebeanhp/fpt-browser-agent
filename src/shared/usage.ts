// Token usage per model, kept in chrome.storage.local (on this device only) for the composer's "View usage".

export interface ModelUsage {
  inputTokens: number
  outputTokens: number
  requests: number
  /** Last use, ms epoch. */
  last: number
}

export type UsageByModel = Record<string, ModelUsage>

const KEY = "usageByModel"
// Writes from parallel sessions are chained so none overwrites another.
let queue: Promise<unknown> = Promise.resolve()

export async function getUsage(): Promise<UsageByModel> {
  const got = await chrome.storage.local.get(KEY)
  return (got[KEY] as UsageByModel | undefined) ?? {}
}

export function recordUsage(model: string, inputTokens = 0, outputTokens = 0): Promise<void> {
  if (!model) return Promise.resolve()
  const job = queue.then(async () => {
    const all = await getUsage()
    const u = all[model] ?? { inputTokens: 0, outputTokens: 0, requests: 0, last: 0 }
    all[model] = { inputTokens: u.inputTokens + inputTokens, outputTokens: u.outputTokens + outputTokens, requests: u.requests + 1, last: Date.now() }
    await chrome.storage.local.set({ [KEY]: all })
  })
  queue = job.catch(() => {})
  return job
}

export async function resetUsage(): Promise<void> {
  await chrome.storage.local.remove(KEY)
}

export function onUsageChanged(cb: () => void): () => void {
  const listener = (changes: Record<string, unknown>, area: string) => {
    if (area === "local" && KEY in changes) cb()
  }
  chrome.storage.onChanged.addListener(listener)
  return () => chrome.storage.onChanged.removeListener(listener)
}
