// Files the agent hands to the user: written to the Downloads folder (subfolder "FPT Browser Agent").
// Text formats only (reports, tables, notes, data) plus the screenshots the agent takes.

export const FOLDER = "FPT Browser Agent"
export const MAX_TEXT_BYTES = 2_000_000

const MIME: Record<string, string> = {
  txt: "text/plain", md: "text/markdown", csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json",
  xml: "application/xml", html: "text/html", htm: "text/html", yaml: "text/yaml", yml: "text/yaml", log: "text/plain",
  ics: "text/calendar", vcf: "text/vcard", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
}

export const EXTENSIONS = Object.keys(MIME)

/** A file name that cannot leave the folder or hide: no path, no control or reserved characters, a known extension. */
export function safeFilename(raw: unknown, fallbackExt = "txt"): string {
  let name = String(raw ?? "").split(/[\\/]/).pop() ?? ""
  name = name.replace(/[\u0000-\u001f<>:"|?*]/g, "_").replace(/^[.\s]+/, "").replace(/[.\s]+$/, "").slice(0, 120)
  if (!name) throw new Error("filename is required.")
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  if (!ext) return `${name}.${fallbackExt}`
  if (!MIME[ext]) throw new Error(`Cannot save .${ext} files. Allowed: ${EXTENSIONS.join(", ")}.`)
  return name
}

export const mimeOf = (filename: string) => MIME[filename.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream"

async function download(blob: Blob, filename: string): Promise<string> {
  const url = URL.createObjectURL(blob)
  try {
    const path = `${FOLDER}/${filename}`
    const id = await chrome.downloads.download({ url, filename: path, conflictAction: "uniquify", saveAs: false })
    // The final name (after "uniquify") is filled in a moment after download() resolves.
    for (let i = 0; i < 10; i++) {
      const [item] = await chrome.downloads.search({ id })
      if (item?.filename) return item.filename.split(/[\\/]/).slice(-2).join("/")
      await new Promise((r) => setTimeout(r, 100))
    }
    return path
  } finally {
    // Chrome has read the blob by the time download() resolves, but keep it a little for slow disks.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}

export async function saveText(filename: unknown, content: unknown): Promise<string> {
  const name = safeFilename(filename)
  if (/\.(png|jpe?g)$/i.test(name)) throw new Error("Use the screenshot tool to save images.")
  const text = String(content ?? "")
  if (!text) throw new Error("content is empty.")
  const blob = new Blob([text], { type: `${mimeOf(name)};charset=utf-8` })
  if (blob.size > MAX_TEXT_BYTES) throw new Error(`File too large (max ${MAX_TEXT_BYTES / 1_000_000} MB). Split it into several files.`)
  return download(blob, name)
}

/** Saves a data: URL (a screenshot). */
export async function saveDataUrl(filename: unknown, dataUrl: string): Promise<string> {
  const ext = /^data:image\/(png|jpeg);/.exec(dataUrl)?.[1] === "png" ? "png" : "jpg"
  const base = String(filename ?? "").trim() || `screenshot-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`
  const name = safeFilename(/\.(png|jpe?g)$/i.test(base) ? base : `${base}.${ext}`, ext)
  return download(await (await fetch(dataUrl)).blob(), name)
}
