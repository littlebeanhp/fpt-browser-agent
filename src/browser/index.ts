// Low-level browser control: CDP (chrome.debugger) for real input + screenshots, chrome.scripting for the page.
export { attach, bindSignal, cdp, detach, detachAll, onAttachedChange, pause, sleep, waitForLoad, withTimeout } from "@/browser/cdp"
export { pressKey, typeText } from "@/browser/keyboard"
export { click, drag, hover, scroll, viewportCenter, type Point } from "@/browser/mouse"
export { removeOverlay, showOverlay } from "@/browser/overlay"
export { focusedFieldKind, pageText, resolveRef, selectOption, snapshot } from "@/browser/page-tools"
export { fromShot, screenshot, type Shot } from "@/browser/screenshot"
