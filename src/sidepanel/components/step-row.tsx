// One tool call in the activity timeline: icon, what it did, status, result details, screenshot.
import {
  ArrowDownUp, Camera, Check, ChevronRight, FileText, Globe, Hand, Hourglass, Keyboard, ListChecks,
  MousePointer2, MousePointerClick, PanelsTopLeft, ScrollText, Wrench, X, type LucideIcon,
} from "lucide-react"
import { useState, type ReactNode } from "react"
import { ChainOfThoughtImage, ChainOfThoughtStep, type ChainOfThoughtStepStatus } from "@/components/ai-elements/chain-of-thought"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Kbd } from "@/components/ui/kbd"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import type { Step } from "../store/session-reducer"

const ICONS: Record<string, LucideIcon> = {
  read_page: FileText, get_text: ScrollText, screenshot: Camera, click: MousePointerClick, hover: MousePointer2,
  type: Keyboard, key: Keyboard, scroll: ArrowDownUp, drag: Hand, select_option: ListChecks, navigate: Globe,
  tabs: PanelsTopLeft, wait: Hourglass,
}

const str = (v: unknown, n = 60) => String(v ?? "").slice(0, n)
const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>

/** Arguments come from the model (indirectly from pages): rendered as text, never HTML. */
export function describe(name: string, a: Record<string, unknown>): ReactNode {
  const at = a.ref !== undefined ? `[${str(a.ref)}]` : a.x !== undefined ? `(${str(a.x)}, ${str(a.y)})` : ""
  switch (name) {
    case "read_page": return "Đọc cấu trúc trang"
    case "get_text": return "Đọc nội dung văn bản"
    case "screenshot": return "Chụp màn hình"
    case "click": return <>{a.double ? "Double-click" : a.button === "right" ? "Click phải" : "Click"} <B>{at}</B></>
    case "hover": return <>Di chuột tới <B>{at}</B></>
    case "type": return <>Gõ <B>“{str(a.text)}”</B>{a.ref !== undefined && ` vào [${str(a.ref)}]`}{a.submit ? " rồi Enter" : ""}</>
    case "key": return <>Nhấn <Kbd>{str(a.keys)}</Kbd></>
    case "scroll": return <>Cuộn {str(a.direction, 10)}{at && ` tại ${at}`}</>
    case "drag": return "Kéo thả"
    case "select_option": return <>Chọn <B>{str(a.value)}</B> trong [{str(a.ref)}]</>
    case "navigate": return <>Mở <B>{str(a.url, 120)}</B></>
    case "tabs": return <>Tab: {str(a.action, 10)}{a.tab_id !== undefined && ` ${str(a.tab_id)}`}{a.url !== undefined && ` ${str(a.url, 120)}`}</>
    case "wait": return `Đợi ${str(a.seconds, 4)}s`
    default: return str(name)
  }
}

const SAFE_IMAGE = /^data:image\/(jpeg|png);base64,/

type ToolStatus = Extract<Step, { kind: "tool" }>["status"]
const STATUS: Record<ToolStatus, ChainOfThoughtStepStatus> = { running: "active", ok: "complete", fail: "failed" }

function Indicator({ status }: { status: ToolStatus }) {
  if (status === "running") return <Spinner className="mt-0.5 size-3.5 text-primary" aria-label="đang chạy" />
  return status === "ok" ? <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-label="xong" /> : <X className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-label="lỗi" />
}

export function StepRow({ step }: { step: Step }) {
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
            {step.status === "fail" ? "Chi tiết lỗi" : "Kết quả"}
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
            aria-label={big ? "Thu nhỏ ảnh" : "Phóng to ảnh"}
          >
            <img className="block h-auto w-full" src={step.image.dataUrl} alt={`Ảnh chụp màn hình ${step.image.width}×${step.image.height}`} />
          </button>
        </ChainOfThoughtImage>
      )}
    </ChainOfThoughtStep>
  )
}
