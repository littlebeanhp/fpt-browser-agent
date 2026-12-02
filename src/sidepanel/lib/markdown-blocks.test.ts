import { describe, expect, it } from "vitest"
import { parseMarkdown, type ListBlock } from "@/sidepanel/lib/markdown-blocks"

describe("parseMarkdown", () => {
  // Shape of a real DeepSeek answer that the old block-based renderer showed as raw text.
  const answer = `**Tin chính**

1. **Character.AI phá sản** (1:21 PM)
- Đưa dữ liệu ra đấu giá.
- Người mua: Smirks LLC.

2. **Amazon ra mắt "Ergo"**

3. Agent AI gian lận ít hơn
- Đánh giá của Gray Swan.
### Chưa hoàn tất
- Chưa đọc toàn văn.
- Có thể đọc sâu từng bài.`

  it("keeps numbers, nests bullets under numbered items, finds headings mid-block", () => {
    const b = parseMarkdown(answer)
    expect(b.map((x) => x.t)).toEqual(["p", "list", "h", "list"])
    const ol = b[1] as ListBlock
    expect(ol.ordered).toBe(true)
    expect(ol.items.map((i) => i.n)).toEqual([1, 2, 3])
    expect(ol.items[0].sub?.items.map((i) => i.lines[0])).toEqual(["Đưa dữ liệu ra đấu giá.", "Người mua: Smirks LLC."])
    expect(ol.items[1].sub).toBeUndefined()
    expect(b[2]).toEqual({ t: "h", level: 3, text: "Chưa hoàn tất" })
    expect((b[3] as ListBlock).items).toHaveLength(2)
  })

  it("indented sub-lists, continuation lines, a separate list after a blank line", () => {
    const b = parseMarkdown("- a\n  - a1\n  more a1\n- b\n\n- c\n\n1. x\n\n- y")
    const ul = b[0] as ListBlock
    expect(ul.items.map((i) => i.lines[0])).toEqual(["a", "b", "c"])
    expect(ul.items[0].sub?.items[0].lines).toEqual(["a1"])
    expect(ul.items[0].lines).toEqual(["a", "more a1"])
    expect(b.map((x) => x.t)).toEqual(["list", "list", "list"])
  })

  it("tables, fences, rules, paragraphs with line breaks", () => {
    const b = parseMarkdown("| A | B | C | D |\n|---|:-:|--:|:--|\n| 1 | 2 | 3 |\n\n```js\nx = 1\n\n# not a heading\n```\n---\nline1\nline2")
    expect(b[0]).toEqual({ t: "table", head: ["A", "B", "C", "D"], align: [undefined, "center", "right", "left"], rows: [["1", "2", "3"]] })
    expect(b[1]).toEqual({ t: "code", text: "x = 1\n\n# not a heading" })
    expect(b[2]).toEqual({ t: "hr" })
    expect(b[3]).toEqual({ t: "p", lines: ["line1", "line2"] })
  })
})
