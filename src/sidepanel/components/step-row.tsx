// One tool call in the activity timeline: icon, what it did, status, result details, screenshot.
import {
  ArrowDownUp, Camera, Check, ChevronRight, Download, FileText, MessageSquare, UserRound, Globe, Hand, Hourglass, Keyboard, LayoutGrid, ListChecks,
  MousePointer2, MousePointerClick, PanelsTopLeft, ScrollText, Wrench, X, type LucideIcon,
} from "lucide-react"
import { useState, type ReactNode } from "react"
import { ChainOfThoughtImage, ChainOfThoughtStep, type ChainOfThoughtStepStatus } from "@/components/ai-elements/chain-of-thought"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Kbd } from "@/components/ui/kbd"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { t, type MessageKey } from "@/shared/i18n"
import { tn, useI18n } from "@/sidepanel/lib/use-i18n"
import type { Step } from "@/sidepanel/store/session-reducer"

const ICONS: Record<string, LucideIcon> = {
  read_page: FileText, get_text: ScrollText, screenshot: Camera, click: MousePointerClick, hover: MousePointer2,
  type: Keyboard, key: Keyboard, scroll: ArrowDownUp, drag: Hand, select_option: ListChecks, navigate: Globe,
  tabs: PanelsTopLeft, wait: Hourglass, render_ui: LayoutGrid, save_file: Download, dialog: MessageSquare, handoff: UserRound,
}

const str = (v: unknown, n = 60) => String(v ?? "").slice(0, n)
const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>

const DIRS: Record<string, MessageKey> = { down: "dir.down", up: "dir.up", left: "dir.left", right: "dir.right" }

/** Arguments come from the model (indirectly from pages): rendered as text, never HTML. */
export function describe(name: string, a: Record<string, unknown>): ReactNode {
  const at = <B>{a.ref !== undefined ? `[${str(a.ref)}]` : a.x !== undefined ? `(${str(a.x)}, ${str(a.y)})` : ""}</B>
  const ref = `[${str(a.ref)}]`
  switch (name) {
    case "read_page":
    case "get_text":
    case "render_ui":
      return t(`tool.${name}`)
    case "screenshot": return t(a.save === true ? "tool.screenshotSave" : "tool.screenshot")
    case "click": return tn(a.double ? "tool.doubleClick" : a.button === "right" ? "tool.rightClick" : "tool.click", { at })
    case "hover": return tn("tool.hover", { at })
    case "type": {
      const text = <B>“{str(a.text)}”</B>
      const typed = a.ref !== undefined ? tn("tool.typeInto", { text, ref }) : tn("tool.type", { text })
      return a.submit ? tn("tool.thenEnter", { action: typed }) : typed
    }
    case "key": return tn("tool.key", { keys: <Kbd>{str(a.keys)}</Kbd> })
    case "scroll": {
      const dir = DIRS[String(a.direction)] ? t(DIRS[String(a.direction)]) : str(a.direction, 10)
      return a.ref !== undefined || a.x !== undefined ? tn("tool.scrollAt", { dir, at }) : tn("tool.scroll", { dir })
    }
    case "drag": return t("tool.drag")
    case "select_option": return tn("tool.select", { value: <B>{str(a.value)}</B>, ref })
    case "navigate": return tn("tool.navigate", { url: <B>{str(a.url, 120)}</B> })
    case "tabs": {
      const detail = [str(a.action, 10), a.tab_id !== undefined ? str(a.tab_id) : "", a.url !== undefined ? str(a.url, 120) : ""].filter(Boolean).join(" ")
      return t("tool.tabs", { detail })
    }
    case "save_file": return tn("tool.save_file", { name: <B>{str(a.filename, 80)}</B> })
    case "dialog": return t(a.action === "accept" ? "tool.dialogAccept" : "tool.dialogDismiss")
    case "handoff": return t("tool.handoff")
    case "wait": return t("tool.wait", { s: str(a.seconds, 4) })
    case "upload_file": return tn("tool.upload_file", { name: <B>{str(Array.isArray(a.files) ? a.files.join(", ") : a.files, 80)}</B> })
    case "downloads": return t("tool.downloads")
    case "viewport": return tn("tool.viewport", { size: <B>{a.preset ? str(a.preset) : `${str(a.width)}×${str(a.height)}`}</B> })
    case "network": return tn("tool.network", { action: <B>{str(a.action)}{a.url_pattern ? ` ${str(a.url_pattern, 60)}` : ""}{a.preset ? ` ${str(a.preset)}` : ""}</B> })
    default: return str(name)
  }
}

const SAFE_IMAGE = /^data:image\/(jpeg|png);base64,/

type ToolStatus = Extract<Step, { kind: "tool" }>["status"]
const STATUS: Record<ToolStatus, ChainOfThoughtStepStatus> = { running: "active", ok: "complete", fail: "failed" }

function Indicator({ status }: { status: ToolStatus }) {
  if (status === "running") return <Spinner className="mt-0.5 size-3.5 text-primary" aria-label={t("step.running")} />
  return status === "ok" ? <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-label={t("step.ok")} /> : <X className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-label={t("step.fail")} />
}

export function StepRow({ step }: { step: Step }) {
  useI18n() // re-render on language change
  const [big, setBig] = useState(false)
  if (step.kind === "note") return <li className="step py-1 pl-8 text-xs text-foreground-2 italic">{step.text}</li>
  const showText = step.text && (step.status === "fail" || step.text.length > 90)
  return (
    <ChainOfThoughtStep
      className="step"
      icon={ICONS[step.name] ?? Wrench}
      label={describe(step.name, step.args)}
      status={STATUS[step.status]}
      indicator={<Indicator status={step.status} />}
    >
      {showText && (
        <Collapsible defaultOpen={step.status === "fail"} className="group/details">
          <CollapsibleTrigger className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
            <ChevronRight className="size-3 transition-transform group-data-[state=open]/details:rotate-90" />
            {t(step.status === "fail" ? "step.errorDetails" : "step.result")}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre className="mt-1 max-h-48 overflow-auto rounded-md bg-muted p-2 font-mono text-[11px] break-words whitespace-pre-wrap">{step.text!.slice(0, 6000)}</pre>
          </CollapsibleContent>
        </Collapsible>
      )}
      {step.image && SAFE_IMAGE.test(step.image.dataUrl) && (
        <ChainOfThoughtImage>
          <button
            type="button"
            className={cn("block overflow-hidden rounded-md border", big ? "w-full cursor-zoom-out" : "w-[168px] cursor-zoom-in")}
            onClick={() => setBig(!big)}
            aria-label={t(big ? "step.zoomOut" : "step.zoomIn")}
          >
            <img className="block h-auto w-full" src={step.image.dataUrl} alt={t("step.shotAlt", { w: step.image.width, h: step.image.height })} />
          </button>
        </ChainOfThoughtImage>
      )}
    </ChainOfThoughtStep>
  )
}
