import { Bot, KeyRound, PanelsTopLeft, ShieldCheck } from "lucide-react"
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Separator } from "@/components/ui/separator"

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
    <Empty className="justify-start gap-5 px-5 pt-10">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-11 bg-primary-soft text-primary-text [&_svg:not([class*='size-'])]:size-6">
          <Bot />
        </EmptyMedia>
        <EmptyTitle className="text-base font-semibold">Giao việc cho agent</EmptyTitle>
        <EmptyDescription className="text-xs">Agent điều khiển Chrome như một người dùng: click, gõ, cuộn và kéo thả. Các session chạy song song.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-[340px] gap-3">
        <Suggestions>
          {SUGGESTIONS.map((s) => (
            <Suggestion key={s} suggestion={s} onClick={onPick} className="bg-card text-xs hover:border-primary/40 hover:bg-primary-soft" />
          ))}
        </Suggestions>
        <Separator />
        <ul className="flex w-full flex-col gap-1.5">
          {FACTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-2 text-left text-[11px] text-foreground-2">
              <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </EmptyContent>
    </Empty>
  )
}
