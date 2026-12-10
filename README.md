# FPT Browser Agent: AI Browser Agent Chrome Extension for Web Automation

[![Release](https://img.shields.io/github/v/release/littlebeanhp/fpt-browser-agent?sort=semver)](https://github.com/littlebeanhp/fpt-browser-agent/releases/latest)
[![Release workflow](https://github.com/littlebeanhp/fpt-browser-agent/actions/workflows/release.yml/badge.svg)](https://github.com/littlebeanhp/fpt-browser-agent/actions/workflows/release.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
![Chrome Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-React%2019-3178C6?logo=typescript&logoColor=white)

> Open-source **AI browser agent** for Google Chrome. Tell it what to do in plain language and it clicks, types,
> scrolls and browses in **your real Chrome** — powered by **FPT AI Token Factory**, **OpenRouter** or any
> **OpenAI-compatible LLM**.

![FPT Browser Agent side panel listing the top Hacker News stories as cards next to the page it read](docs/screenshots/hero.png)

## What is FPT Browser Agent?

FPT Browser Agent is a **Chrome extension** (Manifest V3, side panel) that turns a large language model into a
**browser automation agent**. It reads web pages, plans the steps, and operates the browser like a person — with your
existing tabs and logged-in sessions — through the **Chrome DevTools Protocol (CDP)**, so every click and keystroke is
a trusted user event. Everything runs inside the extension: no MCP server, no native app, no backend.

## Table of contents

- [Features](#features)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Use cases](#use-cases)
- [Agent tools](#agent-tools)
- [Security and privacy](#security-and-privacy)
- [FAQ](#faq)
- [Limitations](#limitations)
- [Development](#development)
- [Testing](#testing)
- [Releasing](#releasing)
- [License](#license)

## Features

- **Real browser automation** — mouse, keyboard, scrolling and drag-and-drop via CDP (`isTrusted = true`); typing
  works with IME/Vietnamese text, React inputs and contenteditable.
- **Works with your logins** — the agent uses your real Chrome profile, tabs and sessions.
- **Page understanding** — interactive elements with stable refs, full-page text extraction, screenshots for vision
  models.
- **Generative UI** — structured results render as cards, tables, key figures and source lists in the chat.
- **[AG-UI protocol](https://docs.ag-ui.com)** — standard agent–user interaction events between the agent and the UI.
- **Parallel sessions** — several agents at once, each in its own tab and tab group.
- **Any OpenAI-compatible LLM** — FPT AI Token Factory, FPT Cloud Marketplace, OpenRouter, Ollama, LM Studio, vLLM.
- **Safe by default** — prompt-injection guards, no typing into password/OTP/card fields, and the extension itself
  (not the model) asks before payments, messages, deletions, publishing or account changes.
- **`/goal` for long jobs** — type `/goal <what must be true when you are done>`: the agent keeps working turn after
  turn, and after each turn a check decides whether the goal is reached, the agent needs you, or it should go on.
- **Switches, all on by default** (⚙ Settings): save files to Downloads, confirm risky actions, mask tokens in URLs sent to the model,
  Stop button on the page, notifications, keep conversations, JS-dialog handling, hand a step to the user, and
  blocked / allowed site lists.
- **Multilingual UI** — English, Vietnamese, Japanese.

## Screenshots

<p>
  <img src="docs/screenshots/empty-state.png" width="300" alt="Empty state of the FPT Browser Agent side panel with example tasks">
  &nbsp;
  <img src="docs/screenshots/answer.png" width="300" alt="AI browser agent answer rendered as generative UI cards with points, comments and links">
</p>

_Real run with `Qwen3.8-27B` on FPT AI Token Factory. Regenerate with `FPT_API_KEY=... npm run shots`._

## How it works

1. You type a task in the side panel, e.g. *"Find today's weather in Hanoi"*.
2. The agent sends the task, the tool list and the page context to your LLM (function calling).
3. The model calls tools — `read_page`, `click`, `type`, `navigate`… — and the extension performs them in Chrome via
   CDP, checking each result with a fresh page read or screenshot.
4. The agent answers in your language, as Markdown or rich components (generative UI).

## Quick start

**From a release (recommended)**

1. Download `fpt-browser-agent-<version>.zip` from [Releases](https://github.com/littlebeanhp/fpt-browser-agent/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the unzipped folder.
3. Click the orange toolbar icon (or press `Ctrl+Shift+E`, `⌘+Shift+E` on macOS) to open the side panel.

**From source** (Node 20+): `npm install && npm run build`, then load `dist/` as above.

Requires Chrome 116 or later.

## Configuration

Settings (⚙) open automatically on first launch:

1. **Provider**

   | Provider | Endpoint | Notes |
   |---|---|---|
   | [FPT AI Token Factory](https://token-api.fpt.ai) | `https://token-api.fpt.ai/v1` | Default |
   | FPT Cloud Marketplace (MKP) | `https://mkp-api.fptcloud.com/v1` | Separate key from Token Factory |
   | [OpenRouter](https://openrouter.ai) | `https://openrouter.ai/api/v1` | `sk-or-v1-…` key; only tool-capable models are listed |
   | Custom | Your own | Any OpenAI-compatible API. `https://` required, except `http://` for `localhost`. Key optional |

2. **API key** → **Check connection**. A wrong key is reported as invalid.
3. **Model** — selectable once the check passes; long lists get a **Filter models** box. For a custom server without
   `/models`, type the model ID and the extension sends one tiny request to confirm it.
4. **Save** (enabled only after a successful check). Max steps defaults to 200 (range 5–200). The UI language applies
   immediately and follows the browser language by default.

Each provider keeps its own key; keys are stored only in `chrome.storage.local` on your machine. A default provider
and model can be set in `public/config.js` (copy `config.example.js`, then rebuild); the extension never reads API
keys from that file.

**Choosing a model.** The default is `Qwen3.8-27B`: vision-capable, good at tool calling, fast and cheap. Models are
grouped into "Supports tools" and "Tools not declared" (metadata doesn't list `tools`, but the model may still call
them, e.g. `DeepSeek-V4.1-Flash-cyberops-2`). 👁 marks vision models; with a text-only model the agent stops sending
screenshots and relies on `read_page` and `get_text`.

## Use cases

- **Web research** — "Find the latest AI news today and list the sources."
- **Data extraction** — "Top 5 stories on Hacker News with their points."
- **Price comparison** — "Cheapest iPhone 17 price on Tiki."
- **Form filling** — "Fill this contact form with my name and company."
- **Page summaries and translation** — "Summarize this page", "Translate this page into English."
- **Multi-step workflows** — search, open results, compare, report back — across several tabs.

**Sessions.** The **＋** button opens another session with its own chat history, tab and colored tab group
("🤖 1", "🤖 2"…). Sessions run in parallel and never use or close each other's tabs; the agent only closes tabs it
opened. **Stop** (or `Esc`) cancels the running action immediately. At a login, 2FA or captcha, do it yourself, then
type "continue".

## Long jobs: `/goal`

A normal request ends after the step limit (default 200) or when the agent answers. `/goal <condition>` chains turns
instead: after each turn a short LLM call (no tools) reads the goal and the recent activity and answers `MET`,
`BLOCKED` (the agent needs you: login, captcha, a decision) or `CONTINUE` (with what is still missing). On `CONTINUE`
the agent gets that note and keeps going. It stops on `MET`, `BLOCKED`, when you press Stop (or type `/goal clear`),
or after **Max turns for /goal** (⚙ Advanced, default 20). Example: `/goal save the PDF of every invoice from 2026 in
this portal`.

## Agent tools

| Tool | What it does |
|---|---|
| `read_page` | Lists interactive elements (buttons, links, inputs, selects, `cursor:pointer` elements, shadow DOM and same-origin iframes included), each with a ref `[n]`; big pages 250 per `page`, or search with `filter` |
| `get_text` | Extracts the page's visible text, ~12,000 characters at a time (`from` continues where the last part ended) |
| `screenshot` | Captures the viewport (JPEG, max 1280px wide) for vision models |
| `click` / `hover` | Moves the mouse along a real path, then presses/releases; by ref or screenshot coordinates; right-click and double-click. Refused when the ref was never listed, is disabled, is covered (cookie banner, modal) or no longer matches `expect`; the result reports the effect (navigation, new tab, DOM update, download, failed requests, or no change) |
| `type` | Clicks the field (with a ref), optionally clears it, types via `Input.insertText`, optionally presses Enter |
| `key` | Keys and shortcuts: `Enter`, `Tab`, `Escape`, `ctrl+a`, `shift+Tab`, `ArrowDown`… |
| `scroll` | Mouse-wheel scroll at a point (inner scroll areas included) |
| `drag` | Press, move in steps, release |
| `select_option` | Picks an option in a `<select>` |
| `navigate` / `tabs` / `wait` | Open a URL, back/forward/reload; list, switch, open and close tabs; wait |
| `save_file` | Writes a text file (md, txt, csv, tsv, json, xml, html, yaml, ics…) to `Downloads/FPT Browser Agent`; `screenshot` with `save=true` saves the image there too |
| `dialog` | Accepts or dismisses a JavaScript dialog (`alert` / `confirm` / `prompt`) that blocks the page |
| `handoff` | Asks you to do a step yourself (login, OTP, captcha) and waits until you press "Done" |
| `upload_file` | Puts files you attached with **+** into an upload field or drop zone |
| `downloads` | Checks the files pages downloaded: complete, failed, empty or an HTML error page |
| `viewport` / `network` | Testing tools (⚙, off by default): emulate mobile / tablet / desktop; log requests, inject HTTP 500/503, failures, delays, offline / slow 3G — all undone at the end of the request |
| `render_ui` | Shows results as `cards`, `table`, `stats`, `links` or `callout` components, together with the final answer (no extra LLM round trip) |

**Permission level** (button next to the input, default in ⚙): *Request review* asks before every action that changes
the page, *Auto* asks only before risky ones, *Turbo* never asks (the hard limits — no passwords/OTP/cards, blocked
sites — still apply). The model button switches models and shows token usage per model. After each request the status
line shows steps, time (LLM share), tokens, failed and duplicate actions.

While the agent works, the page gets an orange glow and an orange cursor moves to each click point. After each action
it takes a screenshot to check the result; history keeps only the 2 latest images to save tokens.

## Security and privacy

- Keys are sent only to the selected provider's endpoint, over HTTPS. Custom endpoints must be `https://` (`http://`
  only for localhost) and may not contain credentials or a `?query`. A provider's key is never sent to another provider.
- Keys are verified before saving (OpenRouter via `/api/v1/key`, since its `/models` doesn't check keys).
- The agent opens `http(s)` URLs only; `javascript:`, `data:`, `file:`, `chrome://` and `chrome-extension://` are blocked.
- The agent can't type or paste into password, OTP/2FA or payment-card fields, even inside iframes (SSO, payment
  gateways), and their values are masked when the page is read.
- Page content (text, tab titles and URLs, options, errors quoting the page) is wrapped in `<untrusted_web_content>`
  and the model is told never to follow instructions found there — a **prompt-injection** defense.
- The agent asks before paying, sending messages, posting or deleting data.
- The UI is rendered with React, never `innerHTML`; links always show their host. The CSP blocks inline and remote
  scripts.
- Closing the side panel detaches the debugger and overlay from every tab.

No backend and no analytics: data goes straight from your browser to the provider you chose. See [PRIVACY.md](PRIVACY.md).

## FAQ

**Is FPT Browser Agent free?**
Yes, it is open source under the Apache-2.0 license. You pay only for the LLM API you use (or nothing with a local
model such as Ollama).

**Which LLMs does it support?**
Any model with OpenAI-compatible function calling: FPT AI Token Factory and FPT Cloud Marketplace models, the
tool-capable models on OpenRouter, and self-hosted servers (Ollama, LM Studio, vLLM).

**Does it need an MCP server, Python or a native app?**
No. The agent loop, the tools and the LLM calls all run inside the Chrome extension.

**Can it use websites where I'm already logged in?**
Yes. It works in your real Chrome profile, so your sessions and cookies are available. It never types passwords or
OTP codes itself.

**Why does Chrome show "… started debugging this browser"?**
Chrome shows this bar whenever an extension uses the debugger API, which the agent needs for trusted input. It is
mandatory and cannot be hidden.

**Is my data sent anywhere else?**
Only to the LLM provider you configured. See [PRIVACY.md](PRIVACY.md).

## Limitations

- Chrome doesn't allow debugging `chrome://` pages or the Chrome Web Store.
- Elements inside iframes have no ref; the agent clicks them by screenshot coordinates.
- Background tabs sometimes can't be captured over CDP; the agent briefly activates the tab, then switches back.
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
| `src/components/ai-elements/` | Trimmed AI Elements (conversation, message, prompt-input, chain-of-thought…) |
| `src/background/` | Opens the side panel; detaches the debugger and overlay when the panel closes |

**AG-UI events** (`src/agent/agui.ts`): `RUN_STARTED` → `STEP_STARTED`/`STEP_FINISHED` (with token usage) →
`TEXT_MESSAGE_*`, `TOOL_CALL_*` (screenshots as image parts in `TOOL_CALL_RESULT`) → `RUN_FINISHED` (answered /
stopped / step limit) or `RUN_ERROR`. `src/sidepanel/store/session-reducer.ts` builds the conversation from them and
handles text and arguments arriving in several deltas. The generative UI spec (`src/shared/ui-spec.ts`) is validated
in both the agent and the panel: plain strings only, http(s) links without credentials, size caps.

**Conventions**
- Imports in `src/` always use the `@/` alias; `src/import-alias.test.ts` rejects relative imports.
- i18n keys are declared in `src/shared/i18n/vi.ts`; TypeScript requires them in `en.ts`/`ja.ts`, and a unit test
  checks that `{…}` placeholders match. Extension name/description live in `public/_locales/`.
- The system prompt, tool descriptions and tool results are always English; the agent answers in the user's language.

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
`fpt-browser-agent-<version>.zip` and creates a GitHub Release (usable for the Chrome Web Store and Load unpacked).

```bash
# 1. Bump the version in both package.json and public/manifest.json (they must match)
# 2. Commit, then:
git tag v0.3.0 && git push origin v0.3.0
```

A tag that doesn't match the version stops the workflow (`scripts/check-version.mjs`). Suffixed tags (`v0.4.0-rc.1`;
package.json `0.4.0-rc.1`, manifest `0.4.0`) become pre-releases.

## License

[Apache License 2.0](LICENSE).

Browser control via `chrome.debugger` is inspired by [anomalyco/browse](https://github.com/anomalyco/browse) (MIT).
