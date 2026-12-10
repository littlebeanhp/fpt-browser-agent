// Files the user attached in the composer (+): listed in the request, text files' content included, and all of
// them available to upload_file. They stay in the panel's memory for the session (never stored).
import type { UploadFile } from "@/browser"

export interface Attachment extends UploadFile {
  size: number
}

export const MAX_ATTACH_BYTES = 10_000_000
export const MAX_ATTACHMENTS = 5
const TEXT_LIMIT = 20_000

const isText = (f: Attachment) => /^text\/|json|xml|yaml|csv|javascript|markdown/.test(f.type) || /\.(txt|md|csv|tsv|json|xml|ya?ml|log|html?|ics|vcf)$/i.test(f.name)

function textOf(f: Attachment): string {
  const b64 = f.dataUrl.split(",", 2)[1] ?? ""
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

const kb = (n: number) => (n < 1024 ? `${n} B` : `${Math.round(n / 1024)} KB`)

/** Added to the user's request: what is attached and, for text files, what they say. */
export function attachmentNotice(files: readonly Attachment[]): string {
  if (!files.length) return ""
  const parts = [`[Attached files: ${files.map((f) => `"${f.name}" (${f.type || "unknown type"}, ${kb(f.size)})`).join(", ")}. Use upload_file to put them into a page's upload field.]`]
  for (const f of files) {
    if (!isText(f)) continue
    let t = ""
    try {
      t = textOf(f)
    } catch {
      continue
    }
    parts.push(`--- Content of "${f.name}"${t.length > TEXT_LIMIT ? ` (first ${TEXT_LIMIT} characters)` : ""} ---\n${t.slice(0, TEXT_LIMIT)}\n--- end of "${f.name}" ---`)
  }
  return parts.join("\n")
}
