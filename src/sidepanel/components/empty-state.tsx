import { Bot, KeyRound, PanelsTopLeft, ShieldCheck } from "lucide-react"

const SUGGESTIONS = [
  "Tóm tắt trang này",
  "Mở news.ycombinator.com và cho tôi biết 3 bài top",
  "Tìm trên Google thời tiết Hà Nội hôm nay",
]

const FACTS = [
  { icon: PanelsTopLeft, text: "Làm việc trên tab riêng, dùng phiên đăng nhập sẵn có của bạn" },
  { icon: ShieldCheck, text: "Hỏi trước khi thanh toán, gửi tin nhắn hay xoá dữ liệu" },
  { icon: KeyRound, text: "Không tự nhập mật khẩu, OTP hay thông tin thẻ" },
]

export function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-5 pt-10 pb-5 text-center">
      <div className="grid size-13 place-items-center rounded-2xl bg-accent-soft text-accent-fg" aria-hidden>
        <Bot size={26} />
      </div>
      <h2 className="text-[17px] font-semibold tracking-tight">Giao việc cho agent</h2>
      <p className="max-w-[300px] text-xs text-muted">Agent điều khiển Chrome như một người dùng: click, gõ, cuộn và kéo thả. Các session chạy song song.</p>
      <div className="mt-2 flex w-full max-w-[340px] flex-col gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs transition-colors hover:border-accent hover:bg-accent-soft"
            onClick={() => onPick(s)}
          >
            {s}
          </button>
        ))}
      </div>
      <ul className="mt-3 flex w-full max-w-[340px] flex-col gap-1.5 border-t border-line pt-3">
        {FACTS.map(({ icon: Icon, text }) => (
          <li key={text} className="flex gap-2 text-left text-2xs text-fg-2">
            <Icon size={14} className="mt-0.5 shrink-0 text-muted" aria-hidden />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
