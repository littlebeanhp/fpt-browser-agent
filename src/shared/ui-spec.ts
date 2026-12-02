// Generative UI: the components the agent may show through the render_ui tool, and the check that turns the
// model's arguments into them. The arguments may echo page text (prompt injection): only plain strings,
// http(s) links and capped sizes get through, and the panel renders them as text, never as HTML.

export type Tone = "info" | "success" | "warning"
export type Align = "left" | "center" | "right"

export interface UiCard {
  title: string
  url?: string
  source?: string
  meta?: string
  description?: string
  tags?: string[]
}
export interface UiLink {
  title: string
  url: string
  note?: string
}
export interface UiStat {
  label: string
  value: string
  note?: string
}

export type UiBlock =
  | { type: "cards"; title?: string; items: UiCard[] }
  | { type: "table"; title?: string; columns: string[]; align?: (Align | undefined)[]; rows: string[][] }
  | { type: "stats"; title?: string; items: UiStat[] }
  | { type: "links"; title?: string; items: UiLink[] }
  | { type: "callout"; title?: string; tone: Tone; text: string }

export interface UiSpec {
  title?: string
  blocks: UiBlock[]
}

export const UI_BLOCK_TYPES = ["cards", "table", "stats", "links", "callout"] as const
const MAX = { blocks: 8, items: 30, columns: 10, rows: 60, tags: 6, text: 600, short: 160 }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v)

function str(v: unknown, max: number = MAX.short): string | undefined {
  if (typeof v === "number" || typeof v === "boolean") v = String(v)
  if (typeof v !== "string") return undefined
  const s = v.replace(/\s+/g, " ").trim()
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : undefined
}

/** Only absolute http(s) URLs without credentials: anything else is dropped, not "fixed". */
export function safeUrl(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined
  try {
    const u = new URL(v.trim())
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password ? u.href : undefined
  } catch {
    return undefined
  }
}

const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])
const strs = (v: unknown, max: number, len?: number) => list(v, max).map((x) => str(x, len) ?? "")
const compact = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

function block(b: unknown, i: number): UiBlock | string {
  if (!isObj(b)) return `blocks[${i}] must be an object`
  const title = str(b.title)
  const items = list(b.items, MAX.items).filter(isObj)
  switch (b.type) {
    case "cards": {
      const cards = items.flatMap((c) => {
        const t = str(c.title)
        if (!t) return []
        const tags = strs(c.tags, MAX.tags, 40).filter(Boolean)
        return [compact({ title: t, url: safeUrl(c.url), source: str(c.source), meta: str(c.meta), description: str(c.description, MAX.text), tags: tags.length ? tags : undefined })]
      })
      return cards.length ? compact({ type: "cards" as const, title, items: cards }) : `blocks[${i}] (cards) needs items with a title`
    }
    case "table": {
      const columns = strs(b.columns, MAX.columns)
      const rows = list(b.rows, MAX.rows).filter(Array.isArray).map((r) => columns.map((_, j) => str((r as unknown[])[j], MAX.text) ?? ""))
      if (!columns.length || !rows.length) return `blocks[${i}] (table) needs columns and rows (arrays of strings)`
      const align = columns.map((_, j) => {
        const a = list(b.align, MAX.columns)[j]
        return a === "left" || a === "center" || a === "right" ? a : undefined
      })
      return compact({ type: "table" as const, title, columns, align: align.some(Boolean) ? align : undefined, rows })
    }
    case "stats": {
      const stats = items.flatMap((s) => {
        const label = str(s.label)
        const value = str(s.value, 60)
        return label && value ? [compact({ label, value, note: str(s.note) })] : []
      })
      return stats.length ? compact({ type: "stats" as const, title, items: stats }) : `blocks[${i}] (stats) needs items with label and value`
    }
    case "links": {
      const links = items.flatMap((l) => {
        const url = safeUrl(l.url)
        return url ? [compact({ title: str(l.title) ?? url, url, note: str(l.note) })] : []
      })
      return links.length ? compact({ type: "links" as const, title, items: links }) : `blocks[${i}] (links) needs items with an http(s) url`
    }
    case "callout": {
      const text = str(b.text, MAX.text)
      const tone: Tone = b.tone === "success" || b.tone === "warning" ? b.tone : "info"
      return text ? compact({ type: "callout" as const, title, tone, text }) : `blocks[${i}] (callout) needs text`
    }
    default:
      return `blocks[${i}].type must be one of ${UI_BLOCK_TYPES.join(", ")}`
  }
}

/** The arguments of a render_ui call → what the panel may show, or the reason they can't be shown. */
export function parseUiSpec(args: unknown): UiSpec | string {
  if (!isObj(args) || !Array.isArray(args.blocks) || !args.blocks.length) return "render_ui needs a non-empty blocks array"
  const blocks: UiBlock[] = []
  const errors: string[] = []
  args.blocks.slice(0, MAX.blocks).forEach((b, i) => {
    const r = block(b, i)
    if (typeof r === "string") errors.push(r)
    else blocks.push(r)
  })
  if (errors.length) return `render_ui: ${errors.join("; ")}`
  return compact({ title: str(args.title), blocks })
}
