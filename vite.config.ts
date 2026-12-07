import fs from "node:fs"
import { resolve } from "node:path"
import { defineConfig, type Plugin } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

/** Add-on ID: required by Firefox for MV3. Never change it once the add-on is on addons.mozilla.org. */
const GECKO_ID = "fpt-browser-agent@littlebeanhp"
const FIREFOX_MIN = "140.0"

/** Rewrites the copied public/manifest.json into a Firefox manifest (sidebar, background scripts, gecko id). */
function firefoxManifest(outDir: string): Plugin {
  return {
    name: "firefox-manifest",
    apply: "build",
    closeBundle() {
      const file = resolve(outDir, "manifest.json")
      const m = JSON.parse(fs.readFileSync(file, "utf8"))
      delete m.minimum_chrome_version
      delete m.side_panel
      m.background = { scripts: ["background.js"] }
      m.sidebar_action = {
        default_panel: "sidepanel.html",
        default_title: "__MSG_actionTitle__",
        default_icon: m.action?.default_icon,
        open_at_install: false,
      }
      // No chrome.debugger / sidePanel in Firefox: input is emulated in the page (src/browser/firefox-input.ts).
      m.permissions = m.permissions.filter((p: string) => p !== "debugger" && p !== "sidePanel")
      m.commands = { _execute_sidebar_action: m.commands?._execute_action ?? {} }
      m.browser_specific_settings = {
        gecko: {
          id: GECKO_ID,
          strict_min_version: FIREFOX_MIN,
          // Page text, screenshots and URLs are sent to the LLM endpoint the user configures.
          data_collection_permissions: { required: ["websiteContent", "browsingActivity"] },
        },
      }
      fs.writeFileSync(file, `${JSON.stringify(m, null, 2)}\n`)
    },
  }
}

// Two entries: the side panel page and the background script (fixed name: manifest points at it).
// `--mode firefox` builds the Firefox add-on into dist-firefox/.
export default defineConfig(({ mode }) => {
  const firefox = mode === "firefox"
  const outDir = firefox ? "dist-firefox" : "dist"
  return {
    plugins: [react(), tailwindcss(), ...(firefox ? [firefoxManifest(outDir)] : [])],
    resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
    base: "./",
    define: {
      __TEST_HOOKS__: JSON.stringify(mode === "test"),
      __FIREFOX__: JSON.stringify(firefox),
      // Firefox's promise-based API lives on `browser`; `chrome` there is callback-only for some calls.
      ...(firefox ? { chrome: "browser" } : {}),
    },
    build: {
      target: firefox ? "firefox140" : "chrome116",
      outDir,
      emptyOutDir: true,
      modulePreload: false,
      sourcemap: mode !== "production" && !firefox,
      rollupOptions: {
        input: {
          sidepanel: resolve(import.meta.dirname, "sidepanel.html"),
          background: resolve(import.meta.dirname, "src/background/index.ts"),
        },
        output: {
          entryFileNames: (chunk) => (chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js"),
        },
      },
    },
    test: { include: ["src/**/*.test.ts"] },
  }
})
