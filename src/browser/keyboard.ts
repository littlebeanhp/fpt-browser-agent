// Real keyboard input through CDP.
import { attach, cdp, pause } from "@/browser/cdp"

interface KeyDef {
  key: string
  code: string
  keyCode: number
  text?: string
}

const KEYS: Record<string, KeyDef> = {
  enter: { key: "Enter", code: "Enter", keyCode: 13, text: "\r" },
  tab: { key: "Tab", code: "Tab", keyCode: 9 },
  escape: { key: "Escape", code: "Escape", keyCode: 27 },
  esc: { key: "Escape", code: "Escape", keyCode: 27 },
  backspace: { key: "Backspace", code: "Backspace", keyCode: 8 },
  delete: { key: "Delete", code: "Delete", keyCode: 46 },
  space: { key: " ", code: "Space", keyCode: 32, text: " " },
  arrowup: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  arrowdown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  arrowleft: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  arrowright: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  home: { key: "Home", code: "Home", keyCode: 36 },
  end: { key: "End", code: "End", keyCode: 35 },
  pageup: { key: "PageUp", code: "PageUp", keyCode: 33 },
  pagedown: { key: "PageDown", code: "PageDown", keyCode: 34 },
}
for (const [alias, name] of [["up", "arrowup"], ["down", "arrowdown"], ["left", "arrowleft"], ["right", "arrowright"]]) {
  KEYS[alias] = KEYS[name]
}
for (let i = 1; i <= 12; i++) KEYS[`f${i}`] = { key: `F${i}`, code: `F${i}`, keyCode: 111 + i }

const MODS: Record<string, number> = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, command: 4, shift: 8 }
const EDIT_COMMANDS: Record<string, string> = { a: "selectAll", c: "copy", v: "paste", x: "cut", z: "undo", y: "redo" }

export function keyDef(name: string): KeyDef {
  const k = KEYS[name.toLowerCase()]
  if (k) return k
  if ([...name].length === 1) {
    const upper = name.toUpperCase()
    const isLetter = /[a-z]/i.test(name)
    const isDigit = /[0-9]/.test(name)
    return {
      key: name,
      code: isLetter ? `Key${upper}` : isDigit ? `Digit${name}` : "",
      keyCode: isLetter || isDigit ? upper.charCodeAt(0) : 0,
      text: name,
    }
  }
  throw new Error(`Unsupported key: ${name}`)
}

/** Splits "ctrl+shift+a" into a modifier mask and the main key. A lone "+" is the plus key. */
export function parseCombo(combo: string): { modifiers: number; main: string } {
  const parts = combo === "+" ? ["+"] : combo.split("+").map((p) => p.trim()).filter(Boolean)
  const main = parts.pop()
  if (!main) throw new Error(`Empty key combination: "${combo}"`)
  let modifiers = 0
  for (const m of parts) {
    const bit = MODS[m.toLowerCase()]
    if (bit === undefined) throw new Error(`Unsupported modifier: ${m}`)
    modifiers |= bit
  }
  return { modifiers, main }
}

/** Presses one combo such as "Enter", "ctrl+a", "shift+Tab". */
export async function pressKey(tabId: number, combo: string): Promise<void> {
  await attach(tabId)
  const { modifiers, main } = parseCombo(combo)
  const def = keyDef(main)
  // ctrl/cmd + a/c/v/x/z/y: send the editing command too, so it works the same on macOS and Windows.
  const command = modifiers & (2 | 4) ? EDIT_COMMANDS[main.toLowerCase()] : undefined
  const base = { modifiers, key: def.key, code: def.code, windowsVirtualKeyCode: def.keyCode, nativeVirtualKeyCode: def.keyCode }
  const text = modifiers & (1 | 2 | 4) ? undefined : def.text
  await cdp(tabId, "Input.dispatchKeyEvent", {
    ...base,
    type: text ? "keyDown" : "rawKeyDown",
    text,
    unmodifiedText: text,
    commands: command ? [command] : undefined,
  })
  await pause(tabId, 20)
  await cdp(tabId, "Input.dispatchKeyEvent", { ...base, type: "keyUp" })
  await pause(tabId, 30)
}

/** insertText fires real input events (React, Vue, contenteditable, IME-heavy sites, Vietnamese). */
export async function typeText(tabId: number, text: string): Promise<void> {
  await attach(tabId)
  for (const chunk of text.match(/[\s\S]{1,40}/g) ?? []) {
    await cdp(tabId, "Input.insertText", { text: chunk })
    await pause(tabId, 30)
  }
}
