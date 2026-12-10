// Puts files the user attached in the panel into a page's file input (or drops them on a drop zone). The page
// gets real File objects through DataTransfer: no file path on disk is needed or exposed.
import { PageDataError } from "@/agent/security"
import { inPage } from "@/browser/cdp"

export interface UploadFile {
  name: string
  type: string
  dataUrl: string
}

type G = { __fptAgentRefs?: Map<number, Element>; __fptAgentShown?: Set<number> }

/** Runs in the page. Self-contained. */
async function putFiles(id: number, files: UploadFile[]): Promise<{ ok: string } | { error: string; page?: boolean }> {
  const g = globalThis as unknown as G
  const el = g.__fptAgentRefs?.get(id) as HTMLElement | undefined
  if (!el || !el.isConnected) return { error: `ref [${id}] no longer exists — call read_page again.` }
  if (g.__fptAgentShown && !g.__fptAgentShown.has(id)) return { error: `ref [${id}] was never in a read_page listing: find the upload field with read_page filter="upload" (or the button's text).` }
  const isFile = (e: Element | null | undefined): e is HTMLInputElement => e?.tagName === "INPUT" && (e as HTMLInputElement).type === "file"
  // The ref may be the input itself, or the visible button / label / drop zone that stands for a hidden one.
  const input: HTMLInputElement | null =
    (isFile(el) ? el : null) ||
    (isFile((el as HTMLLabelElement).control) ? ((el as HTMLLabelElement).control as HTMLInputElement) : null) ||
    el.querySelector<HTMLInputElement>("input[type=file]") ||
    el.closest("label")?.querySelector<HTMLInputElement>("input[type=file]") ||
    el.closest("form")?.querySelector<HTMLInputElement>("input[type=file]") ||
    el.parentElement?.querySelector<HTMLInputElement>("input[type=file]") ||
    (document.querySelectorAll("input[type=file]").length === 1 ? document.querySelector<HTMLInputElement>("input[type=file]") : null)
  const dt = new DataTransfer()
  for (const f of files) dt.items.add(new File([await (await fetch(f.dataUrl)).blob()], f.name, { type: f.type }))
  if (input) {
    if (input.disabled) return { error: "The file input is disabled." }
    if (!input.multiple && files.length > 1) return { error: "This field takes one file: upload them one at a time." }
    input.files = dt.files
    input.dispatchEvent(new Event("input", { bubbles: true }))
    input.dispatchEvent(new Event("change", { bubbles: true }))
    const accept = input.accept ? ` (the field accepts: ${input.accept})` : ""
    return { ok: `Put ${files.map((f) => `"${f.name}"`).join(", ")} into the file field${accept}.` }
  }
  // No input: a drag-and-drop zone.
  for (const type of ["dragenter", "dragover", "drop"]) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }))
  return { ok: `Dropped ${files.map((f) => `"${f.name}"`).join(", ")} on the element (no file input found; it was treated as a drop zone).` }
}

export async function uploadFiles(tabId: number, ref: number, files: UploadFile[]): Promise<string> {
  const res = await inPage(tabId, putFiles, [ref, files])
  if (!res) throw new Error(`ref [${ref}] not found`)
  if ("error" in res) throw res.page ? new PageDataError(res.error) : new Error(res.error)
  return res.ok
}
