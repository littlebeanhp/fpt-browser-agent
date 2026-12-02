// Markdown → block tree, line by line, tolerant of what models actually write: headings anywhere, lists
// without blank lines around them, numbered items split by blank lines (keep their numbers), bullets
// right under a numbered item (nested), GFM tables, fences, rules, quotes.

export type Align = "left" | "center" | "right" | undefined

export interface ListItem {
  /** Number written by the model (ordered lists), kept so "3." never renders as "1.". */
  n?: number
  lines: string[]
  sub?: ListBlock
}
export interface ListBlock {
  t: "list"
  ordered: boolean
  items: ListItem[]
}
export type Block =
  | { t: "p"; lines: string[] }
  | { t: "h"; level: number; text: string }
  | { t: "code"; text: string }
  | { t: "hr" }
  | { t: "quote"; lines: string[] }
  | { t: "table"; head: string[]; align: Align[]; rows: string[][] }
  | ListBlock

const FENCE = /^\s*```/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/
const BULLET = /^(\s*)[-*+•]\s+(.*)$/
const ORDERED = /^(\s*)(\d{1,9})[.)]\s+(.*)$/
const QUOTE = /^\s*>\s?(.*)$/
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/

const cells = (line: string) =>
  line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim())

/** `:--` left, `:-:` center, `--:` right, `---` unset. */
const alignOf = (c: string): Align =>
  c.startsWith(":") ? (c.endsWith(":") ? "center" : "left") : c.endsWith(":") ? "right" : undefined

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n")
  const out: Block[] = []
  let blank = true // a blank line (or the start) precedes the current line
  const last = () => out[out.length - 1]

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim()) {
      blank = true
      continue
    }
    const prevBlank = blank
    blank = false
    let m: RegExpMatchArray | null

    if (FENCE.test(line)) {
      const body: string[] = []
      while (++i < lines.length && !FENCE.test(lines[i])) body.push(lines[i])
      out.push({ t: "code", text: body.join("\n") })
      continue
    }
    if ((m = line.match(HEADING))) {
      out.push({ t: "h", level: m[1].length, text: m[2] })
      continue
    }
    if (HR.test(line)) {
      out.push({ t: "hr" })
      continue
    }
    if (line.includes("|") && TABLE_SEP.test(lines[i + 1] ?? "")) {
      const head = cells(line)
      const align = head.map((_, j) => alignOf(cells(lines[i + 1])[j] ?? ""))
      const rows: string[][] = []
      i++
      while (i + 1 < lines.length && lines[i + 1].includes("|") && lines[i + 1].trim()) rows.push(cells(lines[++i]))
      out.push({ t: "table", head, align, rows })
      continue
    }
    if ((m = line.match(QUOTE))) {
      const b = last()
      if (b?.t === "quote" && !prevBlank) b.lines.push(m[1])
      else out.push({ t: "quote", lines: [m[1]] })
      continue
    }

    const ord = line.match(ORDERED)
    const bul = ord ? null : line.match(BULLET)
    if (ord || bul) {
      const indent = (ord ?? bul)![1].length
      const ordered = !!ord
      const item: ListItem = ordered ? { n: Number(ord![2]), lines: [ord![3]] } : { lines: [bul![2]] }
      const b = last()
      if (b?.t === "list") {
        const parent = b.items[b.items.length - 1]
        // Nested: indented under the last item, or bullets right under a numbered item.
        if (indent >= 2 || (b.ordered && !ordered && !prevBlank)) {
          if (parent.sub && parent.sub.ordered === ordered) parent.sub.items.push(item)
          else parent.sub = { t: "list", ordered, items: [item] }
          continue
        }
        if (b.ordered === ordered) {
          b.items.push(item)
          continue
        }
      }
      out.push({ t: "list", ordered, items: [item] })
      continue
    }

    // Plain text: continues the paragraph or list item right above it (no blank line between).
    const b = last()
    const text = line.trim()
    if (!prevBlank && b?.t === "p") b.lines.push(text)
    else if (b?.t === "list" && (!prevBlank || /^\s{2,}/.test(line))) {
      const item = b.items[b.items.length - 1]
      const target = item.sub && /^\s{4,}/.test(line) ? item.sub.items[item.sub.items.length - 1] : item
      target.lines.push(text)
    } else out.push({ t: "p", lines: [text] })
  }
  return out
}
