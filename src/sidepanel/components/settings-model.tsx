// ⚙ step 3: model (list with filter, or a typed ID) + behaviour options.
import { ChevronRight } from "lucide-react"
import { useMemo, useState } from "react"
import type { SettingsForm } from "../store/use-settings-form"
import { Hint, Section } from "./settings-ui"

const FILTER_MIN = 15

export function ModelSection({ f }: { f: SettingsForm }) {
  const [filter, setFilter] = useState("")
  const locked = !f.isVerified
  const q = filter.trim().toLowerCase()
  const visible = useMemo(() => {
    const shown = q ? f.models.filter((m) => m.id.toLowerCase().includes(q) || m.id === f.model) : f.models
    return { tools: shown.filter((m) => m.tools), others: shown.filter((m) => !m.tools) }
  }, [f.models, f.model, q])
  const option = (m: (typeof f.models)[number]) => (
    <option key={m.id} value={m.id}>
      {m.id}
      {m.vision ? "  👁" : ""}
    </option>
  )
  return (
    <Section n={3} title="Model">
      {f.form.manual ? (
        <input
          id="modelManual"
          className="field"
          type="text"
          spellCheck={false}
          placeholder="Nhập model ID (server không có /models)"
          value={f.form.manualModel}
          onChange={(e) => f.setManualModel(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void f.test())}
        />
      ) : (
        <>
          {f.models.length >= FILTER_MIN && (
            <input id="modelFilter" className="field" type="search" spellCheck={false} placeholder="Lọc model…" value={filter} disabled={locked} onChange={(e) => setFilter(e.target.value)} />
          )}
          <select id="model" className="field" value={f.model} disabled={locked} onChange={(e) => f.setModel(e.target.value)}>
            {visible.tools.length > 0 && <optgroup label="Hỗ trợ tool">{visible.tools.map(option)}</optgroup>}
            {visible.others.length > 0 && <optgroup label="Không khai báo tool (có thể vẫn chạy)">{visible.others.map(option)}</optgroup>}
          </select>
          <Hint>{locked ? "Kiểm tra kết nối thành công để chọn model." : "👁 = model xem được ảnh chụp màn hình."}</Hint>
        </>
      )}
    </Section>
  )
}

const check = "flex cursor-pointer gap-2 text-xs [&>input]:mt-0.5 [&>input]:size-[15px] [&>input]:shrink-0 [&>input]:accent-accent"

export function OptionsSection({ f }: { f: SettingsForm }) {
  const set = f.setOptions
  return (
    <details className="group flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
      <summary className="flex cursor-pointer list-none items-center gap-1 font-semibold">
        <ChevronRight size={14} className="text-muted transition-transform group-open:rotate-90" />
        Tuỳ chọn nâng cao
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        <label className={check}>
          <input id="vision" type="checkbox" checked={f.options.vision} onChange={(e) => set((o) => ({ ...o, vision: e.target.checked }))} />
          <span>Gửi ảnh chụp màn hình cho model (cần model image+text)</span>
        </label>
        <label className={check}>
          <input id="autoScreenshot" type="checkbox" checked={f.options.autoScreenshot} onChange={(e) => set((o) => ({ ...o, autoScreenshot: e.target.checked }))} />
          <span>Tự chụp màn hình sau mỗi thao tác</span>
        </label>
        <label className="flex flex-col gap-1 text-xs text-fg-2">
          <span>Số bước tối đa mỗi yêu cầu (5–200)</span>
          <input id="maxSteps" className="field" type="number" min={5} max={200} step={1} value={f.options.maxSteps} onChange={(e) => set((o) => ({ ...o, maxSteps: e.target.value }))} />
        </label>
      </div>
    </details>
  )
}
