// One tool call in the activity timeline: icon, what it did, status, result details, screenshot.
import {
  ArrowDownUp, Camera, Check, FileText, Globe, Hand, Hourglass, Keyboard, ListChecks, LoaderCircle,
  MousePointer2, MousePointerClick, PanelsTopLeft, ScrollText, Wrench, X, type LucideIcon,
} from "lucide-react"
import { useState, type ReactNode } from "react"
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
    case "key": return <>Nhấn <kbd>{str(a.keys)}</kbd></>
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

const ICON_TONE: Record<string, string> = {
  running: "bg-accent-soft text-accent-fg",
  ok: "bg-surface-2 text-fg-2",
  fail: "bg-danger-soft text-danger",
}
const STATUS_TONE: Record<string, string> = { running: "text-accent", ok: "text-ok", fail: "text-danger" }

export function StepRow({ step }: { step: Step }) {
  const [big, setBig] = useState(false)
  if (step.kind === "note") return <li className="step py-1 pl-[31px] text-xs text-fg-2 italic">{step.text}</li>
  const Icon = ICONS[step.name] ?? Wrench
  const showText = step.text && (step.status === "fail" || step.text.length > 90)
  return (
    <li
      className={`step relative flex gap-2 py-1.5 not-last:before:absolute not-last:before:top-7 not-last:before:-bottom-1 not-last:before:left-[11px] not-last:before:w-px not-last:before:bg-line not-last:before:content-['']`}
    >
      <span className={`grid size-[23px] shrink-0 place-items-center rounded-full ${ICON_TONE[step.status]}`} aria-hidden>
        <Icon size={14} />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex items-start gap-2 text-xs break-words">
          <span className="flex-1">{describe(step.name, step.args)}</span>
          <span className={`inline-flex pt-[3px] ${STATUS_TONE[step.status]}`} aria-label={step.status === "running" ? "đang chạy" : step.status === "ok" ? "xong" : "lỗi"}>
            {step.status === "running" ? <LoaderCircle size={13} className="animate-spin" /> : step.status === "ok" ? <Check size={13} /> : <X size={13} />}
          </span>
        </div>
        {showText && (
          <details className="mt-1 text-2xs" open={step.status === "fail"}>
            <summary className="cursor-pointer text-muted">{step.status === "fail" ? "Chi tiết lỗi" : "Kết quả"}</summary>
            <pre className="mt-1 max-h-48 overflow-auto rounded-md bg-surface-2 p-2 font-mono break-words whitespace-pre-wrap">{step.text!.slice(0, 6000)}</pre>
          </details>
        )}
        {step.image && SAFE_IMAGE.test(step.image.dataUrl) && (
          <button
            type="button"
            className={`mt-1.5 block overflow-hidden rounded-md border border-line ${big ? "w-full cursor-zoom-out" : "w-[168px] cursor-zoom-in"}`}
            onClick={() => setBig(!big)}
            aria-label={big ? "Thu nhỏ ảnh" : "Phóng to ảnh"}
          >
            <img className="block h-auto w-full" src={step.image.dataUrl} alt={`Ảnh chụp màn hình ${step.image.width}×${step.image.height}`} />
          </button>
        )}
      </div>
    </li>
  )
}
