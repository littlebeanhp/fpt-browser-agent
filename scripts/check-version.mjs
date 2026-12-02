// Release guard: the git tag (vX.Y.Z), package.json and public/manifest.json must name the same version.
// Usage: node scripts/check-version.mjs v0.3.0
import fs from "node:fs"

const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME ?? ""
const want = tag.replace(/^v/, "")
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")).version
const manifest = JSON.parse(fs.readFileSync("public/manifest.json", "utf8")).version
// Chrome only accepts 1–4 dot-separated integers; "-rc.1" style suffixes go in the tag, not the manifest.
const base = want.split("-")[0]
const problems = [
  !/^\d+(\.\d+){0,3}$/.test(base) && `tag "${tag}" is not vMAJOR.MINOR.PATCH`,
  pkg !== want && `package.json version ${pkg} ≠ tag ${want}`,
  manifest !== base && `manifest.json version ${manifest} ≠ tag ${base}`,
].filter(Boolean)
if (problems.length) {
  console.error(problems.map((p) => `✗ ${p}`).join("\n"))
  process.exit(1)
}
console.log(`✓ version ${want} (manifest ${manifest})`)
