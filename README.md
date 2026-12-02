# FPT Browser Agent — AI browser agent for Chrome

[![Release](https://img.shields.io/github/v/release/littlebeanhp/fpt-browser-agent?sort=semver)](https://github.com/littlebeanhp/fpt-browser-agent/releases/latest)
[![Release workflow](https://github.com/littlebeanhp/fpt-browser-agent/actions/workflows/release.yml/badge.svg)](https://github.com/littlebeanhp/fpt-browser-agent/actions/workflows/release.yml)
![Chrome Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-React%2019-3178C6?logo=typescript&logoColor=white)

**FPT Browser Agent** is an open-source **AI browser agent** packaged as a **Chrome extension** (Manifest V3, side
panel). It operates your real Chrome — your tabs and logged-in sessions — the way a person does: it clicks, types,
scrolls, drags and opens tabs through the **Chrome DevTools Protocol**, so every input is a trusted user event
(`isTrusted = true`). It works with **[FPT AI Token Factory](https://token-api.fpt.ai)** (default), FPT Cloud
Marketplace, **OpenRouter** or any **OpenAI-compatible API** (Ollama, LM Studio, vLLM). No MCP server and no native
app: the agent loop, the tools and the LLM calls all run inside the extension.

## Features

- **Real input:** mouse, keyboard, scroll and drag-and-drop via CDP; typing works with Vietnamese/IME text, React
  inputs and contenteditable.
- **Page understanding:** interactive elements with stable refs, full-page text, screenshots for vision models.
- **Parallel sessions,** each with its own tab and tab group.
- **Generative UI:** structured results appear as cards, tables, key figures and source lists right in the chat.
- **[AG-UI](https://docs.ag-ui.com) protocol** between the agent and the UI.
- **Multiple providers:** FPT AI Token Factory, FPT Cloud Marketplace, OpenRouter, self-hosted OpenAI-compatible servers.
- **Safe by default:** prompt-injection guards, no typing into password/OTP/card fields, confirmation before
  hard-to-undo actions.
- **Localized UI:** Vietnamese, English, Japanese.

## Installation

**From a release:** download `fpt-browser-agent-<version>.zip` from
[Releases](https://github.com/littlebeanhp/fpt-browser-agent/releases/latest), unzip it, then do step 2 below with the
unzipped folder.

**From source** (Node 20+):

1. `npm install && npm run build` — the output is in `dist/`.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select `dist/`.
3. Click the orange toolbar icon (or press `Ctrl+Shift+E`, `⌘+Shift+E` on macOS) to open the side panel.

Requires Chrome 116 or later.

## Configuration

Settings (⚙) open automatically on first launch:

1. **Provider**

   | Provider | Endpoint | Notes |
   |---|---|---|
   | FPT AI Token Factory | `https://token-api.fpt.ai/v1` | Default |
   | FPT Cloud Marketplace (MKP) | `https://mkp-api.fptcloud.com/v1` | Separate key from Token Factory |
   | OpenRouter | `https://openrouter.ai/api/v1` | `sk-or-v1-…` key; only tool-capable models are listed |
   | Custom | Your own | Any OpenAI-compatible API. `https://` required, except `http://` for `localhost`. Key optional |

2. **API key** → click **Check connection**. A wrong key is reported as invalid.
3. **Model:** selectable once the check passes. Long lists get a **Filter models** box. For a custom server without
   `/models`, type the model ID; the extension sends one tiny request to confirm it.
4. **Save** (enabled only after a successful check). Max steps defaults to 40 (range 5–200). The UI language applies
   immediately and defaults to the browser language.

Each provider keeps its own key, so switching never loses one. Keys are stored only in `chrome.storage.local` on your
machine. A default provider and model can be set in `public/config.js` (copy `config.example.js`, then rebuild); the
extension never reads API keys from that file.

### Choosing a model

The default model is `Qwen3.8-27B`: vision-capable, good at tool calling, fast and cheap. The model list is split into
"Supports tools" and "Tools not declared" (metadata doesn't list `tools`, but the model may still call them, e.g.
`DeepSeek-V4.1-Flash-cyberops-2`). 👁 marks vision models; with a text-only model the agent stops sending images and
relies on `read_page` and `get_text`.

## Usage

Type a task in the chat, e.g. "find the cheapest Hanoi – Da Nang flight this Friday". The agent writes a short plan,
works in the tab, checks the result and answers in your language. While it works, the page gets an orange glow and an
orange cursor moves to each click point. **Stop** (or `Esc`) cancels the running action immediately.

**Sessions:** the **＋** button opens another session. Each session has its own chat history and works in its own tab,
grouped in a colored tab group ("🤖 1", "🤖 2"…). On its first task a session takes the active tab if no other session
uses it, otherwise it opens a new one. Clicking a session chip switches to its tab, and switching tabs in Chrome
selects the matching session. Sessions never use or close each other's tabs, and the agent can only close tabs it
opened.

Background tabs sometimes can't be captured over CDP; the agent then activates the tab briefly and switches back. To
avoid tab switching, drag each tab group into its own window or use a text-only model.

**Login, 2FA, captcha:** the agent never types passwords or OTP codes. Do it yourself, then type "continue".

### Agent tools

| Tool | What it does |
|---|---|
| `read_page` | Lists interactive elements (buttons, links, inputs, selects, `cursor:pointer` elements, shadow DOM included), each with a ref `[n]` |
| `get_text` | Reads the page's visible text, to read or summarize content |
| `screenshot` | Captures the viewport (JPEG, max 1280px wide) for vision models |
| `click` / `hover` | Moves the mouse along a real path, then presses/releases; by ref or screenshot coordinates; right-click and double-click |
| `type` | Clicks the field (with a ref), optionally clears it, types via `Input.insertText`, optionally presses Enter |
| `key` | Keys and shortcuts: `Enter`, `Tab`, `Escape`, `ctrl+a`, `shift+Tab`, `ArrowDown`… |
| `scroll` | Mouse-wheel scroll at a point (inner scroll areas included) |
| `drag` | Press, move in steps, release |
| `select_option` | Picks an option in a `<select>` |
| `navigate` / `tabs` / `wait` | Open a URL, back/forward/reload; list, switch, open and close tabs; wait |
| `render_ui` | Doesn't touch the browser: shows results as `cards`, `table`, `stats`, `links` or `callout` components. Called with the summary in the final reply, so it costs no extra LLM round trip |

After each action the agent takes a screenshot to check the result; history keeps only the 2 latest images to save
tokens.

## Security

- Keys are sent only to the selected provider's endpoint, over HTTPS. Custom endpoints must be `https://` (`http://`
  only for localhost) and may not contain credentials or a `?query`. A provider's key is never sent to another provider.
- Keys are verified before saving (OpenRouter via `/api/v1/key`, since its `/models` doesn't check keys).
- The agent opens `http(s)` URLs only; `javascript:`, `data:`, `file:`, `chrome://` and `chrome-extension://` are blocked.
- The agent can't type or paste into password, OTP/2FA or payment-card fields, even inside iframes (SSO, payment
  gateways), and their values are masked when the page is read.
- Everything that comes from a page (content, tab titles and URLs, options, errors quoting the page) is wrapped in
  `<untrusted_web_content>`, and the model is told never to follow instructions found there (prompt-injection defense).
- The agent asks before paying, sending messages, posting or deleting data.
- The UI is rendered with React, never `innerHTML`; the model's Markdown and generative UI become React elements, and
  links always show their host. The CSP blocks inline and remote scripts.
- Closing the side panel detaches the debugger and overlay from every tab (the background worker finishes the job if
  the panel closes abruptly).

Data handling: [PRIVACY.md](PRIVACY.md) — no backend, no analytics; data goes straight from your browser to the
provider you chose.

## Limitations

- Chrome doesn't allow debugging `chrome://` pages or the Chrome Web Store.
- While the debugger is attached, Chrome shows the "… started debugging this browser" bar (mandatory; Claude in Chrome
  shows it too).
- Elements inside iframes have no ref; the agent clicks them by screenshot coordinates.
- Older tool results are shortened so long conversations fit the model's context.
- Chat history and sessions are lost when the side panel closes; each Chrome window has its own panel and sessions.

## Development

Stack: React 19, Vite 8, TypeScript, Tailwind CSS v4, shadcn/ui (Radix), trimmed AI Elements, `@ag-ui/core`. Vite
builds two entries (`sidepanel.html` and `src/background/index.ts` → `background.js`); `public/` (manifest, icons,
`_locales/`) is copied into `dist/` as is.

```bash
npm run dev         # rebuild on change (reload the extension in chrome://extensions)
npm run typecheck
npm test            # unit tests (vitest)
```

| Directory | Purpose |
|---|---|
| `src/browser/` | Browser control: CDP (mouse, keyboard, screenshots), DOM snapshot, overlay, sensitive-field guards |
| `src/agent/` | Tool schemas, system prompt, agent loop, AG-UI events, LLM client, history, tab management |
| `src/shared/` | Providers, settings (`chrome.storage.local`), i18n, generative UI spec |
| `src/sidepanel/` | React UI: session store, settings form, components, Markdown, light/dark tokens |
| `src/components/ui/` | shadcn/ui components (`npx shadcn@latest add <name>`, configured in `components.json`) |
| `src/components/ai-elements/` | Trimmed AI Elements (conversation, message, prompt-input, chain-of-thought…), without `ai`/streamdown |
| `src/background/` | Opens the side panel; detaches the debugger and overlay when the panel closes |

**AG-UI.** The agent emits standard events (`src/agent/agui.ts`): `RUN_STARTED` → `STEP_STARTED`/`STEP_FINISHED`
(with token usage) → `TEXT_MESSAGE_*`, `TOOL_CALL_*` (screenshots as image parts in `TOOL_CALL_RESULT`) →
`RUN_FINISHED` (answered / stopped / step limit) or `RUN_ERROR`. `src/sidepanel/store/session-reducer.ts` builds the
conversation from them and handles text and arguments arriving in several deltas. The generative UI spec
(`src/shared/ui-spec.ts`) is validated in both the agent and the panel: plain strings only, http(s) links without
credentials, size caps.

**Conventions**
- Imports in `src/` always use the `@/` alias (e.g. `@/agent/agent`); `src/import-alias.test.ts` rejects relative imports.
- i18n: declare keys in `src/shared/i18n/vi.ts` (source dictionary); TypeScript requires them in `en.ts`/`ja.ts`, and a
  unit test checks that `{…}` placeholders match. Extension name/description live in `public/_locales/`.
- The system prompt, tool descriptions and tool results sent to the model are always English; the agent answers in the
  user's language.

## Testing

```bash
npm test                          # unit tests
npm run chrome                    # download Chrome for Testing (~450 MB) into test/.chrome (gitignored)
npm run e2e                       # build dist/ + dist-test/, e2e against a mock API, no real LLM calls
FPT_API_KEY=... npm run e2e:llm   # plus one real task via FPT Token Factory (optional FPT_MODEL)
```

E2E uses the `--mode test` build (`dist-test/`), which exposes internal test hooks; the release build in `dist/` doesn't
contain them (a test checks this). Regular Chrome blocks `--load-extension`, so Chrome for Testing is required. On
Windows pass the `chrome.exe` path: `node test/e2e.mjs "<path>"`.

## Releasing

`.github/workflows/release.yml` runs on `v*` tags: typecheck, unit tests, e2e (mock API), then packs `dist/` into
`fpt-browser-agent-<version>.zip` and creates a GitHub Release. The zip works for the Chrome Web Store and for Load
unpacked.

```bash
# 1. Bump the version in both package.json and public/manifest.json (they must match)
# 2. Commit, then:
git tag v0.3.0 && git push origin v0.3.0
```

A tag that doesn't match the version stops the workflow (`scripts/check-version.mjs`). Suffixed tags (`v0.4.0-rc.1`;
package.json `0.4.0-rc.1`, manifest `0.4.0`) become pre-releases.

## Credits

Browser control via `chrome.debugger` is inspired by [anomalyco/browse](https://github.com/anomalyco/browse) (MIT).
