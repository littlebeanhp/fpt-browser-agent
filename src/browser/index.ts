// Low-level browser control: CDP (chrome.debugger) for real input + screenshots, chrome.scripting for the page.
export { attach, bindSignal, cdp, detach, detachAll, onAttachedChange, pause, sleep, waitForLoad, withTimeout } from "./cdp"
export { pressKey, typeText } from "./keyboard"
export { click, drag, hover, scroll, viewportCenter, type Point } from "./mouse"
export { removeOverlay, showOverlay } from "./overlay"
export { focusedFieldKind, pageText, resolveRef, selectOption, snapshot } from "./page-tools"
export { fromShot, screenshot, type Shot } from "./screenshot"
