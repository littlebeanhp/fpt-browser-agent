// Tool definitions sent to the model (OpenAI function-calling format). English, like the system prompt.
import { UI_BLOCK_TYPES } from "@/shared/ui-spec"
import { EXTRA_TOOLS } from "@/agent/tool-schemas-extra"

export type ToolName =
  | "read_page" | "get_text" | "screenshot" | "click" | "hover" | "type" | "key"
  | "scroll" | "drag" | "select_option" | "navigate" | "tabs" | "wait" | "dialog" | "handoff" | "save_file" | "render_ui"
  | "upload_file" | "downloads" | "viewport" | "network"

export interface ToolSchema {
  name: ToolName
  description: string
  parameters: { type: "object"; properties: Record<string, object>; required?: string[] }
}

const int = (description?: string) => ({ type: "integer", ...(description ? { description } : {}) })
const num = { type: "number" }
const str = (description: string) => ({ type: "string", description })
const px = (axis: "x" | "y") => ({ type: "number", description: `${axis} in pixels on the most recent screenshot` })
const at = { ref: int("Element ref from read_page (preferred)"), x: px("x"), y: px("y") }
const expect = str("The element's name as listed by read_page (e.g. \"Save\"). The action is refused if the ref now names something else: pass it for buttons and links whose effect matters.")

const CORE_TOOLS: readonly ToolSchema[] = [
  {
    name: "read_page",
    description:
      "List the page URL, title, scroll position and interactive elements, each with a ref [n] (an element keeps its ref). Call it on a new page or after the page changed. Big pages are listed 250 elements per page (in view first): when the element you need is not listed, search with filter instead of guessing a ref. Has no body text: use get_text to read content.",
    parameters: {
      type: "object",
      properties: { filter: str("Only elements whose role, name or link contains this text (case-insensitive), e.g. \"delete\" or \"next\""), page: int("Page of the listing, 1 = default") },
    },
  },
  {
    name: "get_text",
    description: "Read the visible text of the whole page, including parts not scrolled into view, ~12,000 characters at a time. When the result says More: get_text from=N, call again with that from to read the rest before concluding. Use it to read, summarize or find information.",
    parameters: { type: "object", properties: { from: int("Character offset to start from (from the previous result's More: hint)") } },
  },
  {
    name: "screenshot",
    description:
      "Capture the visible part of the tab. x,y pixel coordinates on it can be used by click/hover/scroll/drag. The image is also shown to the user in the chat. When the user asks for a screenshot (to see it or keep it), pass save=true: it is saved as an image file in their Downloads folder.",
    parameters: {
      type: "object",
      properties: { save: { type: "boolean", description: "Also save the image to the user's Downloads folder" }, filename: str("Optional file name for save=true, e.g. invoice-page.png") },
    },
  },
  {
    name: "save_file",
    description:
      "Create a file for the user in their Downloads folder (subfolder FPT Browser Agent): a report or notes (md, txt, html), a table (csv, tsv), data (json, xml, yaml), a calendar (ics). Use it whenever the user asks you to write, export, create or save a file: do NOT paste the content in the chat and ask them to save it themselves. Text only, up to 2 MB.",
    parameters: {
      type: "object",
      properties: { filename: str("File name with extension, e.g. report.md or prices.csv (no folders)"), content: str("The complete file content") },
      required: ["filename", "content"],
    },
  },
  {
    name: "click",
    description:
      "Move the mouse and click like a person. Pass ref (scrolls to the element, even off-screen); use x,y only for things without a ref (canvas, cross-origin iframe…). Refused when the ref was never listed, is disabled or is covered by a popup. The result says what changed (navigation, new tab, page update, download, failed requests, or NO change).",
    parameters: {
      type: "object",
      properties: {
        ...at,
        expect,
        button: { type: "string", enum: ["left", "right", "middle"] },
        double: { type: "boolean", description: "Double-click" },
      },
    },
  },
  {
    name: "hover",
    description: "Move the mouse over an element (ref) or point (x,y) without clicking, e.g. to open a hover menu.",
    parameters: { type: "object", properties: at },
  },
  {
    name: "type",
    description:
      "Type text with the real keyboard. With ref, clicks the field first; without ref, types into the focused field. Refused in password/OTP/card fields.",
    parameters: {
      type: "object",
      properties: {
        text: { type: "string" },
        ref: int("Field to type into (ref from read_page)"),
        clear: { type: "boolean", description: "Clear the field's existing text first" },
        submit: { type: "boolean", description: "Press Enter after typing (submit a form/search)" },
      },
      required: ["text"],
    },
  },
  {
    name: "key",
    description: 'Press a key or key combination; separate with spaces to press in sequence. Examples: "Enter", "ctrl+a Backspace", "Tab", "Escape", "ArrowDown".',
    parameters: { type: "object", properties: { keys: { type: "string" } }, required: ["keys"] },
  },
  {
    name: "scroll",
    description:
      "Scroll with the mouse wheel to see or load more content (not needed before click/type by ref). amount: wheel notches of ~300px (default 3, max 20). Pass ref or x,y to scroll inside a specific area.",
    parameters: {
      type: "object",
      properties: { direction: { type: "string", enum: ["down", "up", "left", "right"] }, amount: num, ...at },
      required: ["direction"],
    },
  },
  {
    name: "drag",
    description: "Press the mouse at the start point, drag to the end point and release (drag and drop, sliders). Each end takes a ref or coordinates on the most recent screenshot.",
    parameters: {
      type: "object",
      properties: { from_ref: int(), from_x: num, from_y: num, to_ref: int(), to_x: num, to_y: num },
    },
  },
  {
    name: "select_option",
    description: "Choose an option of a native select element (role select in read_page). For custom dropdowns, click to open them and click the item instead.",
    parameters: { type: "object", properties: { ref: int(), value: { type: "string", description: "The option's visible text or value (see options=[…] in read_page)" } }, required: ["ref", "value"] },
  },
  {
    name: "navigate",
    description: "Open a URL in the current tab and wait for it to load.",
    parameters: {
      type: "object",
      properties: { url: { type: "string", description: 'Full URL (https://…), or "back" / "forward" / "reload"' } },
      required: ["url"],
    },
  },
  {
    name: "tabs",
    description:
      'Manage tabs. action="list" lists tabs, "switch" moves to tab_id, "new" opens url in a new tab, "close" closes tab_id (only tabs you opened).',
    parameters: {
      type: "object",
      properties: { action: { type: "string", enum: ["list", "switch", "new", "close"] }, tab_id: int(), url: { type: "string" } },
      required: ["action"],
    },
  },
  {
    name: "wait",
    description: "Wait (seconds, max 10) when the page needs time: slow content, animations, results that update later. Actions already wait for page loads; don't wait after every step.",
    parameters: { type: "object", properties: { seconds: num }, required: ["seconds"] },
  },
  {
    name: "dialog",
    description:
      "Answer a JavaScript dialog (alert / confirm / prompt / beforeunload) that is blocking the page. A tool result tells you when one is open: the page does not respond until you answer it.",
    parameters: {
      type: "object",
      properties: { action: { type: "string", enum: ["accept", "dismiss"] }, text: str("Text to enter, for a prompt dialog") },
      required: ["action"],
    },
  },
  {
    name: "handoff",
    description:
      "Ask the user to do a step themselves (log in, enter a password/OTP/card, solve a captcha, pick a file) and wait until they say they are done. Say exactly what to do. Afterwards call read_page again.",
    parameters: { type: "object", properties: { message: str("What the user must do, in the user's language") }, required: ["message"] },
  },
  {
    name: "render_ui",
    description:
      "Show results to the user as rich components in the chat (does not touch the browser). Use it in your FINAL reply, together with a 1–3 sentence text summary, when the result is structured: several articles/products/search results (cards), a comparison (table), key figures (stats), sources (links), a warning (callout). Put each fact in one place only: details here, the summary in the text. Every URL must come from a page you visited.",
    parameters: {
      type: "object",
      properties: {
        title: str("Optional heading above the components"),
        blocks: {
          type: "array",
          description: "1–8 components, shown in order",
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: [...UI_BLOCK_TYPES] },
              title: str("Optional block heading"),
              items: {
                type: "array",
                description:
                  'cards: {title, url?, source?, meta? (date, author, price…), description?, tags?[]}; stats: {label, value, note?}; links: {title, url, note?}',
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    url: { type: "string" },
                    source: { type: "string" },
                    meta: { type: "string" },
                    description: { type: "string" },
                    tags: { type: "array", items: { type: "string" } },
                    label: { type: "string" },
                    value: { type: "string" },
                    note: { type: "string" },
                  },
                },
              },
              columns: { type: "array", items: { type: "string" }, description: "table: column headers" },
              align: { type: "array", items: { type: "string", enum: ["left", "center", "right"] }, description: "table: per-column alignment (numbers: right)" },
              rows: { type: "array", items: { type: "array", items: { type: "string" } }, description: "table: rows of cell strings" },
              tone: { type: "string", enum: ["info", "success", "warning"], description: "callout only" },
              text: str("callout: the message"),
            },
            required: ["type"],
          },
        },
      },
      required: ["blocks"],
    },
  },
]

export const TOOLS: readonly ToolSchema[] = [...CORE_TOOLS, ...EXTRA_TOOLS]

/** Tools answered by the panel itself, not the browser. */
export const RENDER_UI = "render_ui"

/** Tools that act on the page: followed by a load wait and (with vision) an automatic screenshot. */
export const ACTIONS = new Set<string>(["click", "type", "key", "scroll", "drag", "navigate", "tabs", "select_option", "hover", "dialog", "upload_file", "viewport"])

/** Actions whose consequence is reported (navigation, new tab, DOM change, downloads, failed requests). */
export const OBSERVED = new Set<string>(["click", "key", "type", "drag", "select_option", "upload_file", "dialog"])

/** Testing tools: only when ⚙ "testing tools" is on. */
const QA = new Set<string>(["viewport", "network"])

export interface ToolOptions {
  vision: boolean
  dialogTool?: boolean
  handoffTool?: boolean
  saveFiles?: boolean
  qaTools?: boolean
  /** The user attached files in this conversation (upload_file is offered only then). */
  attachments?: boolean
}

export function toolsFor({ vision, dialogTool = true, handoffTool = true, saveFiles = true, qaTools = false, attachments = false }: ToolOptions) {
  const off = (name: string) =>
    // A text-only model cannot look at a screenshot, but the user can still ask for one to keep.
    (name === "screenshot" && !vision && !saveFiles) || (name === "save_file" && !saveFiles) || (name === "dialog" && !dialogTool) ||
    (name === "handoff" && !handoffTool) || (QA.has(name) && !qaTools) || (name === "upload_file" && !attachments)
  return TOOLS.filter((t) => !off(t.name)).map((t) => ({ type: "function" as const, function: t }))
}
