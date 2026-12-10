import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import * as B from "@/browser"
import { Agent } from "@/agent/agent"
import { executeTool } from "@/agent/tool-executor"
import { runToolCall } from "@/agent/tool-call"
import { initLang } from "@/shared/i18n"
import { App } from "@/sidepanel/app"
import { startDebuggerLease } from "@/sidepanel/lib/debugger-lease"
import { store, wireTabEvents } from "@/sidepanel/store/session-store"
import "@/sidepanel/styles/app.css"

declare const __TEST_HOOKS__: boolean

startDebuggerLease()
void wireTabEvents()
// Best-effort cleanup when the panel closes; the background finishes it when the panel's port drops.
addEventListener("pagehide", () => store.disposeAll())

// E2E builds (vite --mode test) expose internals to the test driver; production builds drop this block.
if (__TEST_HOOKS__) Object.assign(globalThis, { __fpt: { B, Agent, executeTool, runToolCall, store } })

// The UI language is read before the first render, so the panel never flashes in another language.
void Promise.all([initLang(), store.restore()]).finally(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
)
