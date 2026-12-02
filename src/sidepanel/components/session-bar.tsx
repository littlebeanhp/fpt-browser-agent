// Session tabs: each has the colour of its Chrome tab group; a spinner while it runs.
import { Plus, X } from "lucide-react"
import { useState } from "react"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import type { SessionView } from "../store/session-reducer"
import { store } from "../store/session-store"
import { Tip } from "./tip"

const CSS_COLOR: Record<string, string> = {
  grey: "#9aa0a6", blue: "#1a73e8", red: "#d93025", yellow: "#f9ab00", green: "#188038",
  pink: "#d01884", purple: "#a142f4", cyan: "#007b83", orange: "#fa903e",
}

function SessionChip({ s, active, onClose }: { s: SessionView; active: boolean; onClose: () => void }) {
  return (
    <div
      className={cn(
        "session-chip group flex max-w-[170px] shrink-0 items-center rounded-md border transition-colors",
        active ? "border-primary/30 bg-primary-soft text-foreground" : "border-transparent text-foreground-2 hover:bg-muted",
      )}
    >
      <button
        type="button"
        role="tab"
        className="session-tab flex h-[26px] min-w-0 items-center gap-1.5 rounded-md pr-1 pl-2.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        aria-selected={active}
        title={s.tab?.title || `Session ${s.n}`}
        onClick={() => store.select(s.n, true)}
      >
        {s.running ? (
          <Spinner className="size-3" style={{ color: CSS_COLOR[s.color] }} aria-label="đang chạy" />
        ) : (
          <span className="size-2 shrink-0 rounded-full" style={{ background: CSS_COLOR[s.color] }} aria-hidden />
        )}
        <span className="truncate">
          {s.n}
          {s.tab?.title ? ` · ${s.tab.title}` : ""}
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon-xs"
        className={cn("session-close mr-0.5 size-5 rounded-sm text-muted-foreground focus-visible:opacity-100", !active && "opacity-0 group-hover:opacity-100")}
        onClick={onClose}
        aria-label={`Đóng session ${s.n}`}
      >
        <X />
      </Button>
    </div>
  )
}

export function SessionBar({ sessions, active }: { sessions: SessionView[]; active: number }) {
  // A running session asks before it is stopped and closed.
  const [confirming, setConfirming] = useState<number>()
  const close = (s: SessionView) => (s.running ? setConfirming(s.n) : void store.close(s.n))
  return (
    <nav className="flex items-center gap-1 border-b bg-card px-2 py-1.5" aria-label="Sessions">
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]" role="tablist">
        {sessions.map((s) => (
          <SessionChip key={s.n} s={s} active={s.n === active} onClose={() => close(s)} />
        ))}
      </div>
      <Tip label="Session mới (dùng tab riêng)">
        <Button id="newSession" variant="ghost" size="icon-sm" onClick={() => store.create()} aria-label="Session mới">
          <Plus />
        </Button>
      </Tip>
      <AlertDialog open={confirming !== undefined} onOpenChange={(open) => !open && setConfirming(undefined)}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Đóng session {confirming}?</AlertDialogTitle>
            <AlertDialogDescription>Session đang chạy. Agent sẽ dừng và tab của session được trả lại cho bạn.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Huỷ</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => confirming !== undefined && void store.close(confirming)}>
              Dừng và đóng
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </nav>
  )
}
