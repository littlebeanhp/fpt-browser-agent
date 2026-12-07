// Low-level browser control: CDP (chrome.debugger) for real input + screenshots, chrome.scripting for the page.
export { attach, bindSignal, cdp, detach, detachAll, handleDialog, onAttachedChange, pause, pendingDialog, sleep, waitForLoad, withTimeout } from "@/browser/cdp"
export { pressKey, typeText } from "@/browser/keyboard"
export { click, drag, hover, scroll, viewportCenter, type Point } from "@/browser/mouse"
export { configureStopButton, removeOverlay, showOverlay, type StopLabels } from "@/browser/overlay"
export { describeTarget, focusedFieldKind, pageText, resolveRef, selectOption, snapshot, type TargetInfo } from "@/browser/page-tools"
export { fromShot, screenshot, type Shot } from "@/browser/screenshot"
