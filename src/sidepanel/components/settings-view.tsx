import { ChevronLeft } from "lucide-react"
import { useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { useSettingsForm } from "../store/use-settings-form"
import { ConnectionSection } from "./settings-connection"
import { ModelSection, OptionsSection } from "./settings-model"

export function SettingsView({ onClose, canClose }: { onClose: () => void; canClose: boolean }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // Close shortly after saving, so the "saved" confirmation is seen; cancelled if the view goes away first.
  const f = useSettingsForm(() => (timer.current = setTimeout(onClose, 600)))
  return (
    <div id="settings" className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 px-3 pt-3">
        {canClose && (
          <Button id="closeSettings" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Quay lại">
            <ChevronLeft />
          </Button>
        )}
        <h2 className="text-base font-semibold">Cài đặt</h2>
      </div>
      {!canClose && <p className="px-3 pt-2 text-xs text-foreground-2">Chọn provider LLM và nhập API key để bắt đầu. Bạn có thể đổi lại bất cứ lúc nào.</p>}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
        <ConnectionSection f={f} />
        <ModelSection f={f} />
        <OptionsSection f={f} />
      </div>
      <div className="flex items-center gap-3 border-t bg-background p-3">
        <span id="settingsStatus" className="flex-1 text-xs text-muted-foreground" role="status">
          {f.status}
        </span>
        <Button
          id="saveSettings"
          className="min-w-[88px]"
          disabled={!f.canSave}
          title={f.canSave ? undefined : "Kiểm tra kết nối thành công rồi mới lưu được"}
          onClick={() => void f.save()}
        >
          Lưu
        </Button>
      </div>
    </div>
  )
}
