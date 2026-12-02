/// <reference types="node" />
// Project rule: every import inside src/ uses the @/ alias (no ./ or ../ paths).
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"

const RELATIVE = /(?:from|import)\s*\(?\s*["']\.{1,2}\//

function* sources(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* sources(p)
    else if (/\.(ts|tsx)$/.test(e.name)) yield p
  }
}

it("imports use the @/ alias", () => {
  const offenders = [...sources(join(import.meta.dirname))].filter((p) => RELATIVE.test(readFileSync(p, "utf8")))
  expect(offenders).toEqual([])
})
