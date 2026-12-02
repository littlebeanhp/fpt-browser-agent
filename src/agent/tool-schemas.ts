// Tool definitions sent to the model (OpenAI function-calling format). English, like the system prompt.

export type ToolName =
  | "read_page" | "get_text" | "screenshot" | "click" | "hover" | "type" | "key"
  | "scroll" | "drag" | "select_option" | "navigate" | "tabs" | "wait"

interface ToolSchema {
  name: ToolName
  description: string
  parameters: { type: "object"; properties: Record<string, object>; required?: string[] }
}

const int = (description?: string) => ({ type: "integer", ...(description ? { description } : {}) })
const num = { type: "number" }
const px = (axis: "x" | "y") => ({ type: "number", description: `${axis} in pixels on the most recent screenshot` })
const at = { ref: int("Element ref from read_page (preferred)"), x: px("x"), y: px("y") }

export const TOOLS: readonly ToolSchema[] = [
  {
    name: "read_page",
    description:
      "List the page URL, title, scroll position and interactive elements, each with a ref [n] (an element keeps its ref). Call it on a new page or after the page changed. Has no body text: use get_text to read content.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_text",
    description: "Read the visible text of the whole page, including parts not scrolled into view (up to ~12,000 characters). Use it to read, summarize or find information.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "screenshot",
    description: "Capture the visible part of the tab. x,y pixel coordinates on it can be used by click/hover/scroll/drag.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "click",
    description:
      "Move the mouse and click like a person. Pass ref (scrolls to the element, even off-screen); use x,y only for things without a ref (canvas, iframe…).",
    parameters: {
      type: "object",
      properties: {
        ...at,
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
]

/** Tools that act on the page: followed by a load wait and (with vision) an automatic screenshot. */
export const ACTIONS = new Set<string>(["click", "type", "key", "scroll", "drag", "navigate", "tabs", "select_option", "hover"])

export function toolsFor(vision: boolean) {
  return TOOLS.filter((t) => vision || t.name !== "screenshot").map((t) => ({ type: "function" as const, function: t }))
}
