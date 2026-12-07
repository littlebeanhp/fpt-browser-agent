// Guards between the model (possibly prompt-injected by a page) and the browser.

export const MAX_TYPE_CHARS = 5000

/** An error whose message carries page-derived text: it reaches the model wrapped as untrusted. */
export class PageDataError extends Error {
  readonly untrusted = true
}

/**
 * Only web URLs: no javascript:, data:, file:, chrome://, chrome-extension://, view-source: … which a
 * prompt-injected model could use to run script, read local files or reach privileged pages.
 */
export function safeUrl(raw: unknown): string {
  const s = String(raw ?? "").trim()
  if (!s || s === "about:blank") return "about:blank"
  // "localhost:3000" or "example.com:8080/x" are host:port, not a scheme. Only hosts that look like hosts
  // (localhost, a dotted name or IP): "javascript:1" must stay a scheme, and be refused below.
  const hostPort = /^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)+|\[[0-9a-f:]+\]):\d+(\/|$)/i.test(s)
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) && !hostPort
  const withScheme = hasScheme ? s : `https://${s}`
  let u: URL
  try {
    u = new URL(withScheme)
  } catch {
    throw new Error(`Invalid URL: ${s.slice(0, 200)}`)
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new Error(`Opening "${u.protocol}" URLs is not allowed. Only http(s).`)
  }
  if (u.username || u.password) throw new Error("URLs containing credentials are not allowed.")
  return u.href
}

/** Text the agent may type: bounded, and never a script or privileged URL. */
export function checkTypedText(text: string): void {
  if (text.length > MAX_TYPE_CHARS) throw new Error(`Text too long (max ${MAX_TYPE_CHARS} characters).`)
  if (/^\s*(javascript|data|vbscript|view-source|file|chrome(-extension)?):/i.test(text)) {
    throw new Error("Typing script/privileged URLs is not allowed. The agent does not run arbitrary JavaScript; use read_page/get_text/screenshot.")
  }
}

const TAG = /<\/?untrusted_web_content>/gi

/** Page-derived text goes to the model inside a clearly delimited block it is told never to obey. */
export function wrapUntrusted(text: unknown): string {
  // Repeat: removing one tag can join the halves of another ("</untrusted_<untrusted_web_content>web_content>").
  let s = String(text)
  for (let prev = ""; prev !== s; ) {
    prev = s
    s = s.replace(TAG, "")
  }
  return `<untrusted_web_content>\n${s}\n</untrusted_web_content>`
}

/**
 * Key combos that write text, blocked in secret fields like `type`: a character with no modifier or only
 * shift ("a", "shift+a", "Space"), and paste. Ctrl/Cmd/Alt shortcuts and named keys (Enter, Tab…) don't type.
 */
export function keysWriteText(combos: string[]): boolean {
  return combos.some((c) => {
    const parts = c === "+" ? ["+"] : c.split("+").map((p) => p.trim().toLowerCase()).filter(Boolean)
    const main = parts.pop() ?? ""
    const shortcut = parts.some((m) => m !== "shift")
    if (shortcut) return main === "v" && parts.some((m) => /^(ctrl|control|cmd|meta|command)$/.test(m))
    return [...main].length === 1 || main === "space"
  })
}

const SECRET_PARAM = /^(access_?token|id_?token|refresh_?token|token|auth|authorization|code|session|session_?id|sid|key|api_?key|secret|client_?secret|password|passwd|pwd|sig|signature|otp|ticket|jwt|saml\w*|x-amz-\w+)$/i
const URL_IN_TEXT = /https?:\/\/[^\s"'<>)\]]+/gi

/** One URL with its credentials, secret-looking query parameters and token-bearing fragment masked. */
export function redactUrl(raw: string): string {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return raw
  }
  let changed = !!(u.username || u.password)
  u.username = ""
  u.password = ""
  for (const k of [...u.searchParams.keys()]) {
    if (SECRET_PARAM.test(k)) {
      u.searchParams.set(k, "REDACTED")
      changed = true
    }
  }
  if (/(^|&)(access_token|id_token|token|code)=/i.test(u.hash.slice(1))) {
    u.hash = "#REDACTED"
    changed = true
  }
  return changed ? u.toString() : raw
}

/** Every URL inside a text (page dumps, tab lists) masked: tokens in links never reach the LLM provider. */
export const redactUrlsIn = (text: string): string => text.replace(URL_IN_TEXT, redactUrl)
